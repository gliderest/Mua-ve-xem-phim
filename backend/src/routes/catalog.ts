import { bookedSeats } from '../lib/seats.js'
import { movieRow, syncMovies, tmdb, vietnamDate } from '../lib/movies.js'
import { Router } from 'express'
import { z } from 'zod'
import { supabaseAdmin } from '../config/supabase.js'
import { validate } from '../middleware/validate.js'
import { AppError } from '../middleware/error.js'
import { ok } from '../lib/api.js'
import { env } from '../config/env.js'
import type { Request } from 'express'

export const catalogRouter = Router()

/* ---------------- Đồng bộ TMDB theo TTL ---------------- */
let lastTmdbSyncAt = 0
let tmdbSyncInflight: Promise<void> | null = null
const TMDB_SYNC_TTL_MS = 30 * 60 * 1000 // 30 phút

async function syncTmdbLatest(force = false): Promise<void> {
  if (!env.TMDB_API_KEY) return
  const now = Date.now()
  if (!force && now - lastTmdbSyncAt < TMDB_SYNC_TTL_MS) return
  if (tmdbSyncInflight) return tmdbSyncInflight

  tmdbSyncInflight = syncMovies('auto')
    .then(() => { lastTmdbSyncAt = Date.now() })
    .catch(() => { console.warn('Đồng bộ TMDB gián đoạn, dùng danh mục đã lưu.') })
    .finally(() => { tmdbSyncInflight = null })

  return tmdbSyncInflight
}

/* ---------------- Movies ---------------- */
catalogRouter.get('/movies', async (req: Request, res, next) => {
  try {
    // Đồng bộ phim mới nhất từ TMDB (có cache 30 phút, hoặc ép refresh với ?refresh=1)
    await syncTmdbLatest(req.query.refresh === '1')
    const status = req.query.status as string | undefined
    let query = supabaseAdmin.from('movies').select('*').order('release_date', { ascending: false })
    if (status && ['NOW_SHOWING', 'COMING_SOON', 'ENDED'].includes(status)) {
      query = query.eq('status', status)
    }
    const { data, error } = await query
    if (error) throw error
    ok(res, data ?? [])
  } catch (e) { next(e) }
})

catalogRouter.get('/movies/:id', async (req: Request, res, next) => {
  try {
    const { data, error } = await supabaseAdmin.from('movies').select('*').eq('id', req.params.id).maybeSingle()
    if (error) throw error
    if (!data) throw new AppError('Không tìm thấy phim.', 404, 'MOVIE_NOT_FOUND')
    ok(res, data)
  } catch (e) { next(e) }
})

function vietnamTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit',
  })
}

const DEFAULT_SHOWTIME_SLOTS = ['09:30', '12:30', '15:30', '18:30', '21:15']

function demoSlot(movie: string, cinema: string, room: string | null, date: string, time: string) {
  const start = date + 'T' + time + ':00+07:00'
  return {
    id: ['syn', cinema, movie, date, time].join('-'),
    _synthetic: true,
    movie_id: movie,
    cinema_id: cinema,
    room_id: room,
    date,
    start_time: start,
    end_time: start,
    price_standard: 90000,
    price_vip: 120000,
  }
}

function byStart(a: { start_time: string }, b: { start_time: string }) {
  return Date.parse(a.start_time) - Date.parse(b.start_time)
}

/* ---------------- Showtimes của phim --------------------
   Trả suất thật trong DB, đồng thời bổ sung đủ các slot giờ chiếu
   cho MỌI phim (trừ ENDED) ở MỌI rạp trong 7 ngày tới,
   kể cả phim vừa đồng bộ/cập nhật từ TMDB.
   -------------------------------------------------------- */
