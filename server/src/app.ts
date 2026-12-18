import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import cookieParser from 'cookie-parser'
import express from 'express'
import type { NextFunction, Request, Response } from 'express'
import helmet from 'helmet'
import { z } from 'zod'
import { isProd } from './config.ts'
import { createRealtime } from './realtime.ts'
import { apiRouter } from './routes/api.ts'
import { authRouter } from './routes/auth.ts'

export function createGameServer() {
  const app = express()
  const server = createServer(app)
  const { io, rooms } = createRealtime(server)

  // Un seul proxy inverse (nginx, Caddy…) devant l'application en production.
  if (isProd) app.set('trust proxy', 1)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // MediaPipe compile du WebAssembly.
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          mediaSrc: ["'self'", 'blob:'],
          // Bloque aussi les statistiques d'usage que MediaPipe envoie à Google.
          connectSrc: ["'self'", 'ws:', 'wss:'],
          upgradeInsecureRequests: isProd ? [] : null,
        },
      },
    }),
  )
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()')
    next()
  })
  app.use(express.json({ limit: '16kb' }))
  app.use(cookieParser())

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })
  app.use('/api/auth', authRouter)
  app.use('/api', apiRouter(rooms))
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route inconnue.' })
  })

  // En production, Express sert aussi le client compilé : une seule origine, pas de CORS.
  const dist = path.resolve(import.meta.dirname, '../../client/dist')
  if (existsSync(dist)) {
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }))
    app.use(express.static(dist, { maxAge: '1h', index: false }))
    app.get('/{*path}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache')
      res.sendFile(path.join(dist, 'index.html'))
    })
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0].message })
      return
    }
    const status = (err as { status?: number }).status
    if (status && status < 500) {
      res.status(status).json({ error: 'Requête invalide.' })
      return
    }
    console.error(err)
    res.status(500).json({ error: 'Erreur interne du serveur.' })
  })

  return {
    server,
    async close() {
      rooms.close()
      await io.close()
    },
  }
}
