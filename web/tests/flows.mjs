import http from 'node:http'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'

// Node 22 và Google Chrome. Chỉ chạy trên bundle build không chứa .env.
// Truyền 'before' khi đo lại bundle của commit 55cc4b7.
const mode = process.argv[2] ?? 'after'
const base = resolve('web/dist')
assert.ok(fs.existsSync(base + '/index.html'), 'Cần chạy npm run build:web trước')

const user = { id: 'u', username: 'review', full_name: 'Review', role: 'ADMIN' }
const movies = Array.from({ length: 12 }, (_, i) => ({
  id: 'm' + i,
  title: 'Movie ' + i,
  status: 'NOW_SHOWING',
  duration_minutes: 120,
  genre: ['Phim'],
  overview: 'Mô tả',
  rating: 8,
  tmdb_id: i + 1,
  release_date: '2026-01-01'
}))
const room = { id: 'r', name: 'Phòng X', rows: 1, cols: 3, cinema_id: 'c' }
const cinema = { id: 'c', name: 'Cinega X', room_list: [room], room_count: 1 }
const cinemas = [cinema, { ...cinema, id: 'd', name: 'Cinega Y' }]
const slot = {
  id: 'st',
  movie_id: 'm0',
  cinema_id: 'c',
  room_id: 'r',
  date: '2026-12-25',
  start_time: '2026-12-25T12:00:00Z',
  end_time: '2026-12-25T14:00:00Z',
  price_standard: 90000,
  price_vip: 120000,
  room,
  cinema,
  movie: movies[0]
}
const seats = ['STANDARD', 'VIP', 'STANDARD'].map((seatType, i) => ({
  id: 's' + i,
  rowLabel: 'A',
  seatNumber: i + 1,
  seatType,
  status: i === 2 ? 'BOOKED' : 'AVAILABLE'
}))
let authError = 0
let status = 'PENDING_PAYMENT'
let calls = []
let fail = false

function booking(id) {
  return {
    id,
    booking_code: 'CINE12345',
    user_id: 'u',
    showtime_id: 'st',
    showtime: slot,
    seats: [{
      seat: { id: 's0', row_label: 'A', seat_number: 1, seat_type: 'STANDARD' }
    }],
    total_price: 90000,
    status,
    expires_at: new Date(Date.now() + 900000).toISOString()
  }
}

async function api(path, req) {
  const name = path.split('?')[0]
  calls.push(req.method + ' ' + name)
  if (name === '/auth/me') return { user }
  if (name === '/auth/login') return { user, accessToken: 'fixture' }
  if (name === '/auth/register') return { user: null, accessToken: null, message: 'Xác nhận email.' }
  if (name === '/admin/stats') return {
    movies: 12,
    users: 4,
    bookings: 10,
    paidBookings: 2,
    pendingBookings: 8,
    totalViews: 9
  }
  if (name === '/admin/showtimes/st') return slot
  if (name === '/admin/showtimes') return req.method === 'GET' ? [slot] : slot
  if (name === '/admin/comments') return [{
    id: 'a',
    name: 'Reader',
    content: 'Good movie',
    created_at: slot.start_time,
    rating: 5
  }]
  if (name === '/admin/contact') return [{
    id: 'a',
    name: 'Reader',
    message: 'Demo message',
    created_at: slot.start_time,
    status: 'NEW'
  }]
  if (name === '/movies' || name === '/admin/movies') return movies
  if (name === '/movies/m0') return movies[0]
  if (name.endsWith('/comments')) return req.method === 'GET' ? [] : {
    id: 'a',
    movie_id: 'm0',
    name: 'Reader',
    content: 'Great movie',
    rating: 4,
    created_at: slot.start_time
  }
  if (name === '/contact') return { id: 'c' }
  if (name === '/cinemas') return cinemas
  if (name === '/rooms/r') return { room, cinema }
  if (name.endsWith('/showtimes')) {
    if (name.includes('/c/')) await delay(500)
    return [{
      ...slot,
      id: name.includes('/d/') ? 'new-st' : 'old-st',
      cinema_id: name.includes('/d/') ? 'd' : 'c'
    }]
  }
  if (name === '/showtimes/st') return slot
  if (name.endsWith('/seats')) return seats
  if (name === '/bookings') return req.method === 'POST' ? booking('b') : Array.from({ length: 10 }, (_, i) => booking(String(i)))
  if (name.endsWith('/mock-pay')) {
    status = 'PAID'
    return booking('b')
  }
  if (name.startsWith('/bookings/')) return booking('b')
  if (name.startsWith('/tmdb/')) return { youtubeKey: 'fixture', type: 'Trailer' }
  throw Error('unmatched ' + name)
}
// Giữ một phản hồi tới khi test đã chuyển sang ID khác.
const held = new Map()
function hold(path) {
  const { promise, resolve } = Promise.withResolvers()
  held.set('/api' + path, promise)
  return resolve
}

