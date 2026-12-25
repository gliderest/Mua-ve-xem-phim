import type { Booking, Cinema, Comment, Movie, Seat, Showtime, AdminStats, ContactMessage } from '@/types'
import { profile, movieFields, type MovieRow, type UserRow, type SessionRow } from '@/lib/contract'
import { cinemaTime } from '@/lib/time'
import { tmdbService } from './tmdb'
import { MOCK_CINEMAS } from '@/data/mock'

import { http } from './http'

export const authService = {
  login: (email: string, password: string) => http<SessionRow>('/auth/login', 'POST', { email, password }),
  register: (username: string, email: string, password: string) =>
    http<SessionRow>('/auth/register', 'POST', { username, email, password, fullName: username }),
  async me() {
    if (!localStorage.getItem('cinega_token')) return null
    return profile((await http<{ user: UserRow }>('/auth/me')).user)
  },
}

interface RowCinema {
  id: string
  name: string
  address?: string | null
  district?: string | null
  description?: string | null
  room_count?: number | null
  room_list?: RowRoom[]
}

interface RowRoom {
  id: string
  cinema_id: string
  name: string
  rows?: number
  cols?: number
}

interface RowShowtime {
  id: string
  movie_id: string
  cinema_id: string
  room_id: string
  date: string
  _synthetic?: boolean
  start_time: string
  end_time: string
  price_standard: number
  price_vip: number
}

interface RowSeat {
  id: string
  row_label: string
  seat_number: number
  seat_type: string
  status?: string
}

interface RowComment {
  id: string
  movie_id: string
  name: string
  content: string
  rating: number
  created_at: string
}

interface RowBooking {
  id: string
  booking_code: string
  user_id: string
  showtime_id: string
  total_price: number
  showtime?: { start_time: string; movie_id: string }
  status: Booking['status']
  expires_at: string
  created_at: string
  seats?: Array<{ seat: RowSeat; price: number }>
}

function mapMovie(m: MovieRow): Movie {
  return {
    ...movieFields(m),
    tmdbId: m.tmdb_id ?? undefined,
    description: m.overview ?? '',
    durationMinutes: m.duration_minutes ?? 120,
    director: '',
    cast: [],
    releaseDate: m.release_date ?? '',
    language: m.language ?? '',
    rated: m.certificate ?? '',
    hue: m.tmdb_id ? (m.tmdb_id * 47) % 360 : 30,
    artIndex: m.tmdb_id ? m.tmdb_id % 8 : 0,
    rating: m.rating ?? 0,
    reviewCount: m.vote_count ?? 0,
    slug: String(m.tmdb_id ?? m.id),
  }
}

function mapComment(c: RowComment): Comment {
  return {
    id: c.id,
    movieId: c.movie_id,
    name: c.name,
    content: c.content,
    rating: c.rating,
    createdAt: c.created_at,
  }
}

export const contact = (name: string, email: string, message: string) =>
  http<{ id: string }>('/contact', 'POST', { name, email, message }).then(result => {
    if (!result.id) throw new Error('Chưa nhận được xác nhận liên hệ.')
  })

const mapShowtime = (s: RowShowtime): Showtime => ({
  id: s.id,
  movieId: s.movie_id,
  synthetic: s._synthetic || s.id.startsWith('syn-'),
  cinemaId: s.cinema_id,
  roomId: s.room_id,
  date: s.date,
  startTime: s.start_time,
  endTime: s.end_time,
  priceStandard: s.price_standard,
  priceVip: s.price_vip,
})

/* ============================================================
   MOVIES — đọc từ Supabase (bảng movies, do admin sync TMDB)
   Cache nhẹ 60s để chuyển tab không bị giật/biến mất phim.
   ============================================================ */
let moviesCache: { exp: number; data: Movie[] } | null = null
let moviesInflight: Promise<Movie[]> | null = null
let cinemasCache: { exp: number; data: Cinema[] } | null = null
let cinemasInflight: Promise<Cinema[]> | null = null

export const movieService = {
  async list(): Promise<Movie[]> {
    if (moviesCache && moviesCache.exp > Date.now()) return moviesCache.data
    if (moviesInflight) return moviesInflight
    moviesInflight = http<MovieRow[]>('/movies')
      .then((rows) => {
        const mapped = (rows ?? []).map(mapMovie)
        if (mapped.length > 0) moviesCache = { exp: Date.now() + 60_000, data: mapped }
        return mapped
      })
      .finally(() => { moviesInflight = null })
    return moviesInflight
  },
  async byId(id: string): Promise<Movie> {
    if (id.startsWith('tmdb-') && tmdbService.enabled) return tmdbService.movieById(Number(id.slice(5)))
    const m = await http<MovieRow>(`/movies/${id}`)
    return mapMovie(m)
  },
  async showtimes(movieId: string): Promise<Showtime[]> {
    const rows = await http<RowShowtime[]>(`/movies/${movieId}/showtimes`)
    return (rows ?? []).map(mapShowtime)
  },
  async comments(movieId: string): Promise<Comment[]> {
    const rows = await http<RowComment[]>(`/movies/${movieId}/comments`)
    return rows.map(mapComment)
  },
  async comment(movieId: string, input: { name: string; email: string; content: string; rating: number }) {
    return mapComment(await http<RowComment>(`/movies/${movieId}/comments`, 'POST', input))
  },
}

