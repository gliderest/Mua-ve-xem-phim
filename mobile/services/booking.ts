import type { MobileBooking } from '../types'

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const uuidPattern = new RegExp('^' + uuid + '$', 'i')
const syntheticPattern = new RegExp(`^syn-${uuid}-(?:${uuid}|tmdb-[0-9]+)-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{2}:[0-9]{2}$`, 'i')

export const isUuid = (value: unknown): value is string => typeof value === 'string' && uuidPattern.test(value)
export const isShowtimeId = (value: unknown): value is string =>
  typeof value === 'string' && (uuidPattern.test(value) || syntheticPattern.test(value))

type BookingDestination = '/tickets' | `/booking/${string}` | `/ticket/${string}`

export function bookingDestination(value: unknown): BookingDestination | undefined {
  if (value === '/tickets') return value
  if (typeof value !== 'string') return undefined
  const [, route, id, ...rest] = value.split('/')
  if (!value.startsWith('/') || rest.length) return undefined
  if (route === 'booking' && isShowtimeId(id)) return `/booking/${id}`
  if (route === 'ticket' && isUuid(id)) return `/ticket/${id}`
}

export const showtimeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
})
export const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })

const statusLabel: Record<MobileBooking['status'], string> = {
  PENDING_PAYMENT: 'Chờ thanh toán', PAID: 'Đã thanh toán', EXPIRED: 'Đã hết hạn', CANCELLED: 'Đã hủy',
}

export function bookingStatus(booking: MobileBooking, now = Date.now()) {
  return booking.status === 'PENDING_PAYMENT' && Date.parse(booking.expiresAt) <= now
    ? statusLabel.EXPIRED : statusLabel[booking.status]
}
