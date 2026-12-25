import type { Booking, Comment, Movie, Seat, Showtime, User } from '../web/src/types'

export type { MovieStatus } from '../web/src/types'
export type MobileMovie = Pick<Movie, 'id' | 'title' | 'genre' | 'status'> &
  Partial<Pick<Movie, 'description' | 'durationMinutes' | 'releaseDate' | 'rating' | 'posterUrl' | 'backdropUrl' | 'originalTitle'>>
export type MobileShowtime = Pick<Showtime, 'id' | 'startTime' | 'priceStandard'> & { cinema: string; room?: string; synthetic: boolean }
export type BookableShowtime = MobileShowtime & Pick<Showtime, 'priceVip'> & { title: string }
export type MobileSeat = Pick<Seat, 'id' | 'rowLabel' | 'seatNumber' | 'seatType'> & { status: 'AVAILABLE' | 'BOOKED' }
export type MobileBooking = Pick<Booking, 'id' | 'bookingCode' | 'totalPrice' | 'status' | 'expiresAt'> & {
  startTime?: string
  title?: string
  cinema?: string
  room?: string
  seatLabels: string[]
}
export type MobileComment = Pick<Comment, 'id' | 'name' | 'content' | 'rating'>
export type MobileUser = Pick<User, 'id'> & Partial<Pick<User, 'email' | 'username' | 'fullName'>>
export type CommentInput = Pick<Comment, 'name' | 'content' | 'rating'> & { email: string }
