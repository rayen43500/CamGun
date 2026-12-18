import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { currentUser, endSession, requireUser, startSession } from '../auth.ts'
import { config, isProd } from '../config.ts'
import { AVATAR_COUNT } from '../game/catalog.ts'
import { User, ageOf, selfView } from '../models.ts'

const registerBody = z.object({
  username: z.string().regex(/^[A-Za-z0-9_]{3,16}$/, 'Pseudo : 3 à 16 lettres, chiffres ou _.'),
  email: z
    .email('Adresse e-mail invalide.')
    .max(254)
    .transform((e) => e.toLowerCase()),
  // bcrypt tronque au-delà de 72 octets : on refuse plutôt que d'ignorer la fin du mot de passe.
  password: z
    .string()
    .min(8, 'Le mot de passe doit contenir au moins 8 caractères.')
    .refine((p) => Buffer.byteLength(p) <= 72, 'Mot de passe trop long.'),
  birthDate: z.iso.date('Date de naissance invalide.').transform((d) => new Date(d)),
  avatar: z.number().int().min(0).max(AVATAR_COUNT - 1).default(0),
})
const loginBody = z.object({ login: z.string().min(1).max(254), password: z.string().min(1).max(200) })

const limiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: isProd ? 30 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessayez dans quelques minutes.' },
})
const dummyHash = bcrypt.hashSync('gamecam-dummy', 10)

export const authRouter = Router()

authRouter.post('/register', limiter, async (req, res) => {
  const { password, ...body } = registerBody.parse(req.body)
  const age = ageOf(body.birthDate)
  if (age < config.minAge || age > 120) {
    res.status(403).json({ error: `GameCam est réservé aux joueurs de ${config.minAge} ans et plus.` })
    return
  }
  try {
    const user = await User.create({
      ...body,
      usernameKey: body.username.toLowerCase(),
      passwordHash: await bcrypt.hash(password, 10),
    })
    startSession(res, user)
    res.status(201).json(selfView(user))
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err
    res.status(409).json({ error: 'Ce pseudo ou cet e-mail est déjà utilisé.' })
  }
})

authRouter.post('/login', limiter, async (req, res) => {
  const body = loginBody.parse(req.body)
  const key = body.login.trim().toLowerCase()
  const user = await User.findOne(key.includes('@') ? { email: key } : { usernameKey: key })
  // Toujours comparer un hash, pour ne pas révéler par le temps de réponse si le compte existe.
  const valid = await bcrypt.compare(body.password, user?.passwordHash ?? dummyHash)
  if (!user || !valid) {
    res.status(401).json({ error: 'Identifiants incorrects.' })
    return
  }
  startSession(res, user)
  res.json(selfView(user))
})

authRouter.post('/logout', (_req, res) => {
  endSession(res)
  res.status(204).end()
})

authRouter.get('/me', requireUser, (_req, res) => {
  res.json(selfView(currentUser(res)))
})

authRouter.delete('/me', limiter, requireUser, async (req, res) => {
  const user = currentUser(res)
  const { password } = z.object({ password: z.string().min(1).max(200) }).parse(req.body)
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    res.status(403).json({ error: 'Mot de passe incorrect.' })
    return
  }
  await user.deleteOne()
  endSession(res)
  res.status(204).end()
})
