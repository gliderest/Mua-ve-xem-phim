import { useEffect, useState } from 'react'
import { loadCatalog } from '@/services/api'
import type { Movie } from '@/types'

export function useCatalog() {
  const [movies, setMovies] = useState<Movie[]>([])
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let active = true
    loadCatalog().then(({ movies, fallback }) => {
      if (!active) return
      setMovies(movies)
      if (fallback) setNotice('Đang hiển thị danh mục dự phòng từ TMDB.')
    }).catch(() => {
      if (active) setNotice('Không tải được danh mục phim. Vui lòng thử lại.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return { movies, loading, notice }
}
