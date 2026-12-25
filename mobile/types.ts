import type { Comment, Movie, Showtime, User } from '../web/src/types'

export type { MovieStatus } from '../web/src/types'
export type MobileMovie = Pick<Movie, 'id' | 'title' | 'genre' | 'status'> &
  Partial<Pick<Movie, 'description' | 'durationMinutes' | 'releaseDate' | 'rating' | 'posterUrl' | 'backdropUrl' | 'originalTitle'>>
export type MobileShowtime = Pick<Showtime, 'id' | 'startTime'> & { cinema: string; room?: string }
export type MobileComment = Pick<Comment, 'id' | 'name' | 'content' | 'rating'>
export type MobileUser = Pick<User, 'id'> & Partial<Pick<User, 'email' | 'username' | 'fullName'>>
export type CommentInput = Pick<Comment, 'name' | 'content' | 'rating'> & { email: string }
