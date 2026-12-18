import type { Server as HttpServer } from 'node:http'
import { Server } from 'socket.io'
import type { Socket } from 'socket.io'
import { z } from 'zod'
import { tokenFromCookieHeader, userFromToken } from './auth.ts'
import { MODE_IDS, PLACE_IDS, WEAPON_IDS } from './game/catalog.ts'
import { User } from './models.ts'
import { GameError, RoomManager } from './rooms.ts'

const unit = z.number().min(0).max(1)
const box = z.tuple([unit, unit, unit, unit])
const schemas = {
  create: z.object({
    place: z.enum(PLACE_IDS),
    mode: z.enum(MODE_IDS),
    isPrivate: z.boolean(),
    maxPlayers: z.number().int(),
    playArea: z.string().trim().max(80, 'Zone de jeu : 80 caractères maximum.').default(''),
    walkOnly: z.boolean().default(true),
  }),
  join: z.object({ code: z.string().regex(/^[A-Z2-9]{6}$/, 'Code de room invalide.') }),
  update: z
    .object({ weapon: z.enum(WEAPON_IDS), team: z.literal([0, 1]), ready: z.boolean(), cameraOn: z.boolean() })
    .partial(),
  pose: z.object({ head: box.nullable(), torso: box.nullable() }).nullable(),
  fire: z.object({ target: z.string().max(40).nullable(), x: unit, y: unit }),
  tag: z.object({ target: z.string().max(40).nullable(), zone: z.enum(['head', 'body', 'limb']).nullable() }),
  weapon: z.object({ weapon: z.enum(WEAPON_IDS) }),
  kick: z.object({ userId: z.string().max(40) }),
  signal: z.object({ to: z.string().max(64), data: z.record(z.string(), z.unknown()) }),
}

type Ack = (reply: object) => void

export function createRealtime(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    serveClient: false,
    maxHttpBufferSize: 64 * 1024,
    allowRequest: (req, done) => {
      // Les WebSockets ignorent CORS : sans ce contrôle, un autre site pourrait ouvrir une session de jeu.
      const { origin } = req.headers
      const host = req.headers['x-forwarded-host'] ?? req.headers.host
      done(null, !origin || (URL.canParse(origin) && new URL(origin).host === host))
    },
  })

  const rooms = new RoomManager({
    toRoom(code, event, payload, volatile) {
      const target = io.to(code)
      ;(volatile ? target.volatile : target).emit(event, payload)
    },
    dropSession(sessionId, code, reason) {
      const socket = io.sockets.sockets.get(sessionId)
      socket?.emit('room:dropped', { reason })
      socket?.leave(code)
    },
  })

  io.use(async (socket, next) => {
    try {
      const user = await userFromToken(tokenFromCookieHeader(socket.handshake.headers.cookie))
      if (!user) return next(new Error('unauthorized'))
      socket.data.userId = user.id
      next()
    } catch (err) {
      console.error('Authentification socket impossible :', err)
      next(new Error('unavailable'))
    }
  })

  io.on('connection', (socket: Socket) => {
    const userId: string = socket.data.userId
    let lastPoseAt = 0
    let failedJoins: number[] = []

    /** Valide l'entrée, exécute l'action et renvoie toujours une réponse exploitable par le client. */
    const on = <T>(event: string, schema: z.ZodType<T>, action: (input: T) => unknown) => {
      socket.on(event, async (...args: unknown[]) => {
        const ack = args.findLast((a): a is Ack => typeof a === 'function')
        try {
          const result = await action(schema.parse(typeof args[0] === 'function' ? undefined : args[0]))
          ack?.({ ok: true, ...(typeof result === 'object' ? result : {}) })
        } catch (err) {
          if (err instanceof GameError) ack?.({ ok: false, error: err.message })
          else if (err instanceof z.ZodError) ack?.({ ok: false, error: err.issues[0].message })
          else {
            console.error(`Erreur sur ${event} :`, err)
            ack?.({ ok: false, error: 'Erreur interne du serveur.' })
          }
        }
      })
    }
    const none = z.unknown()
    const loadUser = async () => {
      const user = await User.findById(userId)
      if (!user) throw new GameError('Compte introuvable.')
      return user
    }

    on('room:create', schemas.create, async (opts) => ({ code: rooms.create(await loadUser(), opts) }))

    on('room:join', schemas.join, async ({ code }) => {
      const now = Date.now()
      failedJoins = failedJoins.filter((t) => t > now - 60_000)
      if (failedJoins.length >= 15) throw new GameError('Trop de codes erronés. Patientez une minute.')
      const user = await loadUser()
      if (!socket.connected) return
      try {
        const room = rooms.join(user, code, socket.id)
        for (const other of socket.rooms) if (other !== socket.id && other !== code) socket.leave(other)
        socket.join(code)
        rooms.broadcast(room)
      } catch (err) {
        failedJoins.push(now)
        throw err
      }
    })

    on('room:leave', none, () => {
      for (const code of socket.rooms) if (code !== socket.id) socket.leave(code)
      rooms.leave(userId)
    })
    on('room:update', schemas.update, async (patch) => {
      rooms.update(userId, patch, Date.now())
      if (patch.weapon) await User.updateOne({ _id: userId }, { $set: { weapon: patch.weapon } })
    })
    on('room:kick', schemas.kick, (input) => rooms.kick(userId, input.userId))
    on('room:start', none, () => rooms.start(userId, Date.now()))

    on('player:pose', schemas.pose, (pose) => {
      const now = Date.now()
      if (now - lastPoseAt < 30) return
      lastPoseAt = now
      rooms.pose(userId, pose, now)
    })
    on('match:fire', schemas.fire, ({ target, x, y }) => ({ shot: rooms.fire(userId, target, x, y, Date.now()) }))
    on('match:tag', schemas.tag, ({ target, zone }) => ({ shot: rooms.tag(userId, target, zone, Date.now()) }))
    on('match:weapon', schemas.weapon, ({ weapon }) => rooms.switchWeapon(userId, weapon, Date.now()))
    on('match:reload', none, () => rooms.reload(userId, Date.now()))

    on('rtc:signal', schemas.signal, ({ to, data }) => {
      if (rooms.sameRoom(userId, socket.id, to)) io.to(to).emit('rtc:signal', { from: socket.id, data })
    })

    socket.on('disconnect', () => rooms.disconnected(userId, socket.id))
  })

  return { io, rooms }
}