catalogRouter.get('/movies/:id/showtimes', async (req: Request, res, next) => {
  try {
    const movieId = req.params.id
    const isTmdbId = movieId.startsWith('tmdb-')
    const movieRes = isTmdbId
      ? await supabaseAdmin.from('movies').select('id, status, duration_minutes').eq('tmdb_id', Number(movieId.slice(5))).maybeSingle()
      : await supabaseAdmin.from('movies').select('id, status, duration_minutes').eq('id', movieId).maybeSingle()
    if (movieRes.error) throw movieRes.error

    const resolvedMovieId = (movieRes.data as { id?: string } | null)?.id ?? movieId
    const status = (movieRes.data as { status?: string } | null)?.status

    const realShowtimes = !resolvedMovieId.startsWith('tmdb-')
      ? await supabaseAdmin
          .from('showtimes')
          .select('*, cinema:cinemas(name, district), room:rooms(name)')
          .eq('movie_id', resolvedMovieId)
          .gte('start_time', new Date().toISOString())
          .order('start_time', { ascending: true })
      : null
    if (realShowtimes?.error) throw realShowtimes.error
    const real = realShowtimes?.data ?? []

    if (status === 'ENDED') {
      ok(res, real)
      return
    }

    const [{ data: cinemas, error: cErr }, { data: rooms, error: roomErr }] = await Promise.all([
      supabaseAdmin.from('cinemas').select('id, name, district').order('name'),
      supabaseAdmin.from('rooms').select('id, cinema_id, name').order('created_at'),
    ])
    if (cErr) throw cErr
    if (roomErr) throw roomErr

    const existingSlotKeys = new Set<string>()
    for (const s of real as Array<{ cinema_id: string; date: string; start_time: string }>) {
      const hhmm = vietnamTime(s.start_time)
      existingSlotKeys.add(`${s.cinema_id}|${s.date}|${hhmm}`)
    }

    const synthetic = []
    for (let d = 0; d < 7; d++) {
      const date = vietnamDate(new Date(Date.now() + d * 86400000))
      for (const c of cinemas ?? []) {
        const room = (rooms ?? []).find((r: { cinema_id: string }) => r.cinema_id === c.id)
        for (const t of DEFAULT_SHOWTIME_SLOTS) {
          if (existingSlotKeys.has(`${c.id}|${date}|${t}`)) continue
          synthetic.push({
            ...demoSlot(resolvedMovieId, c.id, room?.id ?? null, date, t),
            cinema: { name: c.name, district: c.district ?? '' },
            room: { name: room?.name ?? null },
          })
        }
      }
    }

    const all = [...real, ...synthetic].sort(byStart)
    ok(res, all)
  } catch (e) { next(e) }
})

/* ---------------- Cinemas ---------------- */
catalogRouter.get('/cinemas', async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin.from('cinemas').select('*, rooms(count), room_list:rooms(id,name,cinema_id,rows,cols)').order('name')
    if (error) throw error
    ok(res, data)
  } catch (e) { next(e) }
})

catalogRouter.get('/cinemas/:id', async (req: Request, res, next) => {
  try {
    const { data, error } = await supabaseAdmin.from('cinemas').select('*').eq('id', req.params.id).maybeSingle()
    if (error) throw error
    if (!data) throw new AppError('Không tìm thấy rạp.', 404, 'CINEMA_NOT_FOUND')
    ok(res, data)
  } catch (e) { next(e) }
})

/* ---------------- Showtimes của rạp — mọi phim đang hoạt động đều có đủ slot ---------------- */
catalogRouter.get('/cinemas/:id/showtimes', async (req: Request, res, next) => {
  try {
    const cinemaId = req.params.id
    const date = (req.query.date as string) || vietnamDate()

    const [{ data: existing, error: stErr }, { data: activeMovies, error: mvErr }, { data: rooms, error: roomErr }] = await Promise.all([
      supabaseAdmin
        .from('showtimes')
        .select('*, movie:movies(id, title, poster_url, status, duration_minutes, genre)')
        .eq('cinema_id', cinemaId)
        .eq('date', date)
        .order('start_time', { ascending: true }),
      supabaseAdmin
        .from('movies')
        .select('id, title, poster_url, status, duration_minutes, genre')
        .neq('status', 'ENDED'),
      supabaseAdmin
        .from('rooms')
        .select('id')
        .eq('cinema_id', cinemaId)
        .order('created_at')
        .limit(1),
    ])
    if (stErr) throw stErr
    if (mvErr) throw mvErr
    if (roomErr) throw roomErr

    const fallbackRoomId = rooms?.[0]?.id ?? null
    const existingKeys = new Set(
      (existing ?? []).map(s => `${s.movie_id}|${vietnamTime(s.start_time)}`),
    )

    const synthetic = []
    for (const mv of activeMovies ?? []) {
      for (const t of DEFAULT_SHOWTIME_SLOTS) {
        if (existingKeys.has(`${mv.id}|${t}`)) continue
        synthetic.push({
          ...demoSlot(mv.id, cinemaId, fallbackRoomId, date, t),
          movie: mv,
        })
      }
    }

    const all = [...(existing ?? []), ...synthetic].sort(byStart)

    ok(res, all)
  } catch (e) { next(e) }
})

