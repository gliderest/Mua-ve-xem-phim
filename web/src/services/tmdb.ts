import type { Comment, Movie } from '@/types'

/* ============================================================
   TMDB service — phim đang chiếu tại Việt Nam (region=VN)
   Dùng API key v3 (client-side). Nếu thiếu key, trả null để
   caller fallback về mock data.
   ============================================================ */

const API = 'https://api.themoviedb.org/3'
const IMG = (import.meta.env.VITE_TMDB_IMAGE_BASE as string) || 'https://image.tmdb.org/t/p'
const KEY = import.meta.env.VITE_TMDB_API_KEY as string
const TOKEN = import.meta.env.VITE_TMDB_ACCESS_TOKEN as string

const hasKey = (): boolean => !!KEY && KEY.length > 0 && KEY !== 'CHANGE_ME_YOUR_TMDB_API_KEY'

interface TGenre {
  id: number
  name: string
}

interface TMovie {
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
  original_language?: string
}

interface TResponse {
  results: TMovie[]
}

/** Bộ đệm danh sách thể loại (id → tên tiếng Việt) & response cache */
let genreCache: Map<number, string> | null = null
let genrePromise: Promise<Map<number, string>> | null = null

const CACHE_TTL = 10 * 60 * 1000 // 10 phút
const memCache = new Map<string, { exp: number; data: unknown }>()
const inflight = new Map<string, Promise<unknown>>()

