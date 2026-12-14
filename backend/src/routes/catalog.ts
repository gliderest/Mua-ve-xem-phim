import { Router } from 'express'
import { z } from 'zod'
import { supabaseAdmin } from '../config/supabase.js'
import { requireAuth } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { AppError } from '../middleware/error.js'
import { ok } from '../lib/api.js'
import { env } from '../config/env.js'
import type { Request } from 'express'

export const catalogRouter = Router()

/* ---------------- Sync TMDB on-empty (để lần đầu có phim ngay) ---------------- */
const TMDB_GENRES: Record<number, string> = {
  28: 'Hành động', 12: 'Phiêu lưu', 16: 'Hoạt hình', 35: 'Hài', 80: 'Tội phạm',
  18: 'Chính kịch', 10751: 'Gia đình', 14: 'Kỳ ảo', 36: 'Lịch sử', 27: 'Kinh dị',
  10402: 'Âm nhạc', 9648: 'Bí ẩn', 10749: 'Lãng mạn', 878: 'Khoa học viễn tưởng',
  53: 'Giật gân', 10752: 'Chiến tranh', 37: 'Miền Tây', 99: 'Tài liệu', 10770: 'TV Movie',
}

let lastTmdbSyncAt = 0
let tmdbSyncInflight: Promise<void> | null = null
const TMDB_SYNC_TTL_MS = 30 * 60 * 1000 // 30 phút

async function syncTmdbLatest(force = false): Promise<void> {
  if (!env.TMDB_API_KEY) return
  const now = Date.now()
  if (!force && now - lastTmdbSyncAt < TMDB_SYNC_TTL_MS) return
  if (tmdbSyncInflight) return tmdbSyncInflight

  tmdbSyncInflight = (async () => {
    try {
      const today = new Date().toISOString().slice(0, 10)
      const activeTmdbIds = new Set<number>()
      const endpoints: Array<{ path: string; defaultStatus: 'NOW_SHOWING' | 'COMING_SOON' }> = [
        { path: '/movie/now_playing?language=vi-VN&region=VN&page=1', defaultStatus: 'NOW_SHOWING' },
        { path: '/movie/upcoming?language=vi-VN&region=VN&page=1', defaultStatus: 'COMING_SOON' },
      ]

      for (const { path, defaultStatus } of endpoints) {
        try {
          const r = await fetch(`https://api.themoviedb.org/3${path}&api_key=${env.TMDB_API_KEY}`)
          if (!r.ok) continue
          const j = (await r.json()) as {
            results?: Array<{
              id: number
              title: string
              original_title: string
              overview: string
              release_date: string
              poster_path: string | null
              backdrop_path: string | null
              vote_average: number
              vote_count: number
              genre_ids?: number[]
              runtime?: number
            }>
          }
          for (const m of j.results ?? []) {
            activeTmdbIds.add(m.id)
            const status =
              defaultStatus === 'NOW_SHOWING'
                ? 'NOW_SHOWING'
                : m.release_date && m.release_date <= today
                  ? 'NOW_SHOWING'
                  : 'COMING_SOON'
            await supabaseAdmin.from('movies').upsert(
              {
                tmdb_id: m.id,
                title: m.title || m.original_title,
                original_title: m.original_title,
                overview: m.overview?.trim() || null,
                duration_minutes: m.runtime ?? null,
                genre: (m.genre_ids ?? []).slice(0, 3).map((g) => TMDB_GENRES[g] ?? `#${g}`),
                release_date: m.release_date || null,
                poster_url: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
                backdrop_url: m.backdrop_path ? `https://image.tmdb.org/t/p/w1280${m.backdrop_path}` : null,
                rating: m.vote_average ? Math.round(m.vote_average * 10) / 10 : 0,
                vote_count: m.vote_count ?? 0,
                status,
              },
              { onConflict: 'tmdb_id' },
            )
          }
        } catch {
          /* giữ nguyên nếu lỗi mạng */
        }
      }

      // Đánh dấu các phim TMDB cũ không còn trong danh sách mới là ENDED
      if (activeTmdbIds.size > 0) {
        const { data: existingMovies } = await supabaseAdmin
          .from('movies')
          .select('id, tmdb_id, status')
          .not('tmdb_id', 'is', null)
          .neq('status', 'ENDED')
        const staleIds = (existingMovies ?? [])
          .filter((m: { tmdb_id: number | null }) => m.tmdb_id !== null && !activeTmdbIds.has(m.tmdb_id))
          .map((m: { id: string }) => m.id)
        if (staleIds.length > 0) {
          await supabaseAdmin.from('movies').update({ status: 'ENDED' }).in('id', staleIds)
        }
      }

      lastTmdbSyncAt = Date.now()
    } finally {
      tmdbSyncInflight = null
    }
  })()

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
    if (error) {
      // Log lỗi Supabase chi tiết để debug
      console.error('[catalog] Supabase error fetching movies:', error)
      // Trả về mảng rỗng thay vì 500 để frontend không bị crash
      ok(res, [])
      return
    }
    ok(res, data ?? [])
  } catch (e) {
    console.error('[catalog] Unexpected error fetching movies:', e)
    // Trả về mảng rỗng thay vì 500
    ok(res, [])
  }
})

