import type { BookableShowtime, CommentInput, MobileBooking, MobileComment, MobileMovie, MobileSeat, MobileShowtime } from '../types'

import { movieFields, profile, type MovieRow, type SessionRow, type UserRow } from '../../web/src/lib/contract'
import { isUuid } from './booking'

type ShowtimeRow = {
  id: string
  _synthetic?: boolean
  start_time: string
  cinema?: { name: string } | null
  room?: { name: string | null } | null
}

type BookingRow = {
  id: string
  booking_code: string
  total_price: number
  status: MobileBooking['status']
  expires_at: string
  showtime?: (ShowtimeRow & { movie?: { title: string } | null }) | null
  seats?: { seat?: { row_label: string; seat_number: number } | null }[]
}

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
    if (controller.signal.aborted) throw new Error()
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
function rows<T>(data: T[]): T[] {
  if (!Array.isArray(data)) throw new Error('Danh sách trả về không hợp lệ.')
  return data
}

function comment(item: MobileComment) {
  if (!item || typeof item.id !== 'string' || typeof item.name !== 'string' ||
      typeof item.content !== 'string' || !Number.isInteger(item.rating) || item.rating < 1 || item.rating > 5) {
    throw new Error('Bình luận không hợp lệ.')
  }
  return item
}

function mapSession({ user, accessToken, message }: SessionRow) {
  if (accessToken === null) return { user: null, accessToken, message }
  if (typeof accessToken !== 'string' || !accessToken) throw new Error('Phản hồi thiếu token đăng nhập.')
  return { user: profile(user), accessToken, message }
}

function mapShowtime(slot: ShowtimeRow): MobileShowtime {
  if (typeof slot.start_time !== 'string' || !Number.isFinite(Date.parse(slot.start_time))) {
    throw new Error('Thời gian chiếu không hợp lệ.')
  }
  return { id: slot.id, startTime: slot.start_time, cinema: slot.cinema?.name ?? 'Rạp chiếu', room: slot.room?.name ?? undefined }
}

function mapBooking(row: BookingRow): MobileBooking {
  if (!isUuid(row.id) || typeof row.booking_code !== 'string' || !Number.isFinite(row.total_price) ||
      !Number.isFinite(Date.parse(row.expires_at)) || !['PENDING_PAYMENT', 'PAID', 'EXPIRED', 'CANCELLED'].includes(row.status)) {
    throw new Error('Thông tin đặt vé không hợp lệ.')
  }
  return {
    id: row.id, bookingCode: row.booking_code, totalPrice: row.total_price, status: row.status, expiresAt: row.expires_at,
    startTime: row.showtime?.start_time, title: row.showtime?.movie?.title,
    cinema: row.showtime?.cinema?.name, room: row.showtime?.room?.name ?? undefined,
    seatLabels: (row.seats ?? []).flatMap(({ seat }) => seat ? [`${seat.row_label}${seat.seat_number}`] : []),
  }
}

export const api = {
  movies: async (): Promise<MobileMovie[]> => rows(await request<MovieRow[]>('/movies')).map(movieFields),
  movie: async (id: string) => movieFields(await request<MovieRow>(moviePath(id))),
  async showtimes(id: string): Promise<MobileShowtime[]> {
    const slots = await request<ShowtimeRow[]>(moviePath(id) + '/showtimes')
    return rows(slots).filter(slot => {
      if (typeof slot?.id !== 'string') throw new Error('Suất chiếu không hợp lệ.')
      return !slot._synthetic && !slot.id.startsWith('syn-')
    }).map(mapShowtime)
  },
  async bookingShowtime(id: string): Promise<BookableShowtime> {
    const slot = await request<ShowtimeRow & { price_standard: number; price_vip: number; movie?: { title: string } }>(`/showtimes/${encodeURIComponent(id)}`)
    if (slot.id !== id || slot._synthetic || !slot.movie?.title ||
        !Number.isFinite(slot.price_standard) || !Number.isFinite(slot.price_vip)) {
      throw new Error('Suất chiếu không khả dụng để đặt vé.')
    }
    return { ...mapShowtime(slot), title: slot.movie.title, priceStandard: slot.price_standard, priceVip: slot.price_vip }
  },
  async seats(showtimeId: string) {
    const seats = rows(await request<MobileSeat[]>(`/showtimes/${encodeURIComponent(showtimeId)}/seats`))
    if (seats.some(seat => !isUuid(seat?.id) || typeof seat.rowLabel !== 'string' || !Number.isInteger(seat.seatNumber) ||
        !['STANDARD', 'VIP'].includes(seat.seatType) || !['AVAILABLE', 'BOOKED'].includes(seat.status))) {
      throw new Error('Sơ đồ ghế không hợp lệ.')
    }
    return seats
  },
  async createBooking(showtimeId: string, seatIds: string[], token: string) {
    const booking = await request<{ id: string }>('/bookings', { showtimeId, seatIds }, token)
    if (!isUuid(booking.id)) throw new Error('Mã đặt vé không hợp lệ. Kiểm tra mục Vé của tôi.')
    return booking.id
  },
  async booking(id: string, token: string) {
    return mapBooking(await request<BookingRow>(`/bookings/${encodeURIComponent(id)}`, undefined, token))
  },
  async bookings(token: string) {
    return rows(await request<BookingRow[]>('/bookings', undefined, token)).map(mapBooking)
  },
  async payDemo(id: string, token: string) {
    const booking = await request<{ id: string; status: string }>(`/bookings/${encodeURIComponent(id)}/mock-pay`, {}, token)
    if (booking.id !== id || booking.status !== 'PAID') throw new Error('Chưa xác nhận thanh toán demo.')
  },
  comments: async (id: string) => rows(await request<MobileComment[]>(moviePath(id) + '/comments')).map(comment),
  addComment: async (id: string, input: CommentInput) =>
    comment(await request<MobileComment>(moviePath(id) + '/comments', input)),
  contact: ({ name, email, content }: Omit<CommentInput, 'rating'>) =>
    request<unknown>('/contact', { name, email, message: content }),
  async login(email: string, password: string) {
    const session = await request<SessionRow>('/auth/login', { email, password })
    if (!session.accessToken) throw new Error('Phản hồi thiếu token đăng nhập.')
    return mapSession(session)
  },
  register: async (input: { username: string; fullName?: string; email: string; password: string }) =>
    mapSession(await request<SessionRow>('/auth/register', input)),
  me: async (token: string) => profile((await request<{ user: UserRow }>('/auth/me', undefined, token)).user),
}