function readCache<T>(key: string): T | null {
  const mem = memCache.get(key)
  if (mem && mem.exp > Date.now()) return mem.data as T
  try {
    const raw = sessionStorage.getItem(`cinega_tmdb_${key}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { exp: number; data: T }
    if (parsed.exp > Date.now()) {
      memCache.set(key, parsed)
      return parsed.data
    }
    sessionStorage.removeItem(`cinega_tmdb_${key}`)
  } catch { /* ignore storage errors */ }
  return null
}

function writeCache<T>(key: string, data: T): void {
  const entry = { exp: Date.now() + CACHE_TTL, data }
  memCache.set(key, entry)
  try {
    sessionStorage.setItem(`cinega_tmdb_${key}`, JSON.stringify(entry))
  } catch { /* ignore quota errors */ }
}

async function cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const hit = readCache<T>(key)
  if (hit !== null) return hit
  const running = inflight.get(key) as Promise<T> | undefined
  if (running) return running
  const p = loader()
    .then((data) => {
      writeCache(key, data)
      inflight.delete(key)
      return data
    })
    .catch((err) => {
      inflight.delete(key)
      throw err
    })
  inflight.set(key, p)
  return p
}

async function fetchJson<T>(path: string): Promise<T> {
  const url = `${API}${path}${path.includes('?') ? '&' : '?'}api_key=${KEY}`
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`TMDB ${res.status}`)
    return (await res.json()) as T
  } finally {
    window.clearTimeout(timer)
  }
}

async function genres(): Promise<Map<number, string>> {
  if (genreCache) return genreCache
  if (genrePromise) return genrePromise
  genrePromise = (async () => {
    try {
      const data = await fetchJson<{ genres: TGenre[] }>('/genre/movie/list?language=vi-VN')
      genreCache = new Map(data.genres.map((g) => [g.id, g.name]))
    } catch {
      genreCache = new Map()
    } finally {
      genrePromise = null
    }
    return genreCache
  })()
  return genrePromise
}

/** Chuyển kết quả TMDB thành Movie của CINEGA */
async function mapMovie(t: TMovie): Promise<Movie> {
  const g = await genres()
  const genre = (t.genre_ids ?? []).slice(0, 3).map((id) => g.get(id) ?? `#${id}`)
  const isNow = !!t.release_date && t.release_date <= new Date().toISOString().slice(0, 10)
  const title = t.title || t.original_title
  // deterministic hue từ id để tạo poster SVG fallback
  const hue = (t.id * 47) % 360

  return {
    id: `tmdb-${t.id}`,
    tmdbId: t.id,
    title: title || t.original_title,
    originalTitle: t.original_title,
    description: t.overview.trim() || 'Chưa có mô tả từ TMDB.',
    durationMinutes: t.runtime ?? 120,
    genre,
    director: '',
    cast: [],
    releaseDate: t.release_date || new Date().toISOString().slice(0, 10),
    language: '',
    rated: '',
    status: isNow ? 'NOW_SHOWING' : 'COMING_SOON',
    hue,
    artIndex: hue % 8,
    rating: t.vote_average ? Math.round(t.vote_average * 10) / 10 : 0,
    reviewCount: t.vote_count ?? 0,
    slug: `${t.id}`,
    posterUrl: t.poster_path ? `${IMG}/w500${t.poster_path}` : undefined,
    backdropUrl: t.backdrop_path ? `${IMG}/w1280${t.backdrop_path}` : undefined,
  }
}

interface TReview {
  id: string
  author: string
  content: string
  created_at: string
  author_details?: {
    username?: string
    rating?: number
  }
}

interface TReviewsResponse {
  results: TReview[]
}

interface TVideo {
  key: string
  site: string
  type: string
  official?: boolean
}

interface TVideosResponse {
  results?: TVideo[]
}

/** Chọn video YouTube tốt nhất: Trailer official > Trailer > Teaser > video bất kỳ */
function pickYoutube(videos: TVideo[]): TVideo | null {
  const yt = videos.filter((v) => v.site === 'YouTube')
  return (
    yt.find((v) => v.type === 'Trailer' && v.official) ??
    yt.find((v) => v.type === 'Trailer') ??
    yt.find((v) => v.type === 'Teaser') ??
    yt[0] ??
    null
  )
}

/**
 * Lấy YouTube trailer/key từ TMDB.
 * - Nếu có VITE_TMDB_API_KEY (client) → gọi thẳng TMDB, ưu tiên en-US rồi vi-VN.
 * - Nếu không có key client → gọi proxy backend /api/tmdb/videos/:id
 *   (backend dùng TMDB_API_KEY phía server, tránh nhúng key vào bundle).
 */
async function videos(tmdbId: number): Promise<{ youtubeKey: string; type: string } | null> {
  if (!hasKey()) {
    try {
      const res = await fetch(`/api/tmdb/videos/${tmdbId}`)
      if (!res.ok) return null
      const j = (await res.json()) as { data?: { youtubeKey?: string; type?: string } }
      const d = j?.data
      return d?.youtubeKey ? { youtubeKey: d.youtubeKey, type: d.type ?? 'Trailer' } : null
    } catch {
      return null
    }
  }

  try {
    // Ưu tiên vi-VN (trailer bản địa thường cho phép nhúng), nếu rỗng mới lấy en-US
    const [vn, en] = await Promise.all([
      fetchJson<TVideosResponse>(`/movie/${tmdbId}/videos?language=vi-VN`),
      fetchJson<TVideosResponse>(`/movie/${tmdbId}/videos?language=en-US`),
    ])
    const vnResults = vn.results ?? []
    const vnIds = new Set(vnResults.map((v) => v.key))
    const merged = [...vnResults, ...(en.results ?? []).filter((v) => !vnIds.has(v.key))]
    const yt = pickYoutube(merged)
    if (!yt) return null
    return { youtubeKey: yt.key, type: yt.type }
  } catch {
    return null
  }
}

export const tmdbService = {
  enabled: hasKey(),

  /** Lấy trailer YouTube từ TMDB */
  async videos(tmdbId: number): Promise<{ youtubeKey: string; type: string } | null> {
    return videos(tmdbId)
  },

  /** Phim đang chiếu tại Việt Nam — /movie/now_playing với region=VN */
  async nowPlayingVN(limit = 12): Promise<Movie[]> {
    return cached(`now_playing_${limit}`, async () => {
      const [data] = await Promise.all([
        fetchJson<TResponse>('/movie/now_playing?language=vi-VN&region=VN&page=1'),
        genres(),
      ])
      const list = (data.results ?? []).slice(0, limit)
      return Promise.all(list.map((t) => mapMovie(t)))
    })
  },

  /** Phim sắp chiếu tại Việt Nam */
  async upcomingVN(limit = 8): Promise<Movie[]> {
    return cached(`upcoming_${limit}`, async () => {
      const [data] = await Promise.all([
        fetchJson<TResponse>('/movie/upcoming?language=vi-VN&region=VN&page=1'),
        genres(),
      ])
      const list = (data.results ?? []).slice(0, limit)
      return Promise.all(list.map((t) => mapMovie(t)))
    })
  },

  /** Chi tiết phim theo id TMDB */
  async movieById(tmdbId: number): Promise<Movie> {
    return cached(`movie_${tmdbId}`, async () => {
      const [data] = await Promise.all([
        fetchJson<TMovie>(`/movie/${tmdbId}?language=vi-VN`),
        genres(),
      ])
      return mapMovie(data)
    })
  },

  /** Đánh giá/comment của cộng đồng TMDB cho phim */
  async reviews(tmdbId: number, limit = 6): Promise<Comment[]> {
    const data = await fetchJson<TReviewsResponse>(`/movie/${tmdbId}/reviews`)
    const list = data.results ?? []
    return list.slice(0, limit).map((r) => ({
      id: r.id,
      movieId: `tmdb-${tmdbId}`,
      name: r.author_details?.username || r.author || 'Khán giả TMDB',
      email: '',
      content: r.content.trim(),
      rating: r.author_details?.rating ? Math.round(r.author_details.rating) : 0,
      createdAt: r.created_at,
    }))
  },

  /** Ảnh poster TMDB */
  posterUrl(path: string | null, size: 'w342' | 'w500' = 'w500'): string | undefined {
    if (!path) return undefined
    return `${IMG}/${size}${path}`
  },
}