/** Chỉ dùng TMDB trực tiếp khi catalog rỗng hoặc không kết nối được. */
export async function loadCatalog() {
  let movies: Movie[]
  try {
    movies = await movieService.list()
  } catch (error) {
    if (!tmdbService.enabled) throw error
    movies = []
  }
  const fallback = !movies.length && tmdbService.enabled
  if (fallback) {
    const [now, upcoming] = await Promise.all([tmdbService.nowPlayingVN(12), tmdbService.upcomingVN(8)])
    movies = [...now, ...upcoming]
  }
  const active = movies.filter(m => m.status !== 'ENDED')
  return { movies: [...new Map(active.map(m => [m.id, m])).values()], fallback }
}

/* ============================================================
   CINEMAS / ROOMS
   ============================================================ */
export const cinemaService = {
  async list(): Promise<Cinema[]> {
    if (cinemasCache && cinemasCache.exp > Date.now()) return cinemasCache.data
    if (cinemasInflight) return cinemasInflight
    cinemasInflight = http<RowCinema[]>('/cinemas')
      .then((rows) => {
        const mapped = (rows ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          address: c.address ?? '',
          district: c.district ?? '',
          description: c.description ?? '',
          rooms: c.room_count ?? c.room_list?.length ?? 1,
          roomList: c.room_list?.map(r => ({
            id: r.id, name: r.name, cinemaId: r.cinema_id, rows: r.rows ?? 9, cols: r.cols ?? 13,
          })),
        }))
        const result = mapped.length > 0 ? mapped : MOCK_CINEMAS
        cinemasCache = { exp: Date.now() + 120_000, data: result }
        return result
      })
      .catch(() => MOCK_CINEMAS)
      .finally(() => { cinemasInflight = null })
    return cinemasInflight
  },
}

const DEFAULT_SHOWTIME_SLOTS = ['09:30', '12:30', '15:30', '18:30', '21:15'] as const

/** Bổ sung đủ 5 khung giờ chuẩn cho cặp (movieId, cinemaId, date) nếu backend chưa có suất thật. */
export function fillShowtimeSlots(
  existing: Showtime[],
  movieId: string,
  cinemaId: string,
  date: string,
): Showtime[] {
  const seen = new Set(existing.map(s => cinemaTime(s.startTime)))
  const merged = [...existing]
  for (const t of DEFAULT_SHOWTIME_SLOTS) {
    if (seen.has(t)) continue
    merged.push({
      id: `syn-${cinemaId}-${movieId}-${date}-${t}`,
      synthetic: true,
      movieId,
      cinemaId,
      roomId: '',
      date,
      startTime: `${date}T${t}:00+07:00`,
      endTime: `${date}T${t}:00+07:00`,
      priceStandard: 90000,
      priceVip: 120000,
    })
  }
  return merged.sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))
}

/* ============================================================
   SHOWTIMES
   ============================================================ */
type ShowtimeDetailRow = RowShowtime & {
  movie?: MovieRow
  cinema?: RowCinema
  room?: RowRoom
}

async function showtimeDetail(row: ShowtimeDetailRow) {
  const slot = mapShowtime(row)
  const movie = row.movie ?? await http<MovieRow>('/movies/' + slot.movieId)
  const venue = row.room && row.cinema ? { room: row.room, cinema: row.cinema }
    : await http<{ room: RowRoom; cinema: RowCinema }>('/rooms/' + slot.roomId)
  if (!movie || !venue.room || !venue.cinema) throw new Error('Thiếu thông tin phim hoặc phòng chiếu.')
  return { ...slot, movie, ...venue }
}