catalogRouter.get('/movies/:id', async (req: Request, res, next) => {
  try {
    const { data, error } = await supabaseAdmin.from('movies').select('*').eq('id', req.params.id).maybeSingle()
    if (error) throw error
    if (!data) throw new AppError('Không tìm thấy phim.', 404, 'MOVIE_NOT_FOUND')
    ok(res, data)
  } catch (e) { next(e) }
})

const DEFAULT_SHOWTIME_SLOTS = ['09:30', '12:30', '15:30', '18:30', '21:15']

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

    const real = !resolvedMovieId.startsWith('tmdb-')
      ? (await supabaseAdmin
          .from('showtimes')
          .select('*, cinema:cinemas(name, district), room:rooms(name)')
          .eq('movie_id', resolvedMovieId)
          .gte('start_time', new Date().toISOString())
          .order('start_time', { ascending: true })).data ?? []
      : []

    if (status === 'ENDED') {
      ok(res, real)
      return
    }

    const [{ data: cinemas, error: cErr }, { data: rooms }] = await Promise.all([
      supabaseAdmin.from('cinemas').select('id, name, district').order('name'),
      supabaseAdmin.from('rooms').select('id, cinema_id').order('created_at'),
    ])
    if (cErr) throw cErr

    const existingSlotKeys = new Set<string>()
    for (const s of real as Array<{ cinema_id: string; date: string; start_time: string }>) {
      const hhmm = (s.start_time ?? '').slice(11, 16)
      existingSlotKeys.add(`${s.cinema_id}|${s.date}|${hhmm}`)
    }

    const synthetic: any[] = []
    for (let d = 0; d < 7; d++) {
      const date = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10)
      for (const c of cinemas ?? []) {
        const room = (rooms ?? []).find((r: { cinema_id: string }) => r.cinema_id === c.id)
        for (const t of DEFAULT_SHOWTIME_SLOTS) {
          if (existingSlotKeys.has(`${c.id}|${date}|${t}`)) continue
          synthetic.push({
            id: `syn-${c.id}-${resolvedMovieId}-${date}-${t}`,
            movie_id: resolvedMovieId,
            cinema_id: c.id,
            room_id: room?.id ?? null,
            date,
            start_time: `${date}T${t}:00`,
            end_time: `${date}T${t}:00`,
            price_standard: 90000,
            price_vip: 120000,
            cinema: { name: c.name, district: c.district ?? '' },
            room: { name: room ? `Phòng ${(room as { id: string }).id.slice(0, 4)}` : null },
          })
        }
      }
    }

    const all = [...real, ...synthetic].sort((a: any, b: any) =>
      (a.start_time ?? '').localeCompare(b.start_time ?? ''),
    )
    ok(res, all)
  } catch (e) { next(e) }
})

