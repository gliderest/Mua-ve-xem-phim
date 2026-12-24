import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { bookingService } from '@/services/api'

export function useBooking() {
  const { bookingId } = useParams()
  const [result, setResult] = useState<{
    id: string
    booking?: Awaited<ReturnType<typeof bookingService.byId>>
    error?: string
  }>()

  useEffect(() => {
    setResult(undefined)
    if (!bookingId) return
    let active = true
    bookingService.byId(bookingId)
      .then(booking => { if (active) setResult({ id: bookingId, booking }) })
      .catch(e => { if (active) setResult({ id: bookingId, error: e.message }) })
    return () => { active = false }
  }, [bookingId])

  const current = result?.id === bookingId ? result : undefined
  return { booking: current?.booking, loading: !!bookingId && !current, error: current?.error ?? '' }
}
