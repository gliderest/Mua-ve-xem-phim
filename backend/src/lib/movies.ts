import { env } from '../config/env.js'
import { supabaseAdmin } from '../config/supabase.js'
import { AppError } from '../middleware/error.js'

const TMDB_GENRES: Record<number, string> = {
  28: 'Hành động', 12: 'Phiêu lưu', 16: 'Hoạt hình', 35: 'Hài', 80: 'Tội phạm',
  18: 'Chính kịch', 10751: 'Gia đình', 14: 'Kỳ ảo', 36: 'Lịch sử', 27: 'Kinh dị',
  10402: 'Âm nhạc', 9648: 'Bí ẩn', 10749: 'Lãng mạn', 878: 'Khoa học viễn tưởng',
  53: 'Giật gân', 10752: 'Chiến tranh', 37: 'Miền Tây', 99: 'Tài liệu', 10770: 'TV Movie',
}

interface TmdbMovie {
  id: number
  title: string
  original_title: string
  overview?: string
  release_date?: string
  poster_path?: string | null
  backdrop_path?: string | null
  vote_average?: number
  vote_count?: number
  genre_ids?: number[]
  genres?: { name: string }[]
  runtime?: number
}

export function vietnamDate(date = new Date()) {
  return date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' })
}

export async function tmdb<T>(path: string): Promise<T> {
  if (!env.TMDB_API_KEY) throw new AppError('Thiếu cấu hình TMDB.', 500, 'TMDB_DISABLED')
  const url = new URL('https://api.themoviedb.org/3/movie/' + path)
  url.searchParams.set('language', 'vi-VN')
  url.searchParams.set('api_key', env.TMDB_API_KEY)
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) })
  if (!response.ok) throw new AppError(`TMDB lỗi ${response.status}.`, 502, 'TMDB_ERROR')
  return response.json() as Promise<T>
}

export function movieRow(m: TmdbMovie, nowPlaying = false) {
  const img = 'https://image.tmdb.org/t/p'
  const genre = m.genres?.map(g => g.name) ?? (m.genre_ids ?? []).map(id => TMDB_GENRES[id] ?? `#${id}`)
  const released = m.release_date && m.release_date <= vietnamDate()
  return {
    tmdb_id: m.id,
    title: m.title || m.original_title,
    original_title: m.original_title,
    overview: m.overview?.trim() || null,
    duration_minutes: m.runtime ?? null,
    genre: genre.slice(0, 3),
    release_date: m.release_date || null,
    poster_url: m.poster_path ? img + '/w500' + m.poster_path : null,
    backdrop_url: m.backdrop_path ? img + '/w1280' + m.backdrop_path : null,
    rating: Math.round((m.vote_average ?? 0) * 10) / 10,
    vote_count: m.vote_count ?? 0,
    status: nowPlaying || released ? 'NOW_SHOWING' : 'COMING_SOON',
  }
}

type Page = { results: TmdbMovie[]; total_pages?: number }

export async function syncMovies(mode: 'manual' | 'auto') {
  const [now, upcoming] = await Promise.all([
    tmdb<Page>('now_playing?region=VN&page=1'),
    tmdb<Page>('upcoming?region=VN&page=1'),
  ])
  const movies = new Map<number, ReturnType<typeof movieRow>>()
  for (const m of now.results) movies.set(m.id, movieRow(m, mode === 'auto'))
  for (const m of upcoming.results) {
    if (!movies.has(m.id)) movies.set(m.id, movieRow(m))
  }

  const ids = [...movies.keys()]
  if (!ids.length) return { inserted: 0, updated: 0, total: 0 }
  const existing = await supabaseAdmin.from('movies').select('tmdb_id').in('tmdb_id', ids)
  if (existing.error) throw existing.error
  const updated = existing.data.length
  const result = await supabaseAdmin.from('movies').upsert([...movies.values()], { onConflict: 'tmdb_id' })
  if (result.error) throw result.error

  // Trang đầu không đủ chứng minh các phim ngoài danh sách đã ngừng chiếu.
  if (mode === 'auto' && now.total_pages === 1 && upcoming.total_pages === 1 &&
      now.results.length && upcoming.results.length && ids.every(Number.isSafeInteger)) {
    const stale = await supabaseAdmin.from('movies').update({ status: 'ENDED' })
      .not('tmdb_id', 'is', null).not('tmdb_id', 'in', '(' + ids.join(',') + ')').neq('status', 'ENDED')
    if (stale.error) throw stale.error
  }
  return { inserted: ids.length - updated, updated, total: ids.length }
}