/* ---------------- Cinemas ---------------- */
catalogRouter.get('/cinemas', async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin.from('cinemas').select('*, rooms(count)').order('name')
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
    const date = (req.query.date as string) || new Date().toISOString().slice(0, 10)

    const [{ data: existing, error: stErr }, { data: activeMovies, error: mvErr }, { data: rooms }] = await Promise.all([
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

    const fallbackRoomId = rooms?.[0]?.id ?? null
    const existingKeys = new Set(
      (existing ?? []).map((s: any) => `${s.movie_id}|${(s.start_time ?? '').slice(11, 16)}`),
    )

    const synthetic: any[] = []
    for (const mv of activeMovies ?? []) {
      for (const t of DEFAULT_SHOWTIME_SLOTS) {
        if (existingKeys.has(`${mv.id}|${t}`)) continue
        synthetic.push({
          id: `syn-${cinemaId}-${mv.id}-${date}-${t}`,
          movie_id: mv.id,
          cinema_id: cinemaId,
          room_id: fallbackRoomId,
          date,
          start_time: `${date}T${t}:00`,
          end_time: `${date}T${t}:00`,
          price_standard: 90000,
          price_vip: 120000,
          movie: mv,
          _synthetic: true,
        })
      }
    }

    const all = [...(existing ?? []), ...synthetic].sort((a: any, b: any) =>
      (a.start_time ?? '').localeCompare(b.start_time ?? ''),
    )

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
  const { data: existing } = await supabaseAdmin
    .from('movies')
    .select('id, duration_minutes')
    .eq('tmdb_id', tmdbId)
    .maybeSingle()
  if (existing) return existing as { id: string; duration_minutes?: number | null }

  let payload: Record<string, unknown> = {
    tmdb_id: tmdbId,
    title: `Phim TMDB #${tmdbId}`,
    status: 'NOW_SHOWING',
  }

  if (env.TMDB_API_KEY) {
    try {
      const r = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}?language=vi-VN&api_key=${env.TMDB_API_KEY}`)
      if (r.ok) {
        const m = (await r.json()) as {
          title?: string; original_title?: string; overview?: string; release_date?: string;
          poster_path?: string | null; backdrop_path?: string | null; vote_average?: number;
          vote_count?: number; genres?: Array<{ id: number; name: string }>; runtime?: number;
        }
        payload = {
          tmdb_id: tmdbId,
          title: m.title || m.original_title || `Phim TMDB #${tmdbId}`,
          original_title: m.original_title ?? null,
          overview: m.overview?.trim() || null,
          duration_minutes: m.runtime ?? 120,
          genre: (m.genres ?? []).slice(0, 3).map((g) => g.name),
          release_date: m.release_date || null,
          poster_url: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
          backdrop_url: m.backdrop_path ? `https://image.tmdb.org/t/p/w1280${m.backdrop_path}` : null,
          rating: m.vote_average ? Math.round(m.vote_average * 10) / 10 : 0,
          vote_count: m.vote_count ?? 0,
          status: m.release_date && m.release_date <= new Date().toISOString().slice(0, 10) ? 'NOW_SHOWING' : 'COMING_SOON',
        }
      }
    } catch { /* fallback to minimal payload */ }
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
  const { data: inserted } = await supabaseAdmin.from('seats').insert(seatsPayload).select('*')
  return inserted ?? []
}

async function ensureRoomForCinema(cinemaId: string): Promise<string | null> {
  const { data: room } = await supabaseAdmin
    .from('rooms')
    .select('id')
    .eq('cinema_id', cinemaId)
    .order('created_at')
    .limit(1)
    .maybeSingle()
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
  const startIso = `${date}T${hhmm}:00`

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
  const { data: existing } = await supabaseAdmin
    .from('showtimes')
    .select('*, movie:movies(*), cinema:cinemas(*), room:rooms(*)')
    .eq('cinema_id', cinemaId)
    .eq('movie_id', movie.id)
    .eq('date', date)
    .gte('start_time', startIso)
    .lte('start_time', `${date}T${hhmm}:59`)
    .limit(1)
    .maybeSingle()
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
      ok(res, resolved)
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

    // Ghế đã được đặt: booking PAID, hoặc PENDING mà chưa hết hạn giữ ghế
    const { data: bookingRows, error: bkErr } = await supabaseAdmin
      .from('bookings')
      .select('id, status, expires_at')
      .eq('showtime_id', showtimeId)
    if (bkErr) throw bkErr
    const activeBookingIds = (bookingRows ?? [])
      .filter((b: { status: string; expires_at: string }) =>
        b.status === 'PAID' || (b.status === 'PENDING_PAYMENT' && new Date(b.expires_at) > new Date()),
      )
      .map((b: { id: string }) => b.id)

    let bookedSet = new Set<string>()
    if (activeBookingIds.length > 0) {
      const { data: rows, error: bErr } = await supabaseAdmin
        .from('booking_seats')
        .select('seat_id')
        .in('booking_id', activeBookingIds)
      if (bErr) throw bErr
      bookedSet = new Set((rows ?? []).map((r: { seat_id: string }) => r.seat_id))
    }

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
  name: z.string().min(2, 'Nhập tên của bạn.'),
  email: z.string().email('Email không hợp lệ.'),
  content: z.string().min(4, 'Nội dung quá ngắn.'),
  rating: z.number().min(1).max(5),
})

catalogRouter.get('/movies/:id/comments', async (req: Request, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('comments').select('*').eq('movie_id', req.params.id).order('created_at', { ascending: false })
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
    }).select().single()
    if (error) throw error
    ok(res, data, 201)
  } catch (e) { next(e) }
})