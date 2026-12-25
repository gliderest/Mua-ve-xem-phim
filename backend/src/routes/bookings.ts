import { demoBooked } from '../lib/seats.js'
import { Router } from 'express'
import { z } from 'zod'
import { supabaseAdmin } from '../config/supabase.js'
import { requireAuth } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { AppError } from '../middleware/error.js'
import { ok, genBookingCode } from '../lib/api.js'
import type { Request } from 'express'

export const bookingRouter = Router()

const createSchema = z.object({
  showtimeId: z.string().uuid('Suất chiếu không hợp lệ.'),
  seatIds: z.array(z.string().uuid('Ghế không hợp lệ.')).min(1, 'Chọn ít nhất 1 ghế.'),
})

bookingRouter.use('/bookings', requireAuth)

/** Tạo booking PENDING_PAYMENT + booking_seats + payment PENDING */
bookingRouter.post('/bookings', validate(createSchema), async (req: Request, res, next) => {
  try {
    const user = (req as Request & { user: { id: string } }).user
    const { showtimeId, seatIds } = (req as Request & { validated: z.infer<typeof createSchema> }).validated

    const { data: st, error: stErr } = await supabaseAdmin
      .from('showtimes').select('movie_id,room_id,start_time').eq('id', showtimeId).maybeSingle()
    if (stErr) throw stErr
    if (!st) throw new AppError('Suất chiếu không tồn tại.', 404, 'SHOWTIME_NOT_FOUND')
    if (Date.parse(st.start_time) <= Date.now()) throw bookingError('SHOWTIME_STARTED')
    if (seatIds.some(id => demoBooked(st, id))) throw bookingError('SEAT_UNAVAILABLE')

    // DB xác nhận ghế thật và ghi cả 3 bảng trong một transaction.
    const { data: booking, error } = await supabaseAdmin.rpc('reserve_booking', {
      p_user: user.id, p_showtime: showtimeId, p_seats: seatIds, p_code: genBookingCode(),
    }).single<{ id: string; expires_at: string }>()
    if (error) throw bookingError(error.message, error)
    ok(res, { ...booking, seats: seatIds, expiresAt: booking.expires_at }, 201)
  } catch (e) { next(e) }
})

/** Vé của tôi */
bookingRouter.get('/bookings', async (req: Request, res, next) => {
  try {
    const user = (req as Request & { user: { id: string } }).user
    const { data, error } = await supabaseAdmin
      .from('bookings')
      .select('*, showtime:showtimes(start_time,movie_id), seats:booking_seats(seat:seats(*), price)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
    if (error) throw error
    ok(res, data ?? [])
  } catch (e) { next(e) }
})

/** Chi tiết booking (owner hoặc admin) */
bookingRouter.get('/bookings/:id', async (req: Request, res, next) => {
  try {
    const user = (req as Request & { user: { id: string; profile?: { role?: string } | null } }).user
    const { data, error } = await supabaseAdmin
      .from('bookings')
      .select('*, showtime:showtimes(*, movie:movies(*), cinema:cinemas(*), room:rooms(*)), seats:booking_seats(seat:seats(*), price)')
      .eq('id', req.params.id)
      .maybeSingle()
    if (error) throw error
    if (!data) throw new AppError('Không tìm thấy đặt vé.', 404, 'BOOKING_NOT_FOUND')
    if (data.user_id !== user.id && user.profile?.role !== 'ADMIN') {
      throw new AppError('Không có quyền xem vé này.', 403, 'FORBIDDEN')
    }
    ok(res, data)
  } catch (e) { next(e) }
})

/** Mock thanh toán: mô phỏng SePay xác nhận → PAID (demo, thay webhook thật ở deployment) */
bookingRouter.post('/bookings/:id/mock-pay', async (req: Request, res, next) => {
  try {
    const user = (req as Request & { user: { id: string; profile?: { role?: string } | null } }).user
    const { data: booking, error: getErr } = await supabaseAdmin
      .from('bookings').select('*').eq('id', req.params.id).maybeSingle()
    if (getErr) throw getErr
    if (!booking) throw new AppError('Không tìm thấy đặt vé.', 404, 'BOOKING_NOT_FOUND')
    if (booking.user_id !== user.id && user.profile?.role !== 'ADMIN') {
      throw new AppError('Không có quyền.', 403, 'FORBIDDEN')
    }
    const { data: updated, error } = await supabaseAdmin.rpc('pay_demo_booking', {
      p_booking: booking.id,
    }).single()
    if (error) throw bookingError(error.message, error)
    ok(res, updated)
  } catch (e) { next(e) }
})

// Chưa tích hợp xác thực giao dịch ngân hàng thật. Không chấp nhận callback giả.
export const sepayWebhookRouter = Router()
sepayWebhookRouter.post('/webhooks/sepay', (_req, _res, next) =>
  next(new AppError('Chưa hỗ trợ thanh toán ngân hàng thật.', 503, 'PAYMENT_DISABLED')))

const bookingErrors: Record<string, [string, number]> = {
  SHOWTIME_NOT_FOUND: ['Suất chiếu không tồn tại.', 404],
  SHOWTIME_STARTED: ['Suất chiếu đã bắt đầu. Vui lòng chọn suất khác.', 400],
  SEAT_NOT_FOUND: ['Một số ghế không hợp lệ.', 400],
  SEAT_UNAVAILABLE: ['Một số ghế vừa được đặt. Vui lòng chọn ghế khác.', 409],
  BOOKING_NOT_FOUND: ['Không tìm thấy đặt vé.', 404],
  ALREADY_PAID: ['Vé đã thanh toán.', 400],
  NOT_PENDING: ['Vé không còn chờ thanh toán.', 400],
  BOOKING_EXPIRED: ['Vé đã hết hạn thanh toán.', 400],
}
function bookingError(code: string, cause?: unknown) {
  const mapped = bookingErrors[code]
  return mapped ? new AppError(mapped[0], mapped[1], code) : cause ?? new Error(code)
}
