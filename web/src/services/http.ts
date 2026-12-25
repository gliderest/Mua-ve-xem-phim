const RAWVITE = ((import.meta.env.VITE_API_URL as string) ?? '').trim()
// Production: luôn dùng /api relative cùng origin (bỏ localhost nếu env set nhầm)
const API = import.meta.env.PROD && (!RAWVITE || RAWVITE.includes('localhost'))
  ? '/api'
  : (RAWVITE || '/api')

export function setToken(token: string | null) {
  if (token) localStorage.setItem('cinega_token', token)
  else localStorage.removeItem('cinega_token')
}

export async function http<T>(path: string, method = 'GET', input?: object): Promise<T> {
  const token = localStorage.getItem('cinega_token')
  const headers: Record<string, string> = {}
  if (input) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = 'Bearer ' + token
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), 8000)
  try {
    const response = await fetch(API + path, { method, headers, body: JSON.stringify(input), signal: ctrl.signal })
    if (response.status === 204) return undefined as T
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      if (response.status === 401 && token && token === localStorage.getItem('cinega_token') &&
          !['/auth/login', '/auth/register'].includes(path)) {
        window.dispatchEvent(new Event('cinega-expired'))
      }
      throw Object.assign(new Error(body?.error?.message ?? 'Yêu cầu thất bại. Vui lòng thử lại.'), {
        status: response.status, code: body?.error?.code,
      })
    }
    if (!body || body.data === undefined || (body.data === null && !path.startsWith('/tmdb/videos/'))) throw new Error('Phản hồi máy chủ không hợp lệ.')
    return body.data
  } finally {
    window.clearTimeout(timer)
  }
}
