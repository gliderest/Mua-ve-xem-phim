import { Router } from 'express'
import { z } from 'zod'
import { supabaseAdmin } from '../config/supabase.js'
import { requireAuth, requireAdmin } from '../middleware/auth.js'
import { syncMovies } from '../lib/movies.js'
import { ok } from '../lib/api.js'
import type { Request } from 'express'

export const adminRouter = Router()

adminRouter.use(requireAuth, requireAdmin)

/* ---------------- Thống kê ---------------- */
adminRouter.get('/stats', async (_req, res, next) => {
  try {
    async function count(table: string, status?: string) {
      const query = supabaseAdmin.from(table).select('*', { count: 'exact', head: true })
      const result = await (status ? query.eq('status', status) : query)
      if (result.error) throw result.error
      return result.count ?? 0
    }
    const [movies, cinemas, bookings, paidBookings, pendingBookings, comments, contactMessages, users, views] =
      await Promise.all([
        count('movies'), count('cinemas'), count('bookings'), count('bookings', 'PAID'),
        count('bookings', 'PENDING_PAYMENT'), count('comments'), count('contact_messages'), count('profiles'),
        supabaseAdmin.from('website_views').select('count').limit(10000),
      ])
    if (views.error) throw views.error
    const totalViews = (views.data ?? []).reduce((sum, row) => sum + row.count, 0)
    ok(res, {
      movies, cinemas, bookings, paidBookings, pendingBookings, comments, contactMessages, users, totalViews,
    })
  } catch (e) { next(e) }
})

/* ---------------- Movies CRUD (admin) ---------------- */
const movieSchema = z.object({
  title: z.string().min(1),
  original_title: z.string().optional(),
  overview: z.string().optional(),
  duration_minutes: z.number().int().positive().optional(),
  genre: z.array(z.string()).optional(),
  release_date: z.string().optional(),
  language: z.string().optional(),
  certificate: z.string().optional(),
  poster_url: z.string().optional(),
  backdrop_url: z.string().optional(),
  status: z.enum(['NOW_SHOWING', 'COMING_SOON', 'ENDED']).optional(),
})

adminRouter.get('/movies', async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin.from('movies').select('*').order('created_at', { ascending: false })
    if (error) throw error
    ok(res, data ?? [])
  } catch (e) { next(e) }
})

adminRouter.post('/movies', async (req: Request, res, next) => {
  try {
    const parsed = movieSchema.parse(req.body)
    const { data, error } = await supabaseAdmin.from('movies').insert(parsed).select().single()
    if (error) throw error
    ok(res, data, 201)
  } catch (e) { next(e) }
})

adminRouter.put('/movies/:id', async (req: Request, res, next) => {
  try {
    const parsed = movieSchema.partial().parse(req.body)
    const { data, error } = await supabaseAdmin.from('movies').update(parsed).eq('id', req.params.id).select().single()
    if (error) throw error
    ok(res, data)
  } catch (e) { next(e) }
})

adminRouter.delete('/movies/:id', async (req: Request, res, next) => {
  try {
    const { error } = await supabaseAdmin.from('movies').delete().eq('id', req.params.id)
    if (error) throw error
    res.status(204).end()
  } catch (e) { next(e) }
})

/* ---------------- Đồng bộ phim từ TMDB (region=VN) ---------------- */
adminRouter.post('/movies/sync-tmdb', async (_req, res, next) => {
  try {
    ok(res, await syncMovies('manual'))
  } catch (e) { next(e) }
})
/* ---------------- Showtimes CRUD (admin) ---------------- */
const showtimeSchema = z.object({
  movie_id: z.string().uuid(),
  cinema_id: z.string().uuid(),
  room_id: z.string().uuid(),
  date: z.string(),
  start_time: z.string(),
  end_time: z.string(),
  price_standard: z.number().int().positive(),
  price_vip: z.number().int().positive(),
})

adminRouter.get('/showtimes', async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('showtimes')
      .select('*, movie:movies(id,title), cinema:cinemas(id,name), room:rooms(id,name)')
      .order('start_time', { ascending: true })
    if (error) throw error
    ok(res, data ?? [])
  } catch (e) { next(e) }
})

adminRouter.post('/showtimes', async (req: Request, res, next) => {
  try {
    const parsed = showtimeSchema.parse(req.body)
    const { data, error } = await supabaseAdmin.from('showtimes').insert(parsed).select().single()
    if (error) throw error
    ok(res, data, 201)
  } catch (e) { next(e) }
})

adminRouter.put('/showtimes/:id', async (req: Request, res, next) => {
  try {
    const parsed = showtimeSchema.partial().parse(req.body)
    const { data, error } = await supabaseAdmin.from('showtimes').update(parsed).eq('id', req.params.id).select().single()
    if (error) throw error
    ok(res, data)
  } catch (e) { next(e) }
})

adminRouter.delete('/showtimes/:id', async (req: Request, res, next) => {
  try {
    const { error } = await supabaseAdmin.from('showtimes').delete().eq('id', req.params.id)
    if (error) throw error
    res.status(204).end()
  } catch (e) { next(e) }
})

/* ---------------- Comments admin ---------------- */
adminRouter.get('/comments', async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('comments').select('*, movie:movies(id,title)').order('created_at', { ascending: false })
    if (error) throw error
    ok(res, data ?? [])
  } catch (e) { next(e) }
})

adminRouter.delete('/comments/:id', async (req: Request, res, next) => {
  try {
    const { error } = await supabaseAdmin.from('comments').delete().eq('id', req.params.id)
    if (error) throw error
    res.status(204).end()
  } catch (e) { next(e) }
})

/* ---------------- Contact admin ---------------- */
adminRouter.get('/contact', async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('contact_messages').select('*').order('created_at', { ascending: false })
    if (error) throw error
    ok(res, data ?? [])
  } catch (e) { next(e) }
})

adminRouter.put('/contact/:id', async (req: Request, res, next) => {
  try {
    const status = (req.body?.status as string) ?? 'RESOLVED'
    const { data, error } = await supabaseAdmin
      .from('contact_messages').update({ status }).eq('id', req.params.id).select().single()
    if (error) throw error
    ok(res, data)
  } catch (e) { next(e) }
})
