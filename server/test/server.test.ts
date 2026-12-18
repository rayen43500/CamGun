// Test d'intégration : vraie API, vrais sockets, vraie base MongoDB (jetable).
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import mongoose from 'mongoose'
import { io } from 'socket.io-client'
import type { Socket } from 'socket.io-client'

process.env.JWT_SECRET ??= randomBytes(32).toString('hex')
const { createGameServer } = await import('../src/app.ts')
const { User, MatchRecord } = await import('../src/models.ts')
const { PLACES, RULES } = await import('../src/game/catalog.ts')
// Attentes raccourcies pour les tests.
Object.assign(PLACES.onsite, { countdownMs: 300 })
Object.assign(PLACES.remote, { countdownMs: 800 })
Object.assign(RULES, { reconnectMs: 400 })

const dbName = `gamecam_test_${randomBytes(4).toString('hex')}`
const game = createGameServer()
const sockets: Socket[] = []
let base = ''

before(async () => {
  await mongoose.connect(process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017', {
    dbName,
    serverSelectionTimeoutMS: 5_000,
  })
  await User.init()
  await new Promise<void>((r) => game.server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(game.server.address() as AddressInfo).port}`
})
after(async () => {
  sockets.forEach((s) => s.disconnect())
  await game.close()
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

interface Player {
  id: string
  cookie: string
  socket: Socket
  call: (event: string, payload?: unknown) => Promise<any>
  http: (method: string, path: string, body?: unknown) => Promise<{ status: number; body: any }>
}

function client(cookie = '') {
  return async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null, setCookie: res.headers.get('set-cookie') }
  }
}

async function player(username: string, birthDate = '1998-04-02'): Promise<Player> {
  const res = await client()('POST', '/auth/register', {
    username,
    email: `${username}@example.test`,
    password: 'motdepasse',
    birthDate,
  })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  const cookie = res.setCookie!.split(';')[0]
  const socket = io(base, { extraHeaders: { cookie }, transports: ['websocket'], forceNew: true })
  sockets.push(socket)
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve)
    socket.once('connect_error', reject)
  })
  return {
    id: res.body.id,
    cookie,
    socket,
    call: (event, payload = {}) => socket.timeout(3_000).emitWithAck(event, payload),
    http: client(cookie),
  }
}

const pose = { head: [0.4, 0.1, 0.6, 0.4], torso: [0.3, 0.45, 0.7, 1] }
const once = (s: Socket, event: string) => new Promise<any>((r) => s.once(event, r))

test('comptes : doublon, âge minimum, injection et session', async () => {
  const a = await player('Amine')
  const dup = { username: 'amine', email: 'x@example.test', password: 'motdepasse', birthDate: '1998-04-02' }
  assert.equal((await client()('POST', '/auth/register', dup)).status, 409)
  const child = { ...dup, username: 'petit', birthDate: `${new Date().getFullYear() - 10}-01-01` }
  assert.equal((await client()('POST', '/auth/register', child)).status, 403)
  assert.equal((await client()('POST', '/auth/login', { login: { $ne: null }, password: 'x' })).status, 400)
  assert.equal((await client()('POST', '/auth/login', { login: 'AMINE', password: 'faux' })).status, 401)
  assert.equal((await client()('POST', '/auth/login', { login: 'AMINE', password: 'motdepasse' })).status, 200)
  assert.equal((await client()('GET', '/auth/me')).status, 401)
  const me = await a.http('GET', '/auth/me')
  assert.equal(me.body.username, 'Amine')
  assert.equal('passwordHash' in me.body, false)
})

test('un socket sans session, ou venant d’un autre site, est refusé', async () => {
  const a = await player('Origine')
  const cases: Record<string, string>[] = [{}, { cookie: a.cookie, origin: 'https://malveillant.example' }]
  for (const extraHeaders of cases) {
    const s = io(base, { extraHeaders, transports: ['websocket'], forceNew: true, reconnection: false })
    sockets.push(s)
    await once(s, 'connect_error')
    assert.equal(s.connected, false)
  }
})

test('match complet : lobby, tirs validés, résultats enregistrés', { timeout: 30_000 }, async () => {
  const [a, b] = [await player('Hote'), await player('Rivale')]
  const { code } = await a.call('room:create', { place: 'remote', mode: 'duel', isPrivate: true, maxPlayers: 2 })
  assert.equal((await a.call('room:join', { code })).ok, true)
  assert.equal((await b.call('room:join', { code })).ok, true)

  // Prêt refusé sans caméra, puis sans silhouette détectée.
  assert.equal((await a.call('room:update', { ready: true })).ok, false)
  assert.equal((await a.call('room:update', { cameraOn: true, ready: true })).ok, false)
  assert.equal((await a.call('room:start')).ok, false)

  const timer = setInterval(() => [a, b].forEach((p) => p.socket.emit('player:pose', pose)), 100)
  try {
    for (const p of [a, b]) {
      await p.call('player:pose', pose)
      const r = await p.call('room:update', { cameraOn: true, weapon: 'precision', ready: true })
      assert.equal(r.ok, true, r.error)
    }
    assert.equal((await b.call('room:start')).ok, false)
    assert.equal((await a.call('room:start')).ok, true)
    assert.equal((await a.call('match:fire', { target: b.id, x: 0.5, y: 0.7 })).shot.reason, 'not_running')

    const ended = once(b.socket, 'match:end')
    await new Promise<void>((resolve) => {
      a.socket.on('match:tick', (t) => t.startsInMs === 0 && resolve())
    })
    assert.equal((await a.call('match:fire', { target: b.id, x: 0.02, y: 0.02 })).shot.hit, false)
    while (!(await a.call('match:fire', { target: b.id, x: 0.5, y: 0.25 })).shot.eliminated) {
      await new Promise((r) => setTimeout(r, 100))
    }
    const result = await ended
    assert.equal(result.players[0].id, a.id)
    assert.deepEqual([result.players[0].shots, result.players[0].hits, result.players[0].damage], [3, 2, 100])
  } finally {
    clearInterval(timer)
  }

  let matches: any[] = []
  for (let i = 0; i < 30 && !matches.length; i++) {
    await new Promise((r) => setTimeout(r, 50))
    matches = (await a.http('GET', '/history')).body
  }
  assert.equal(matches.length, 1)
  const me = (await a.http('GET', '/auth/me')).body
  assert.equal(me.stats.wins, 1)
  assert.equal(me.coins, 125)
  assert.equal(await MatchRecord.countDocuments(), 1)
  assert.equal(matches[0].place, 'remote')

  // Boutique : deux achats simultanés ne débitent qu'une fois.
  const buys = await Promise.all([1, 2].map(() => a.http('POST', '/shop/cross-dot/buy')))
  assert.deepEqual(buys.map((r) => r.status).sort(), [200, 409])
  assert.equal((await a.http('GET', '/auth/me')).body.coins, 45)
  assert.equal((await a.http('POST', '/inventory/frame-gold/equip')).status, 404)
})

test('mineurs, blocage, exclusion et signalisation', async () => {
  const adult = await player('Adulte')
  const other = await player('Autre')
  const minor = await player('Mineur', `${new Date().getFullYear() - 15}-01-01`)

  const { code } = await adult.call('room:create', { place: 'remote', mode: 'ffa', isPrivate: false, maxPlayers: 4 })
  await adult.call('room:join', { code })
  assert.equal((await other.http('GET', '/rooms')).body.length, 1)
  assert.deepEqual((await minor.http('GET', '/rooms')).body, [])
  assert.equal((await minor.call('room:join', { code })).ok, false)
  assert.equal((await minor.call('room:create', { place: 'remote', mode: 'ffa', isPrivate: false, maxPlayers: 4 })).ok, false)

  // La signalisation WebRTC ne passe qu'entre membres de la même room.
  let leaked = false
  adult.socket.on('rtc:signal', () => (leaked = true))
  await other.call('rtc:signal', { to: adult.socket.id, data: { test: 1 } })
  await adult.call('room:update', {})
  assert.equal(leaked, false)

  await other.call('room:join', { code })
  const dropped = once(other.socket, 'room:dropped')
  await adult.call('room:kick', { userId: other.id })
  assert.equal((await dropped).reason, 'kicked')
  assert.equal((await other.call('room:join', { code })).ok, false)

  await other.http('PUT', `/blocks/${adult.id}`)
  const second = await adult.call('room:create', { place: 'remote', mode: 'ffa', isPrivate: false, maxPlayers: 4 })
  assert.deepEqual((await other.http('GET', '/rooms')).body, [])
  assert.match((await other.call('room:join', { code: second.code })).error, /introuvable/)
})

async function onsiteRoom(names: [string, string]) {
  const [a, b] = [await player(names[0]), await player(names[1])]
  const created = await a.call('room:create', {
    place: 'onsite', mode: 'duel', isPrivate: false, maxPlayers: 2, playArea: ' Salon et couloir ',
  })
  assert.equal(created.ok, true, created.error)
  const state = once(b.socket, 'room:state')
  await a.call('room:join', { code: created.code })
  await b.call('room:join', { code: created.code })
  for (const p of [a, b]) {
    const r = await p.call('room:update', { cameraOn: true, weapon: 'precision', ready: true })
    assert.equal(r.ok, true, r.error)
  }
  return { a, b, state: await state, code: created.code }
}
const running = (p: Player) =>
  new Promise<void>((resolve) => {
    p.socket.on('match:tick', (t) => t.startsInMs === 0 && resolve())
  })

test('sur place : room toujours privée, tir annoncé aux deux joueurs, résultat enregistré', async () => {
  const { a, b, state, code } = await onsiteRoom(['Rayen', 'Yassine'])
  assert.deepEqual([state.place, state.isPrivate, state.playArea, state.walkOnly], ['onsite', true, 'Salon et couloir', true])
  assert.equal((await a.http('GET', '/rooms')).body.some((r: any) => r.code === code), false)

  await a.call('room:start')
  await running(a)
  const seen = once(b.socket, 'match:shot')
  assert.equal((await a.call('match:tag', { target: b.id, zone: 'head' })).shot.damage, 80)
  const shot = await seen
  assert.deepEqual([shot.by, shot.target, shot.zone, shot.hp], [a.id, b.id, 'head', 20])

  // Sans caméra, pas de tir possible.
  await b.call('room:update', { cameraOn: false })
  assert.equal((await b.call('match:tag', { target: a.id, zone: 'head' })).shot.reason, 'no_camera')

  const ended = once(b.socket, 'match:end')
  while (!(await a.call('match:tag', { target: b.id, zone: 'body' })).shot.eliminated) {
    await new Promise((r) => setTimeout(r, 100))
  }
  const result = await ended
  assert.deepEqual([result.place, result.players[0].id], ['onsite', a.id])
})

test('sur place : une reconnexion rapide sauve la partie, une longue absence la termine', async () => {
  const { a, b, code } = await onsiteRoom(['Fidele', 'Absente'])
  await a.call('room:start')
  await running(a)
  let over = false
  const ended = once(a.socket, 'match:end').then((r) => ((over = true), r))

  b.socket.disconnect().connect()
  await once(b.socket, 'connect')
  assert.equal((await b.call('room:join', { code })).ok, true)
  await new Promise((r) => setTimeout(r, 600))
  assert.equal(over, false)

  b.socket.disconnect()
  const result = await ended
  assert.equal(result.players[0].id, a.id)
})

test('sur place : modes à plusieurs refusés pour le moment', async () => {
  const p = await player('Trio')
  const r = await p.call('room:create', { place: 'onsite', mode: 'ffa', isPrivate: true, maxPlayers: 3 })
  assert.equal(r.ok, false)
})
