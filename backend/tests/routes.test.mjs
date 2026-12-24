import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'

Object.assign(process.env, {
  SUPABASE_URL: 'https://supabase.invalid',
  SUPABASE_ANON_KEY: 'fixture-anon',
  SUPABASE_SERVICE_ROLE_KEY: 'fixture-service',
  JWT_SECRET: 'fixture-unused',
  TMDB_API_KEY: '',
  VITE_TMDB_API_KEY: '',
})
const nodeFetch = globalThis.fetch
const userId = '10000000-0000-4000-8000-000000000001'
const movieId = '10000000-0000-4000-8000-000000000002'
const fixtureUser = { id: userId, email: 'fixture@example.test', user_metadata: { username: 'fixture' } }
let role = 'USER'
let profile
let readsUnavailable = false
let authUnavailable = false
let writes = 0
const dbBodies = []
const seatId = '10000000-0000-4000-8000-000000000003'
const vipId = '10000000-0000-4000-8000-000000000004'
const slotId = '10000000-0000-4000-8000-000000000005'
const slot = { id: slotId, room_id: 'room', movie_id: movieId, price_standard: 90000, price_vip: 120000 }
let ticket
let syncFailure = false
let staleWrites = 0
globalThis.fetch = async (input, init) => {
  const url = new URL(input.url ?? input)
  if (url.hostname === 'api.themoviedb.org') {
    const upcoming = url.pathname.endsWith('/upcoming')
    if (upcoming && syncFailure) return new Response(null, { status: 503 })
    const movie = { id: upcoming ? 2 : 1, title: 'Demo', release_date: '2099-01-01' }
    return Response.json({ results: [movie], total_pages: upcoming ? 2 : 1 })
  }
  assert.equal(url.origin, 'https://supabase.invalid')
  const headers = new Headers(init?.headers)
  if (url.pathname.startsWith('/auth/v1/')) {
    assert.equal(headers.get('apikey'), 'fixture-anon')
    if (authUnavailable) return Response.json({ message: 'fixture outage' }, { status: 503 })
    if (url.pathname.endsWith('/token')) {
      const { password } = JSON.parse(init.body)
      if (password === 'valid-fixture') return Response.json({ user: fixtureUser, access_token: 'fixture-token', refresh_token: 'fixture-refresh', expires_in: 3600, token_type: 'bearer' })
      return Response.json({ message: 'fixture denied' }, { status: 400 })
    }
    if (url.pathname.endsWith('/signup')) return Response.json({ user: fixtureUser })
    if (url.pathname.endsWith('/user')) {
      if (headers.get('authorization') !== 'Bearer fixture-token') return Response.json({ message: 'expired' }, { status: 401 })
      return Response.json(fixtureUser)
    }
  }
  assert.equal(headers.get('apikey'), 'fixture-service')
  assert.equal(headers.get('authorization'), 'Bearer fixture-service')
  const table = url.pathname.split('/').at(-1)
  if (init?.method === 'HEAD') return new Response(null, { headers: { 'Content-Range': '0-1/2' } })
  if (table === 'website_views') return Response.json([{ count: 3 }])
  if (table === 'seats') {
    if (url.searchParams.has('id')) assert.equal(url.searchParams.get('room_id'), 'eq.room')
    return Response.json([{ id: seatId, seat_type: 'STANDARD' }, { id: vipId, seat_type: 'VIP' }])
  }
  if (table === 'showtimes' && url.searchParams.has('id')) return Response.json([slot])
  if (table === 'booking_seats' && init.method === 'GET') return Response.json([{ seat_id: seatId }])
  if (table === 'bookings' && init.method === 'GET') {
    if (url.searchParams.has('user_id')) {
      assert.equal(url.searchParams.get('user_id'), 'eq.' + userId)
      assert.match(url.searchParams.get('select'), /showtimes\(start_time,movie_id\)/)
    }
    return Response.json(ticket ? [ticket] : [])
  }
  if (table === 'bookings' && init.method === 'PATCH') {
    assert.equal(url.searchParams.get('status'), 'eq.PENDING_PAYMENT')
    ticket.status = 'PAID'
    return Response.json([ticket])
  }
  if (table === 'movies' && init.method === 'PATCH') {
    staleWrites++
    return new Response(null, { status: 204 })
  }
  if (table === 'payments' && init.method === 'PATCH') return new Response(null, { status: 204 })
  if (init?.method === 'POST') {
    writes++
    const input = JSON.parse(init.body)
    dbBodies.push({ table, input })
    if (table === 'bookings') {
      ticket = { ...input, id: 'b' }
      return Response.json(ticket, { status: 201 })
    }
    if (table === 'booking_seats' || table === 'payments') return new Response(null, { status: 201 })
    if (table === 'movies') return new Response(null, { status: 201 })
    if (table === 'profiles') {
      profile = input
      return Response.json([profile], { status: 201 })
    }
    if (table === 'comments') return Response.json({ id: 'demo-comment', movie_id: movieId, name: input.name, content: input.content, rating: input.rating, created_at: '2026-12-25T00:00:00Z' }, { status: 201 })
    if (table === 'contact_messages') return Response.json({ id: 'demo-contact', ...input }, { status: 201 })
  }
  if (table === 'profiles') return Response.json(profile ? [{ ...profile, role }] : [])
  if (table === 'movies' && readsUnavailable) return Response.json({ message: 'fixture failure', code: 'XX000' }, { status: 500 })
  if (['movies', 'bookings', 'comments', 'showtimes', 'contact_messages'].includes(table)) return Response.json([])
  throw new Error('Unexpected mock call: ' + url.pathname)
}
const { app } = await import('../src/app.ts')
const { adminRouter } = await import('../src/routes/admin.ts')
const routes = () => adminRouter.stack.filter(layer => layer.route)
  .map(({ route }) => Object.keys(route.methods)[0] + ' ' + route.path).sort()

