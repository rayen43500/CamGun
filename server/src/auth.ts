import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { config, isProd } from './config.ts'
import { User } from './models.ts'
import type { UserDoc } from './models.ts'

const COOKIE = 'gamecam_session'
const MAX_AGE_S = 7 * 24 * 3600
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: isProd, path: '/' } as const

export function startSession(res: Response, user: UserDoc) {
  const token = jwt.sign({}, config.jwtSecret, { subject: user.id, expiresIn: MAX_AGE_S, algorithm: 'HS256' })
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: MAX_AGE_S * 1000 })
}
export const endSession = (res: Response) => res.clearCookie(COOKIE, cookieOptions)

export async function userFromToken(token: unknown): Promise<UserDoc | null> {
  if (typeof token !== 'string') return null
  let subject: unknown
  try {
    subject = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }).sub
  } catch {
    return null
  }
  return typeof subject === 'string' ? User.findById(subject) : null
}

export function tokenFromCookieHeader(header: string | undefined) {
  return header
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1)
}

export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const user = await userFromToken(req.cookies[COOKIE])
  if (!user) {
    res.status(401).json({ error: 'Connexion requise.' })
    return
  }
  res.locals.user = user
  next()
}
export const currentUser = (res: Response) => res.locals.user as UserDoc
