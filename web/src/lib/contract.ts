import type { Booking, MovieStatus, Role } from '../types'

export type MovieRow = {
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
  tmdb_id?: number | null
  language?: string | null
  certificate?: string | null
  vote_count?: number | null
  status: MovieStatus
}

export type UserRow = {
  id: string
  email: string | null
  username: string
  full_name: string | null
  role: Role
}

export type SessionRow = { user: UserRow | null; accessToken: string | null; message?: string }

export function profile(user: UserRow | null) {
  if (!user || typeof user.id !== 'string' || !user.id || typeof user.username !== 'string') {
    throw new Error('Phản hồi đăng nhập thiếu hồ sơ tài khoản.')
  }
  return {
    id: user.id,
    email: user.email ?? '',
    username: user.username,
    fullName: user.full_name ?? user.username,
    role: user.role,
  }
}

export function movieFields(row: MovieRow) {
  if (!row || typeof row.id !== 'string' || typeof row.title !== 'string' ||
      !['NOW_SHOWING', 'COMING_SOON', 'ENDED'].includes(row.status) ||
      [row.original_title, row.overview, row.poster_url, row.backdrop_url].some(v => v != null && typeof v !== 'string') ||
      (row.duration_minutes != null && !Number.isFinite(row.duration_minutes)) ||
      (row.rating != null && (!Number.isFinite(row.rating) || row.rating < 0 || row.rating > 10)) ||
      (row.genre != null && (!Array.isArray(row.genre) || row.genre.some(g => typeof g !== 'string'))) ||
      (row.release_date != null && (typeof row.release_date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.release_date)))) {
    throw new Error('Dữ liệu phim không hợp lệ.')
  }
  return {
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
  }
}

export function messageError(name: string, email: string, content: string, comment: boolean) {
  if (name.length < 2) return 'Họ tên cần ít nhất 2 ký tự.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Email không hợp lệ.'
  const min = comment ? 4 : 5
  if (content.length < min) return `Nội dung cần ít nhất ${min} ký tự.`
}

export const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 })
export const formatVND = (amount: number) => vnd.format(amount)
export function effectiveBookingStatus(booking: Pick<Booking, 'status' | 'expiresAt'>, now = Date.now()) {
  return booking.status === 'PENDING_PAYMENT' && Date.parse(booking.expiresAt) <= now ? 'EXPIRED' : booking.status
}