test('all admin routes registered once at startup', () => {
  assert.deepEqual(routes(), [
    'get /stats', 'get /movies', 'post /movies', 'put /movies/:id', 'delete /movies/:id',
    'post /movies/sync-tmdb', 'get /showtimes', 'post /showtimes', 'put /showtimes/:id',
    'delete /showtimes/:id', 'get /comments', 'delete /comments/:id', 'get /contact', 'put /contact/:id',
  ].sort())
})

test('HTTP smoke with simulated Supabase', async t => {
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  async function request(path, status, body, token) {
    const res = await nodeFetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    })
    const json = await res.json()
    assert.equal(res.status, status, JSON.stringify(json))
    return json
  }
  await t.test('public health and empty/error catalog', async () => {
    assert.equal((await request('/health', 200)).data.status, 'ok')
    assert.equal((await request('/api/health', 200)).data.status, 'ok')
    assert.deepEqual(await request('/api/movies', 200), { data: [] })
    readsUnavailable = true
    assert.equal((await request('/api/movies', 500)).error.code, 'INTERNAL')
    readsUnavailable = false
    assert.deepEqual(await request('/api/tmdb/videos/123', 200), { data: null })
  })
  await t.test('auth validation, service failure and protected route', async () => {
    assert.equal((await request('/api/bookings', 401)).error.code, 'UNAUTHORIZED')
    assert.equal((await request('/api/auth/login', 400, {})).error.code, 'VALIDATION_ERROR')
    assert.equal((await request('/api/auth/login', 401, { email: fixtureUser.email, password: 'invalid' })).error.code, 'INVALID_CREDENTIALS')
    assert.equal((await request('/api/auth/me', 401, undefined, 'expired-fixture')).error.code, 'UNAUTHORIZED')
    authUnavailable = true
    assert.equal((await request('/api/auth/me', 503, undefined, 'fixture-token')).error.code, 'AUTH_UNAVAILABLE')
    authUnavailable = false
  })
  await t.test('confirmation, profile creation once, resume and ADMIN guard', async () => {
    const form = { username: 'fixture', email: fixtureUser.email, password: 'valid-fixture' }
    const { data } = await request('/api/auth/register', 201, form)
    assert.equal(data.user, null)
    assert.equal(data.accessToken, null)
    assert.equal(writes, 0)
    const login = await request('/api/auth/login', 200, form)
    assert.equal(login.data.user.role, 'USER')
    assert.equal(login.data.accessToken, 'fixture-token')
    assert.equal(writes, 1)
    assert.deepEqual(await request('/api/auth/me', 200, undefined, 'fixture-token'), { data: { user: profile } })
    assert.equal(writes, 1)
    assert.deepEqual(await request('/api/bookings', 200, undefined, 'fixture-token'), { data: [] })
    assert.equal((await request('/api/admin/stats', 403, undefined, 'fixture-token')).error.code, 'FORBIDDEN')
  })
  await t.test('public comments and contact validation and persistence contract', async () => {
    const url = '/api/movies/' + movieId + '/comments'
    assert.deepEqual(await request(url, 200), { data: [] })
    assert.equal((await request(url, 400, {})).error.code, 'VALIDATION_ERROR')
    assert.equal((await request('/api/contact', 400, {})).error.code, 'VALIDATION_ERROR')
    const form = { name: 'Fixture user', email: fixtureUser.email, content: 'Fixture comment', rating: 5 }
    const sent = await request(url, 201, form)
    assert.equal(sent.data.email, undefined)
    assert.equal(dbBodies.at(-1).input.user_id, null)
    const contact = await request('/api/contact', 201, { name: form.name, email: form.email, message: form.content })
    assert.equal(contact.data.status, 'NEW')
    assert.equal(writes, 3)
  })

  await t.test('hold, price, seat conflict, owner and four payment states', async () => {
    const call = (path, code, body) => request('/api/' + path, code, body, 'fixture-token')
    const input = { showtimeId: slotId, seatIds: [seatId, vipId] }
    await call('bookings', 400, { ...input, seatIds: [] })
    const created = await call('bookings', 201, input)
    assert.equal(created.data.total_price, 210000)
    assert.ok(Date.parse(created.data.expires_at) > Date.now() + 890000)
    assert.equal((await call('showtimes/' + slotId + '/seats', 200)).data[0].status, 'BOOKED')
    assert.equal((await call('bookings', 409, input)).error.code, 'SEAT_UNAVAILABLE')
    const pay = code => call('bookings/b/mock-pay', code, {})
    ticket.user_id = 'other'
    await call('bookings/b', 403)
    await pay(403)
    ticket.user_id = userId
    for (const state of ['CANCELLED', 'EXPIRED']) {
      ticket.status = state
      assert.equal((await pay(400)).error.code, 'NOT_PENDING')
    }
    ticket.status = 'PENDING_PAYMENT'
    ticket.expires_at = '2020-01-01T00:00:00Z'
    assert.equal((await pay(400)).error.code, 'BOOKING_EXPIRED')
    assert.equal((await call('showtimes/' + slotId + '/seats', 200)).data[0].status, 'AVAILABLE')
    ticket.expires_at = created.data.expires_at
    assert.equal((await pay(200)).data.status, 'PAID')
    assert.equal((await pay(400)).error.code, 'ALREADY_PAID')
  })

  await t.test('admin reads do not mutate the router', async () => {
    const before = routes()
    for (const path of ['stats', 'showtimes', 'comments', 'contact']) {
      const url = '/api/admin/' + path
      role = 'USER'
      await request(url, 403, undefined, 'fixture-token')
      role = 'ADMIN'
      await request(url, 200, undefined, 'fixture-token')
      await request(url, 200, undefined, 'fixture-token')
    }
    assert.deepEqual(routes(), before)
    await request('/api/webhooks/sepay', 401, {})
    await request('/api/views', 401, {})
    await request('/api/unknown', 404)
  })
})