export const showtimeService = {
  async byId(id: string) {
    return showtimeDetail(await http<ShowtimeDetailRow>('/showtimes/' + id))
  },
  async byCinema(cinemaId: string, date: string) {
    const rows = await http<RowShowtime[]>(`/cinemas/${cinemaId}/showtimes?date=${date}`)
    return rows.map(mapShowtime)
  },
  async all(): Promise<Showtime[]> {
    const rows = await http<RowShowtime[]>('/admin/showtimes')
    return (rows ?? []).map(mapShowtime)
  },
  save(st: Omit<Showtime, 'id'>, id: string | null) {
    return http<RowShowtime>(id ? '/admin/showtimes/' + id : '/admin/showtimes', id ? 'PUT' : 'POST', {
      movie_id: st.movieId,
      cinema_id: st.cinemaId,
      room_id: st.roomId,
      date: st.date,
      start_time: st.startTime,
      end_time: st.endTime,
      price_standard: st.priceStandard,
      price_vip: st.priceVip,
    })
  },
  delete: (id: string) => http<void>('/admin/showtimes/' + id, 'DELETE'),
}

export const adminService = {
  async stats(): Promise<AdminStats> {
    const data = await http<{
      totalViews: number; users: number; movies: number; bookings: number; paidBookings: number; pendingBookings: number
    }>('/admin/stats')
    return { ...data, totalUsers: data.users, totalMovies: data.movies, totalBookings: data.bookings }
  },
  async deleteMovie(id: string) {
    await http<void>(`/admin/movies/${id}`, 'DELETE')
    moviesCache = null
  },
  async comments() {
    const rows = await http<Array<RowComment & { movie?: { title: string } }>>('/admin/comments')
    return rows.map(row => ({ ...mapComment(row), title: row.movie?.title }))
  },
  deleteComment: (id: string) => http<void>(`/admin/comments/${id}`, 'DELETE'),
  async messages(): Promise<ContactMessage[]> {
    const rows = await http<Array<Omit<ContactMessage, 'createdAt'> & { created_at: string }>>('/admin/contact')
    return rows.map(row => ({ ...row, createdAt: row.created_at }))
  },
  async updateContactStatus(id: string, status: ContactMessage['status']): Promise<ContactMessage> {
    const row = await http<Omit<ContactMessage, 'createdAt'> & { created_at: string }>(`/admin/contact/${id}`, 'PUT', { status })
    return { ...row, createdAt: row.created_at }
  },
}

/* ============================================================
   SEATS — đọc sơ đồ ghế + trạng thái từ backend
   ============================================================ */
export const seatService = {
  async seatsFor(showtimeId: string): Promise<Seat[]> {
    const rows = await http<Array<RowSeat & { rowLabel?: string; seatNumber?: number; seatType?: string }>>(`/showtimes/${showtimeId}/seats`)
    return (rows ?? []).map((r) => ({
      id: r.id,
      roomId: '',
      rowLabel: r.rowLabel ?? r.row_label,
      seatNumber: r.seatNumber ?? r.seat_number,
      seatType: (r.seatType ?? r.seat_type) === 'VIP' ? 'VIP' : 'STANDARD',
      status: (r.status as Seat['status']) ?? 'AVAILABLE',
    }))
  },
}

/* ============================================================
   BOOKINGS — tạo booking real qua backend
   ============================================================ */
const mapBooking = (b: RowBooking): Booking => ({
  id: b.id,
  bookingCode: b.booking_code,
  userId: b.user_id,
  showtimeId: b.showtime_id,
  movieId: b.showtime?.movie_id,
  startTime: b.showtime?.start_time,
  totalPrice: b.total_price,
  status: b.status,
  expiresAt: b.expires_at,
  createdAt: b.created_at,
  seats: (b.seats ?? []).map((row) => {
    const s = row?.seat
    return {
      id: s?.id ?? '',
      roomId: '',
      rowLabel: s?.row_label ?? '',
      seatNumber: s?.seat_number ?? 0,
      seatType: s?.seat_type === 'VIP' ? 'VIP' : 'STANDARD',
      status: 'SELECTED' as const,
    }
  }),
})

export const bookingService = {
  create(showtimeId: string, seatIds: string[]) {
    if (!localStorage.getItem('cinega_token')) throw new Error('Vui lòng đăng nhập để đặt vé.')
    return http<{ id: string }>('/bookings', 'POST', { showtimeId, seatIds })
  },
  async byId(id: string) {
    const row = await http<RowBooking & { showtime?: ShowtimeDetailRow }>('/bookings/' + id)
    const showtime = row.showtime?.id
      ? await showtimeDetail(row.showtime)
      : await showtimeService.byId(row.showtime_id)
    return { ...mapBooking(row), movieId: showtime.movieId, showtime }
  },
  async markPaid(id: string) {
    const booking = await http<RowBooking>(`/bookings/${id}/mock-pay`, 'POST')
    if (booking.status !== 'PAID') throw new Error('Chưa xác nhận thanh toán.')
  },
  async mine() {
    return (await http<RowBooking[]>('/bookings')).map(mapBooking)
  },
}
