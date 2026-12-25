import { supabaseAdmin } from '../config/supabase.js'

/** Cùng một quy tắc cho sơ đồ ghế và lần kiểm tra lại trước khi đặt. */
export async function bookedSeats(showtimeId: string) {
  const bookings = await supabaseAdmin.from('bookings')
    .select('id, status, expires_at').eq('showtime_id', showtimeId)
  if (bookings.error) throw bookings.error
  const now = Date.now()
  const activeIds = bookings.data
    .filter(b => b.status === 'PAID' || (b.status === 'PENDING_PAYMENT' && Date.parse(b.expires_at) > now))
    .map(b => b.id)
  if (!activeIds.length) return new Set<string>()

  const seats = await supabaseAdmin.from('booking_seats').select('seat_id').in('booking_id', activeIds)
  if (seats.error) throw seats.error
  return new Set<string>(seats.data.map(row => row.seat_id))
}
