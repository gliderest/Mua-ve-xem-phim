const zone = 'Asia/Ho_Chi_Minh'

export function cinemaDate(date = new Date()) {
  return date.toLocaleDateString('sv-SE', { timeZone: zone })
}

export function cinemaTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: zone, hour: '2-digit', minute: '2-digit',
  })
}

export function cinemaDay(iso: string) {
  return new Date(iso).toLocaleDateString('vi-VN', {
    timeZone: zone, day: '2-digit', month: '2-digit',
  })
}

export function scheduleDays() {
  const now = Date.now()
  return Array.from({ length: 7 }, (_, i) => cinemaDate(new Date(now + i * 86400000)))
}

export function scheduleLabel(date: string) {
  return new Date(date + 'T00:00:00+07:00').toLocaleDateString('vi-VN', {
    timeZone: zone, weekday: 'short', day: '2-digit', month: '2-digit',
  })
}