catalogRouter.get('/rooms/:id', async (req: Request, res, next) => {
  try {
    const { data: room, error: roomErr } = await supabaseAdmin
      .from('rooms').select('*').eq('id', req.params.id).maybeSingle()
    if (roomErr || !room) throw new AppError('Không tìm thấy phòng chiếu.', 404, 'ROOM_NOT_FOUND')
    const { data: cinema } = await supabaseAdmin
      .from('cinemas').select('*').eq('id', room.cinema_id).maybeSingle()
    ok(res, { room, cinema })
  } catch (e) { next(e) }
})

/* ---------------- Showtime detail + seats ---------------- */
const SYN_RE = /^syn-([0-9a-f-]{36}|[a-z0-9_-]+)-([0-9a-f-]{36}|tmdb-\d+)-(\d{4}-\d{2}-\d{2})-(\d{2}:\d{2})$/i
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function ensureTmdbMovieInDb(tmdbId: number): Promise<{ id: string; duration_minutes?: number | null } | null> {
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('movies')
    .select('id, duration_minutes')
    .eq('tmdb_id', tmdbId)
    .maybeSingle()
  if (lookupError) throw lookupError
  if (existing) return existing as { id: string; duration_minutes?: number | null }

  let payload: Record<string, unknown> = {
    tmdb_id: tmdbId,
    title: `Phim TMDB #${tmdbId}`,
    status: 'NOW_SHOWING',
  }

  if (env.TMDB_API_KEY) {
    try {
      const movie = await tmdb<Parameters<typeof movieRow>[0]>(String(tmdbId))
      payload = movieRow({ ...movie, runtime: movie.runtime ?? 120 })
    } catch {
      console.warn('Dùng thông tin phim tối thiểu cho lịch demo.')
    }
  }

  const { data: upserted, error } = await supabaseAdmin
    .from('movies')
    .upsert(payload, { onConflict: 'tmdb_id' })
    .select('id, duration_minutes')
    .single()
  if (error) throw error
  return upserted as { id: string; duration_minutes?: number | null }
}

async function ensureSeatsForRoom(roomId: string) {
  const rowLabels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']
  const seatsPayload: Array<{ room_id: string; row_label: string; seat_number: number; seat_type: 'STANDARD' | 'VIP' }> = []
  for (const rowLabel of rowLabels) {
    const seatType = rowLabel === 'F' || rowLabel === 'G' || rowLabel === 'H' ? 'VIP' : 'STANDARD'
    for (let num = 1; num <= 13; num++) {
      seatsPayload.push({ room_id: roomId, row_label: rowLabel, seat_number: num, seat_type: seatType })
    }
  }
  const { data: inserted, error } = await supabaseAdmin.from('seats').insert(seatsPayload).select('*')
  if (error) throw error
  return inserted
}

async function ensureRoomForCinema(cinemaId: string): Promise<string | null> {
  const { data: room, error } = await supabaseAdmin
    .from('rooms')
    .select('id')
    .eq('cinema_id', cinemaId)
    .order('created_at')
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (room?.id) return room.id

  const { data: createdRoom, error: roomErr } = await supabaseAdmin
    .from('rooms')
    .insert({ cinema_id: cinemaId, name: 'Phòng 1', rows: 9, cols: 13 })
    .select('id')
    .single()
  if (roomErr || !createdRoom?.id) return null

  await ensureSeatsForRoom(createdRoom.id)
  return createdRoom.id
}

