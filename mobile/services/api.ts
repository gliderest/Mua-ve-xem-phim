import type { CommentInput, MobileComment, MobileMovie, MobileShowtime, MobileUser, MovieStatus } from '../types'

type MovieRow = {
  id: string
  title: string
  original_title: string | null
  overview: string | null
  duration_minutes: number | null
  genre: string[] | null
  release_date: string | null
  poster_url: string | null
  backdrop_url: string | null
  rating: number | null
  status: MovieStatus
}

type ShowtimeRow = {
  id: string
  start_time: string
  cinema?: { name: string } | null
  room?: { name: string | null } | null
}

type UserRow = { id: string; email: string | null; username: string; full_name: string | null }
type SessionRow = { user: UserRow | null; accessToken: string | null; message?: string }

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

async function request<T>(path: string, body?: object, token?: string): Promise<T> {
  const base = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '')
  if (!base || base.includes('YOUR-RENDER-BACKEND')) {
    throw new Error('Hãy cấu hình EXPO_PUBLIC_API_URL trong mobile/.env.')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30000)
  try {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (body) headers['Content-Type'] = 'application/json'
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
    const json = (await res.json().catch(() => null)) as { data?: T; error?: { message?: string } } | null
    if (!res.ok) {
      const message = json?.error?.message
      throw new ApiError(typeof message === 'string' && message ? message : `Máy chủ trả lỗi (${res.status}).`, res.status)
    }
    if (typeof json !== 'object' || json?.data == null) {
      throw new Error('Phản hồi máy chủ không hợp lệ. Kiểm tra URL API.')
    }
    return json.data
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Máy chủ phản hồi quá lâu. Vui lòng thử lại.')
    if (error instanceof TypeError) throw new Error('Không kết nối được máy chủ. Kiểm tra mạng và thử lại.')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

const moviePath = (id: string) => '/movies/' + encodeURIComponent(id)
const mapMovie = (row: MovieRow): MobileMovie => ({
  id: row.id,
  title: row.title,
  originalTitle: row.original_title ?? undefined,
  description: row.overview ?? undefined,
  durationMinutes: row.duration_minutes ?? undefined,
  genre: row.genre ?? [],
  releaseDate: row.release_date ?? undefined,
  posterUrl: row.poster_url ?? undefined,
  backdropUrl: row.backdrop_url ?? undefined,
  rating: row.rating ?? undefined,
  status: row.status,
})

function mapUser(user: UserRow | null): MobileUser {
  if (typeof user?.id !== 'string' || !user.id) {
    throw new Error('Phản hồi đăng nhập thiếu hồ sơ tài khoản.')
  }
  return { id: user.id, email: user.email ?? undefined, username: user.username, fullName: user.full_name ?? undefined }
}

function mapSession({ user, accessToken, message }: SessionRow) {
  if (accessToken === null) return { user: null, accessToken, message }
  if (typeof accessToken !== 'string' || !accessToken) throw new Error('Phản hồi thiếu token đăng nhập.')
  return { user: mapUser(user), accessToken, message }
}

export const api = {
  movies: async () => (await request<MovieRow[]>('/movies')).map(mapMovie),
  movie: async (id: string) => mapMovie(await request<MovieRow>(moviePath(id))),
  async showtimes(id: string): Promise<MobileShowtime[]> {
    const rows = await request<ShowtimeRow[]>(moviePath(id) + '/showtimes')
    return rows.filter(row => !row.id.startsWith('syn-')).map(row => ({
      id: row.id, startTime: row.start_time, cinema: row.cinema?.name ?? 'Rạp chiếu', room: row.room?.name ?? undefined,
    }))
  },
  comments: (id: string) => request<MobileComment[]>(moviePath(id) + '/comments'),
  addComment: (id: string, input: CommentInput) => request<MobileComment>(moviePath(id) + '/comments', input),
  contact: ({ name, email, content }: Omit<CommentInput, 'rating'>) =>
    request<unknown>('/contact', { name, email, message: content }),
  async login(email: string, password: string) {
    const session = await request<SessionRow>('/auth/login', { email, password })
    if (!session.accessToken) throw new Error('Phản hồi thiếu token đăng nhập.')
    return mapSession(session)
  },
  register: async (input: { username: string; fullName?: string; email: string; password: string }) =>
    mapSession(await request<SessionRow>('/auth/register', input)),
  me: async (token: string) => mapUser((await request<{ user: UserRow }>('/auth/me', undefined, token)).user),
}
