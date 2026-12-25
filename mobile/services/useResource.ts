import { useCallback, useEffect, useState } from 'react'

export function useResource<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    load().then(
      value => { if (active) setData(value) },
      cause => { if (active) setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu.') },
    ).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [load, attempt])

  const retry = useCallback(() => setAttempt(value => value + 1), [])
  return { data, setData, loading, error, retry }
}
