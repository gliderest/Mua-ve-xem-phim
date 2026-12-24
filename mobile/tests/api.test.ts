/// <reference types="node" />

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { api, ApiError } from '../services/api'

const base = 'https://cinega.test/api'
const profile = { id: 'user-1', email: 'user@example.test', username: 'cinega', full_name: 'Cinega' }

test('API mobile xử lý phiên, lỗi dịch vụ và dữ liệu công khai', async t => {
  const previousUrl = process.env.EXPO_PUBLIC_API_URL
  process.env.EXPO_PUBLIC_API_URL = base
  t.after(() => {
    if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL
    else process.env.EXPO_PUBLIC_API_URL = previousUrl
  })
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
    if (url === base + '/auth/register') {
      return Response.json({ data: { user: null, accessToken: null, message: 'Xác nhận email.' } }, { status: 201 })
    }
    if (url === base + '/auth/login') {
      return Response.json({ data: { user: profile, accessToken: 'token-demo' } })
    }
    if (url === base + '/auth/me') {
      const token = new Headers(init?.headers).get('Authorization')
      if (token === 'Bearer token-demo') return Response.json({ data: { user: profile } })
      const status = token === 'Bearer het-han' ? 401 : 503
      return Response.json({ error: { message: 'Không tải được phiên.' } }, { status })
    }
    if (url === base + '/movies/movie-1/showtimes') {
      return Response.json({ data: [
        { id: 'syn-1' },
        { id: 'slot-1', start_time: '2026-12-21T10:00:00Z', cinema: { name: 'Cinega' }, room: { name: 'A' } },
      ] })
    }
    if (url === base + '/contact') {
      assert.equal(init?.method, 'POST')
      assert.deepEqual(JSON.parse(String(init.body)), { name: 'Cinega', email: profile.email, message: 'Xin chào' })
      return Response.json({ data: { id: 'message-1' } }, { status: 201 })
    }
    throw new Error(`URL ngoài kịch bản: ${url}`)
  })

  const input = { email: profile.email, password: 'demo-only', username: profile.username }
  assert.deepEqual(await api.register(input), { user: null, accessToken: null, message: 'Xác nhận email.' })
  const session = await api.login(input.email, input.password)
  assert.equal(session.accessToken, 'token-demo')
  assert.equal(session.user?.fullName, 'Cinega')
  assert.deepEqual(await api.me('token-demo'), session.user)
  for (const [token, status] of [['het-han', 401], ['dich-vu-loi', 503]] as const) {
    await assert.rejects(api.me(token), error => error instanceof ApiError && error.status === status)
  }
  assert.deepEqual(await api.showtimes('movie-1'), [
    { id: 'slot-1', startTime: '2026-12-21T10:00:00Z', cinema: 'Cinega', room: 'A' },
  ])
  await api.contact({ name: 'Cinega', email: profile.email, content: 'Xin chào' })

  fetchMock.mock.mockImplementationOnce(async () => Response.json('trang ngoài API'))
  await assert.rejects(api.movies(), /Phản hồi máy chủ không hợp lệ/)
  fetchMock.mock.mockImplementationOnce(async () => { throw new TypeError('offline') })
  await assert.rejects(api.movies(), /Không kết nối được máy chủ/)
  fetchMock.mock.mockImplementationOnce(async () => Response.json({ data: { user: profile, accessToken: null } }))
  await assert.rejects(api.login(input.email, input.password), /thiếu token đăng nhập/)
})