test('Vietnam midnight and date-only release', async () => {
  const { vietnamDate, movieRow } = await import('../src/lib/movies.ts')
  const { cinemaDate, cinemaTime } = await import('../../web/src/lib/time.ts')
  for (const format of [vietnamDate, cinemaDate]) {
    assert.equal(format(new Date('2026-01-31T16:59:00Z')), '2026-01-31')
    assert.equal(format(new Date('2026-01-31T17:00:00Z')), '2026-02-01')
  }
  assert.equal(cinemaTime('2026-01-31T17:00:00Z'), '00:00')
  assert.equal(movieRow({ release_date: '2026-01-31' }).release_date, '2026-01-31')
})

test('TMDB incomplete pages never end other movies', async () => {
  const { env } = await import('../src/config/env.ts')
  const { syncMovies } = await import('../src/lib/movies.ts')
  env.TMDB_API_KEY = 'fixture'
  await syncMovies('auto')
  assert.equal(dbBodies.at(-1).input[0].status, 'NOW_SHOWING')
  await syncMovies('manual')
  assert.equal(dbBodies.at(-1).input[0].status, 'COMING_SOON')
  syncFailure = true
  const count = writes
  await assert.rejects(syncMovies('auto'), /503/)
  assert.equal(writes, count)
  assert.equal(staleWrites, 0)
})