async function resolveSyntheticShowtime(rawId: string) {
  const m = SYN_RE.exec(rawId)
  if (!m) return null
  const [, rawCinemaId, rawMovieId, date, hhmm] = m
  const startIso = `${date}T${hhmm}:00+07:00`

  let cinemaId = rawCinemaId
  if (!UUID_RE.test(cinemaId)) {
    const { data: firstCinema } = await supabaseAdmin.from('cinemas').select('id').order('name').limit(1).maybeSingle()
    if (!firstCinema?.id) return null
    cinemaId = firstCinema.id
  }

  const movie = rawMovieId.startsWith('tmdb-')
    ? await ensureTmdbMovieInDb(Number(rawMovieId.slice(5)))
    : (await supabaseAdmin.from('movies').select('id, duration_minutes').eq('id', rawMovieId).maybeSingle()).data

  if (!movie?.id) return null

  // Kiểm tra nếu đã có suất chiếu thật trùng rạp + phim + giờ bắt đầu
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('showtimes')
    .select('*, movie:movies(*), cinema:cinemas(*), room:rooms(*)')
    .eq('cinema_id', cinemaId)
    .eq('movie_id', movie.id)
    .eq('date', date)
    .gte('start_time', startIso)
    .lte('start_time', `${date}T${hhmm}:59+07:00`)
    .limit(1)
    .maybeSingle()
  if (lookupError) throw lookupError
  if (existing) return existing

  const roomId = await ensureRoomForCinema(cinemaId)
  if (!roomId) return null

  const durationMs = ((movie as { duration_minutes?: number | null }).duration_minutes ?? 120) * 60_000
  const endIso = new Date(new Date(startIso).getTime() + durationMs).toISOString()

  const { data: created, error } = await supabaseAdmin
    .from('showtimes')
    .insert({
      movie_id: movie.id,
      cinema_id: cinemaId,
      room_id: roomId,
      date,
      start_time: startIso,
      end_time: endIso,
      price_standard: 90000,
      price_vip: 120000,
    })
    .select('*, movie:movies(*), cinema:cinemas(*), room:rooms(*)')
    .single()
  if (error) throw error
  return created
}

catalogRouter.get('/showtimes/:id', async (req: Request, res, next) => {
  try {
    if (req.params.id.startsWith('syn-')) {
      const resolved = await resolveSyntheticShowtime(req.params.id)
      if (!resolved) throw new AppError('Suất chiếu không tồn tại.', 404, 'SHOWTIME_NOT_FOUND')
      ok(res, { ...resolved, _synthetic: true })
      return
    }
    const { data, error } = await supabaseAdmin
      .from('showtimes')
      .select('*, movie:movies(*), cinema:cinemas(*), room:rooms(*)')
      .eq('id', req.params.id)
      .maybeSingle()
    if (error) throw error
    if (!data) throw new AppError('Suất chiếu không tồn tại.', 404, 'SHOWTIME_NOT_FOUND')
    ok(res, data)
  } catch (e) { next(e) }
})

catalogRouter.get('/showtimes/:id/seats', async (req: Request, res, next) => {
  try {
    const showtimeId = req.params.id
    const { data: st, error: stErr } = await supabaseAdmin
      .from('showtimes').select('room_id').eq('id', showtimeId).maybeSingle()
    if (stErr || !st) throw new AppError('Suất chiếu không tồn tại.', 404, 'SHOWTIME_NOT_FOUND')

    // Ghế trong phòng
    let { data: seats, error: seatErr } = await supabaseAdmin
      .from('seats').select('*').eq('room_id', st.room_id).order('row_label').order('seat_number')
    if (seatErr) throw seatErr
    if (!seats || seats.length === 0) {
      seats = await ensureSeatsForRoom(st.room_id)
    }

    const bookedSet = await bookedSeats(showtimeId)
    const mapped = (seats ?? []).map((s: { id: string; row_label: string; seat_number: number; seat_type: string }) => ({
      id: s.id,
      rowLabel: s.row_label,
      seatNumber: s.seat_number,
      seatType: s.seat_type,
      status: bookedSet.has(s.id) ? 'BOOKED' : 'AVAILABLE',
    }))
    ok(res, mapped)
  } catch (e) { next(e) }
})

/* ---------------- Comments ---------------- */
const commentSchema = z.object({
  name: z.string().trim().min(2, 'Nhập tên của bạn.'),
  email: z.string().email('Email không hợp lệ.'),
  content: z.string().trim().min(4, 'Nội dung quá ngắn.'),
  rating: z.number().int().min(1).max(5),
})
const publicCommentFields = 'id, movie_id, name, content, rating, created_at'

catalogRouter.get('/movies/:id/comments', async (req: Request, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('comments').select(publicCommentFields).eq('movie_id', req.params.id).order('created_at', { ascending: false })
    if (error) throw error
    ok(res, data ?? [])
  } catch (e) { next(e) }
})

catalogRouter.post('/movies/:id/comments', validate(commentSchema), async (req: Request, res, next) => {
  try {
    const payload = (req as Request & { validated: z.infer<typeof commentSchema> }).validated
    const user = (req as Request & { user?: { id?: string } }).user
    const { data, error } = await supabaseAdmin.from('comments').insert({
      movie_id: req.params.id,
      user_id: user?.id ?? null,
      name: payload.name,
      email: payload.email,
      content: payload.content,
      rating: payload.rating,
    }).select(publicCommentFields).single()
    if (error) throw error
    ok(res, data, 201)
  } catch (e) { next(e) }
})