// Cùng fixture cho cả hai phiên bản. Không chuyển tiếp request đến backend.
const server = http.createServer(async (req, res) => {
  const pending = held.get(req.url)
  if (pending) {
    held.delete(req.url)
    const body = await pending
    res.writeHead(body.error ? 503 : 200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(body))
  }
  if (req.url.startsWith('/api/')) {
    let data
    try {
      data = await api(req.url.slice(4), req)
    } catch (e) {
      console.log(e.message)
      res.writeHead(500)
      return res.end()
    }
    const bad = req.url === '/api/auth/me' ? authError : fail && req.method === 'POST' ? 503 : 0
    res.writeHead(bad ? bad : req.method === 'POST' ? 201 : 200, { 'Content-Type': 'application/json' })
    return res.end(JSON.stringify(bad ? {
      error: { message: 'Thử lại' }
    } : { data }))
  }
  const file = /^\/assets\/[\w.-]+$/.test(req.url) ? req.url : '/index.html'
  if (!fs.existsSync(base + file)) {
    res.writeHead(404)
    return res.end()
  }
  res.setHeader('Content-Security-Policy', "connect-src 'self'; img-src 'self' data:; font-src 'self'; frame-src 'none'")
  res.setHeader('Content-Type', file.endsWith('js') ? 'application/javascript' : file.endsWith('css') ? 'text/css' : 'text/html;charset=utf-8')
  res.end(fs.readFileSync(base + file))
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const profile = fs.mkdtempSync(resolve(tmpdir(), 'cinega-chrome-'))
const chrome = spawn('google-chrome', [
  '--headless', '--disable-background-networking', '--disable-sync', '--no-first-run',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  '--user-data-dir=' + profile, '--remote-debugging-port=0', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] })

try {
  const port = await new Promise((resolve, reject) => {
    chrome.stderr.on('data', b => {
      const m = b.toString().match(/ws:\/\/127.0.0.1:(\d+)/)
      if (m) resolve(m[1])
    })
    chrome.on('exit', () => reject(Error('Chrome failed')))
  })
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
  const sock = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl)
  await once(sock, 'open')
  let seq = 0
  const pending = new Map()
  sock.onmessage = e => {
    const message = JSON.parse(e.data)
    if (!message.id) return
    pending.get(message.id)(message.result)
    pending.delete(message.id)
  }
  const call = (method, params = {}) => new Promise(resolve => {
    pending.set(++seq, resolve)
    sock.send(JSON.stringify({ id: seq, method, params }))
  })
  const js = async expression => {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true })
    if (r.exceptionDetails) throw Error(expression)
    return r.result.value
  }
  const wait = async cond => {
    for (let i = 0; i < 80; i++) {
      if (await js("Boolean(" + cond + ")")) return
      await delay(50)
    }
    throw Error(cond + ' ' + (await js('document.body.innerText')).slice(0, 220))
  }
  const see = s => wait('document.body.textContent.includes(' + JSON.stringify(s) + ')')
  const click = sel => js('document.querySelector(' + JSON.stringify(sel) + ').click()')
  const enter = (selector, value) => js(`(() => {
    const field = document.querySelector('${selector}')
    const input = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')
    input.set.call(field, '${value}')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  const size = width => call('Emulation.setDeviceMetricsOverride', { width, height: 850, deviceScaleFactor: 1, mobile: false })
  await call('Network.enable')
  await call('Network.setBlockedURLs', { urls: ['https://*', 'http://localhost*'] })
  await call('Page.enable')
  await call('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
  })
  const open = async path => {
    calls = []
    await call('Page.navigate', {
      url: url + path
    })
    await delay(200)
    await wait("document.querySelector('main') && !document.querySelector('.skeleton')")
    await delay(100)
  }
  await size(1280)
  await open('/')
  await js("localStorage.setItem('cinega_token','fixture')")
  const pages = [
    ['/booking/st', null, 4, 2],
    ['/payment/b', 'CINE12345', 4, 1],
    ['/ticket/b', 'CINE12345', 4, 1],
    ['/my-tickets', 'CINE12345', 11, 1],
    ['/admin/showtimes', '1 suất hiện có', 15, 3],
  ]
  for (const [path, expected, before, after] of pages) {
    if (path === '/ticket/b') status = 'PAID'
    await open(path)
    if (expected) await see(expected)
    else await wait("document.querySelectorAll('.seat').length===3")
    const count = calls.filter(c => !c.includes('/auth/me')).length
    assert.equal(count, mode === 'after' ? after : before)
    console.log(path, count, calls.join(','))
  }

  if (mode === 'after') {
    // Điều hướng trong cùng cây React. Chờ request bắt đầu trước khi đổi ID.
    const go = path => js(`history.pushState({}, '', '${path}'); dispatchEvent(new PopStateEvent('popstate'))`)
    const started = async path => {
      for (let i = 0; i < 80 && held.has('/api' + path); i++) await delay(50)
      assert.ok(!held.has('/api' + path), 'Missing request ' + path)
    }
    const delivered = async path => {
      await wait(`performance.getEntriesByName(location.origin + '/api${path}').length > 0`)
      await delay(80)
    }
    const failure = { error: { message: 'Fixture error' } }
    for (const page of ['ticket', 'payment']) {
      status = page === 'ticket' ? 'PAID' : 'PENDING_PAYMENT'
      await go('/' + page + '/b')
      await see('CINE12345')
      const slow = '/bookings/slow-' + page
      const finish = hold(slow)
      await go('/' + page + '/slow-' + page)
      await started(slow)
      await wait("document.querySelector('main .skeleton')")
      assert.ok(!await js("document.body.textContent.includes('CINE12345')"))
      hold('/bookings/error')(failure)
      await go('/' + page + '/error')
      await see('Fixture error')
      hold('/bookings/latest')({ data: { ...booking('latest'), booking_code: 'LATEST' } })
      await go('/' + page + '/latest')
      await see('LATEST')
      finish({ data: booking('slow-' + page) })
      await delivered(slow)
      assert.ok(await js("document.body.textContent.includes('LATEST') && !document.querySelector('.alert--error')"))
    }

    await go('/booking/st')
    await wait("document.querySelector('.seat')")
    await click('.seat')
    await wait("document.querySelector('.seat.is-selected')")
    const created = hold('/bookings')
    await click('.summary-panel button')
    await started('/bookings')
    const oldSeats = hold('/showtimes/slow/seats')
    hold('/showtimes/slow')({ data: { ...slot, id: 'slow' } })
    await go('/booking/slow')
    await started('/showtimes/slow/seats')
    assert.ok(await js("document.querySelector('.skeleton') && !document.querySelector('.seat')"))
    hold('/showtimes/latest')({ data: { ...slot, id: 'latest', movie: movies[2], movie_id: 'm2' } })
    await go('/booking/latest')
    await see('Movie 2')
    oldSeats({ data: [] })
    created({ data: { id: 'stale' } })
    await delivered('/showtimes/slow/seats')
    await delivered('/bookings')
    assert.equal(await js('location.pathname'), '/booking/latest')
    assert.equal(await js("document.querySelectorAll('.seat').length"), 3)
    assert.ok(await js("!document.querySelector('.seat.is-selected') && document.querySelector('.summary-panel button').disabled"))

    hold('/movies/broken')(failure)
    await go('/movies/broken')
    await see('Fixture error')
    hold('/movies/m0/showtimes')(failure)
    await go('/movies/m0')
    await see('Không tải được lịch đã lưu')
    await wait("document.querySelector('iframe')?.src.includes('fixture')")
    const oldTrailer = hold('/tmdb/videos/2')
    hold('/movies/m1')({ data: movies[1] })
    await go('/movies/m1')
    await started('/tmdb/videos/2')
    assert.ok(await js("!document.querySelector('iframe') && !document.body.textContent.includes('Không tải được lịch đã lưu')"))
    hold('/movies/m2')({ data: movies[2] })
    hold('/tmdb/videos/3')({ data: { youtubeKey: 'latest' } })
    await go('/movies/m2')
    await wait("document.querySelector('iframe')?.src.includes('latest')")
    oldTrailer({ data: { youtubeKey: 'stale' } })
    await delivered('/tmdb/videos/2')
    assert.ok(await js("document.querySelector('iframe')?.src.includes('latest')"))
    hold('/movies/m3')({ data: { ...movies[3], tmdb_id: null } })
    await go('/movies/m3')
    await see('Movie 3')
    assert.ok(await js("!document.querySelector('iframe')"))
    console.log('SPA ID changes, state reset and out-of-order responses PASS')

    // Giao diện, phản hồi đến trễ, ghi nhận form và quyền người dùng.
    await open('/?ad=now')
    await see('Movie 0')
    await wait("document.querySelector('.ad-popup.is-open')")
    await click('.ad-popup__close')
    assert.ok(await js("document.cookie.includes('movie_ad_closed')"))
    await click('.hero__arrow:last-child')
    await click('.theme-toggle')
    await wait("document.documentElement.dataset.theme==='light'")
    await size(375)
    await call('Page.navigate', { url: url + '/movies' })
    await wait("document.querySelector('.cinema-card-select:nth-child(2)')")
    await delay(60)
    await click('.cinema-card-select:nth-child(2)')
    await delay(650)
    assert.ok(calls.includes('GET /cinemas/c/showtimes'))
    await wait("document.querySelector('a[href*=new-st]') && !document.querySelector('a[href*=old-st]')")
    await enter('#search', 'phim')
    await click('.showtime-chip-list button:nth-child(3)')
    await wait("document.querySelectorAll('.movie-row').length===0")
    await click('.showtime-chip-list button:nth-child(1)')
    await wait("document.querySelectorAll('.movie-row').length===12")
    await click('.theme-toggle')
    await wait("document.documentElement.dataset.theme==='dark'")
    console.log('home, cookie, theme, rapid change, search PASS')
    await open('/movies/m0')
    await wait("document.querySelector('iframe')?.src.includes('fixture')")
    await enter('#c-name', 'Reader')
    await enter('#c-email', 'reader@example.test')
    await enter('#c-content', 'Great movie')
    await click('.rating-input button:nth-child(4)')
    fail = true
    await click('.comment-form button[type=submit]')
    await see('Thử lại')
    assert.equal(await js("document.querySelector('#c-content').value"), 'Great movie')
    fail = false
    await click('.comment-form button[type=submit]')
    await see('Great movie')
    assert.equal(await js("document.querySelectorAll('.comment-item').length"), 1)
    await open('/contact')
    await enter('#ct-name', 'Reader')
    await enter('#ct-email', 'reader@example.test')
    await enter('#ct-msg', 'Great movie')
    fail = true
    await click('form button[type=submit]')
    await see('Thử lại')
    assert.equal(await js("document.querySelector('#ct-msg').value"), 'Great movie')
    fail = false
    await click('form button[type=submit]')
    await see('Đã nhận')
    console.log('trailer iframe, comments, contact retry PASS')
    await size(1280)
    for (const path of ['/about', '/not-found', '/cinemas', '/admin', '/admin/movies', '/admin/comments', '/admin/contact']) {
      await open(path)
      assert.ok(await js("document.querySelector('main').innerText.length>10"))
    }
    await see('Demo message')
    await click('main article button')
    await see('RESOLVED')
    await open('/admin/movies')
    await click('.icon-btn--del')
    assert.ok(!calls.some(c => c.startsWith('DELETE')))
    await open('/admin/comments')
    await see('Good movie')
    await click('.icon-btn--del')
    assert.ok(!calls.some(c => c.startsWith('DELETE')))
    await open('/admin/showtimes')
    await see('Phòng X')
    const select = (id, value) => js(`(() => {
      const field = document.getElementById('${id}')
      field.value = '${value}'
      field.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await select('as-movie', 'm0')
    await select('as-cinema', 'c')
    await select('as-room', 'r')
    await click('.time-chip')
    await click('.time-chip:nth-child(2)')
    await click('form button[type=submit]')
    await see('Đã thêm 2 suất')
    assert.equal(calls.filter(c => c === 'POST /admin/showtimes').length, 2)
    await click('.admin-table .icon-btn')
    await click('.time-chip')
    await click('form button[type=submit]')
    await see('Đã cập nhật')
    assert.equal(calls.filter(c => c === 'PUT /admin/showtimes/st').length, 1)
    await click('.icon-btn--del')
    await click('.btn--danger')
    await see('Đã xóa suất')
    assert.equal(calls.filter(c => c === 'DELETE /admin/showtimes/st').length, 1)
    console.log('admin multi add/edit/delete, local actions PASS')
    for (authError of [503, 429, 401]) {
      await open('/')
      assert.equal(await js("localStorage.getItem('cinega_token')"), authError === 401 ? null : 'fixture')
    }
    authError = 0
    await open('/register')
    for (const [id, value] of [['username', 'reader'], ['email', 'reader@example.test'], ['password', 'demo123'], ['confirm', 'demo123']]) await enter('#r-' + id, value)
    await click('form button')
    await see('Xác nhận email.')
    assert.equal(await js("localStorage.getItem('cinega_token')"), null)
    user.role = 'USER'
    await open('/login')
    await enter('#email', 'user@example.test')
    await enter('#password', 'demo123')
    await click('form button')
    await wait("location.pathname==='/'")
    await click('.nav__actions button.btn--surface')
    assert.equal(await js("localStorage.getItem('cinega_token')"), null)
    user.role = 'ADMIN'
    console.log('restore, email confirmation, USER login/logout PASS')
    await open('/login')
    await enter('#email', 'user@example.test')
    await enter('#password', 'demo123')
    await click('form button')
    await wait("location.pathname==='/admin'")
    status = 'PENDING_PAYMENT'
    await open('/booking/st')
    assert.equal(await js("document.querySelectorAll('.seat:disabled').length"), 1)
    await click('.seat')
    await click('.seat.is-vip')
    await wait("document.querySelector('.summary-total__price').innerText.includes('210')")
    await click('.summary-panel button')
    await wait("document.querySelector('.payment-card button:not(:disabled)')")
    await click('.payment-card button')
    await see('Thanh toán thành công')
    await see('Phòng X')
    await open('/payment/b')
    await wait("location.pathname==='/ticket/b'")
    for (status of ['EXPIRED', 'CANCELLED', 'PENDING_PAYMENT']) {
      await open('/ticket/b')
      assert.equal(await js("!!document.querySelector('.ticket-success-badge')"), false)
      if (status !== 'PENDING_PAYMENT') {
        await open('/payment/b')
        assert.equal(await js("!!document.querySelector('.payment-card button:not(:disabled)')"), false)
      }
    }
    console.log('admin pages, login, seat selection, demo payment and states PASS')
  }
  sock.close()
} finally {
  if (chrome.kill()) await once(chrome, 'exit')
  server.closeAllConnections()
  server.close()
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
