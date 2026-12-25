// 5 giờ demo, mỗi nhóm cách nhau 3 giờ; seed theo phim, rạp và ngày.
export function demoHours(movie: string, cinema: string, date: string, existing: string[] = []) {
  const seen = new Set(existing)
  const hours = [9, 12, 15, 18, 21].map((hour, i) => {
    let hash = 2166136261
    for (const ch of [movie, cinema, date, i].join('|')) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619)
    const minutes = hour * 60 + ((hash >>> 16) % 5) * 15
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  })
  return hours.filter(t => !seen.has(t)).slice(0, Math.max(0, hours.length - seen.size))
}
