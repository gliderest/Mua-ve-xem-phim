import { Link } from 'react-router-dom'
import { cinemaTime } from '@/lib/time'
import { formatVND } from '@/lib/contract'
import type { Showtime } from '@/types'

export function ShowtimeChip({ slot, price, title }: { slot: Showtime; price?: boolean; title?: string }) {
  const time = cinemaTime(slot.startTime)
  const content = <>{time}{slot.synthetic && <small>Demo</small>}{price && <small>{formatVND(slot.priceStandard)}</small>}</>
  return Date.parse(slot.startTime) <= Date.now()
    ? <span className="showtime-chip" aria-disabled="true" title="Suất chiếu đã bắt đầu" style={{ opacity: 0.45 }}>{content}</span>
    : <Link className="showtime-chip" to={`/booking/${slot.id}`} aria-label={title ? `${title} lúc ${time}` : undefined}>{content}</Link>
}
