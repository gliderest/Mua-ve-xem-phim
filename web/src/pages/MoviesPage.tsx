import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { cinemaService, fillShowtimeSlots, showtimeService } from '@/services/api'
import { useCatalog } from '@/hooks/useCatalog'
import { cinemaTime, scheduleDays, scheduleLabel } from '@/lib/time'
import { IconSearch } from '@/components/svg/Icons'
import type { Cinema, Movie, Showtime } from '@/types'

const FILTERS: Array<{ key: 'ALL' | 'NOW_SHOWING' | 'COMING_SOON'; label: string }> = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'NOW_SHOWING', label: 'Đang chiếu' },
  { key: 'COMING_SOON', label: 'Sắp chiếu' },
]

export function MoviesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const cinemaParam = searchParams.get('cinema') ?? ''
  const [cinemas, setCinemas] = useState<Cinema[]>([])
  const selectedCinema = cinemas.find(c => c.id === cinemaParam)?.id ?? cinemas[0]?.id
  const { movies, loading: catalogLoading, notice } = useCatalog()
  const [scheduleError, setScheduleError] = useState('')
  const [selectedDate, setSelectedDate] = useState(() => scheduleDays()[0])
  const [cinemaShowtimes, setCinemaShowtimes] = useState<Showtime[]>([])
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('ALL')
  const [query, setQuery] = useState('')
  useEffect(() => {
    let active = true
    cinemaService.list().then(list => { if (active) setCinemas(list) })
    return () => { active = false }
  }, [])

  const handleSelectCinema = (id: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('cinema', id)
      return next
    }, { replace: true })
  }

  useEffect(() => {
    if (!selectedCinema) return
    let active = true
    setLoading(true)
    setScheduleError('')
    showtimeService.byCinema(selectedCinema, selectedDate).then(slots => {
      if (active) setCinemaShowtimes(slots)
    }).catch(() => {
      if (!active) return
      setCinemaShowtimes([])
      setScheduleError('Không tải được lịch đã lưu. Đang dùng giờ mẫu.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [selectedCinema, selectedDate])

  const showtimesByMovie = useMemo(() => {
    const map = new Map<string, Showtime[]>()
    for (const s of cinemaShowtimes) {
      const arr = map.get(s.movieId) ?? []
      arr.push(s)
      map.set(s.movieId, arr)
    }
    return map
  }, [cinemaShowtimes])

  const q = query.trim().toLowerCase()
  const filtered = movies
    .filter(m => filter === 'ALL' || m.status === filter)
    .filter(m => !q || [m.title, ...m.genre].some(text => text.toLowerCase().includes(q)))
    .sort((a, b) => {
      // Đang chiếu luôn trên, trong cùng nhóm theo rating giảm dần.
      if (a.status !== b.status) return a.status === 'NOW_SHOWING' ? -1 : 1
      return b.rating - a.rating
    })

  const dates = scheduleDays().map((value, i) => ({
    value,
    label: scheduleLabel(value),
    isToday: i === 0,
  }))

  const currentCinema = cinemas.find((c) => c.id === selectedCinema)

  return (
    <>
      <section className="section section--page page-hero--dark">
        <div className="container">
          <span className="eyebrow">Thư viện phim</span>
          <h1 className="section-title" style={{ marginTop: 'var(--space-3)' }}>
            Khám phá <em>danh mục phim</em>
          </h1>
          <div style={{ marginTop: 'var(--space-5)' }}>
            <span className="hero-label">Chọn rạp</span>
            <div className="cinema-card-list">
              {cinemas.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  className={`cinema-card-select${selectedCinema === c.id ? ' is-selected' : ''}`}
                  onClick={() => handleSelectCinema(c.id)}
                >
                  <div className="cinema-card-select__name">{c.name}</div>
                  <div className="cinema-card-select__addr">{c.district || c.address}</div>
                </button>
              ))}
            </div>
          </div>

          {selectedCinema && (
            <div style={{ marginTop: 'var(--space-4)' }}>
              <span className="hero-label">Ngày xem</span>
              <div className="date-strip">
                {dates.map((d) => (
                  <button
                    key={d.value}
                    className={`date-pill${selectedDate === d.value ? ' is-selected' : ''}`}
                    onClick={() => setSelectedDate(d.value)}
                  >
                    {d.isToday ? 'Hôm nay' : d.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedCinema && (
            <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-5)', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <div className="showtime-chip-list">
                {FILTERS.map((f) => (
                  <button key={f.key} className={`showtime-chip${filter === f.key ? ' is-selected' : ''}`} onClick={() => setFilter(f.key)}>{f.label}</button>
                ))}
              </div>
              <div className="field" style={{ marginBottom: 0, minWidth: 240, flex: 1, maxWidth: 340 }}>
                <label htmlFor="search">Tìm phim</label>
                <div style={{ position: 'relative' }}>
                  <input id="search" type="search" placeholder="Tên phim hoặc thể loại..." value={query} onChange={(e) => setQuery(e.target.value)} style={{ paddingLeft: '2.6rem' }} />
                  <IconSearch size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)' }} />
                </div>
              </div>
            </div>
          )}
          <div className="page-hero__fx" aria-hidden="true">
            <span className="page-hero__float page-hero__float--1" />
            <span className="page-hero__float page-hero__float--2" />
            <span className="page-hero__float page-hero__float--3" />
            <div className="page-hero__ticker">
              <div className="page-hero__ticker-track">
                <span>★ CINEGA</span><span>✦ ĐANG CHIẾU</span><span>★ NOW SHOWING</span><span>✦ SẮP CHIẾU</span><span>★ COMING SOON</span>
                <span>★ CINEGA</span><span>✦ ĐANG CHIẾU</span><span>★ NOW SHOWING</span><span>✦ SẮP CHIẾU</span><span>★ COMING SOON</span>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          {notice && <div className="alert alert--info">{notice}</div>}
          {scheduleError && <div className="alert alert--info">{scheduleError}</div>}
          {!selectedCinema ? (
            <div className="state-empty"><p>Vui lòng chọn rạp để xem danh sách phim và lịch chiếu.</p></div>
          ) : loading || catalogLoading ? (
            <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
              {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton" style={{ height: 96 }} />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="state-empty">
              <IconSearch size={44} />
              <p>{currentCinema ? `Không có phim nào tại ${currentCinema.name} ngày này.` : 'Không tìm thấy phim phù hợp.'}</p>
            </div>
          ) : (
            <div className="movie-list">
              {filtered.map((m) => (
                <MovieRowWithShowtimes
                  key={m.id}
                  movie={m}
                  showtimes={fillShowtimeSlots(showtimesByMovie.get(m.id) ?? [], m.id, selectedCinema, selectedDate)}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  )
}

function MovieRowWithShowtimes({ movie, showtimes }: { movie: Movie; showtimes: Showtime[] }) {
  const times = showtimes
    .map((s) => ({ time: cinemaTime(s.startTime), id: s.id, demo: s.synthetic }))

  return (
    <article className="movie-row">
      <Link to={`/movies/${movie.id}`} className="movie-row__poster" aria-label={`Xem phim ${movie.title}`}>
        {movie.posterUrl ? <img src={movie.posterUrl} alt={`Poster phim ${movie.title}`} loading="eager" /> : <div className="movie-row__poster-art" />}
        {movie.status === 'NOW_SHOWING' && <span className="movie-row__badge">Đang chiếu</span>}
      </Link>
      <div className="movie-row__info">
        <h3 className="movie-row__title">
          <Link to={`/movies/${movie.id}`}>{movie.title}</Link>
        </h3>
        <div className="movie-row__meta">
          {movie.genre.slice(0, 2).join(' · ')} · {movie.durationMinutes || 120} phút
        </div>
        {times.length > 0 ? (
          <div className="movie-row__showtimes">
            {times.map((t) => (
              <Link key={t.id} to={`/booking/${t.id}`} className="showtime-chip" aria-label={`${movie.title} lúc ${t.time}{t.demo && <small>Demo</small>}`}>
                {t.time}{t.demo && <small>Demo</small>}
              </Link>
            ))}
          </div>
        ) : movie.status === 'COMING_SOON' ? (
          <span className="badge badge--gold">Sắp chiếu</span>
        ) : (
          <span className="badge">Chưa có suất ngày này</span>
        )}
      </div>
    </article>
  )
}
