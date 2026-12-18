import { createHmac } from 'node:crypto'
import { Router } from 'express'
import { isValidObjectId } from 'mongoose'
import { z } from 'zod'
import { currentUser, requireUser } from '../auth.ts'
import { config } from '../config.ts'
import { AVATAR_COUNT, COSMETICS, MODES, PLACES, RULES, WEAPONS, WEAPON_IDS, levelOf } from '../game/catalog.ts'
import { MatchRecord, Report, User, isMinor, selfView } from '../models.ts'
import type { RoomManager } from '../rooms.ts'

const objectId = z.string().refine((v) => isValidObjectId(v), 'Identifiant invalide.')

const profileBody = z
  .object({
    avatar: z.number().int().min(0).max(AVATAR_COUNT - 1),
    weapon: z.enum(WEAPON_IDS),
    showInLeaderboard: z.boolean(),
  })
  .partial()

const reportBody = z.object({
  userId: objectId,
  reason: z.enum(['nudity', 'harassment', 'minor', 'cheating', 'other']),
  details: z.string().max(500).default(''),
})

export function apiRouter(rooms: RoomManager) {
  const api = Router()

  api.get('/catalog', (_req, res) => {
    res.json({ weapons: WEAPONS, modes: MODES, places: PLACES, cosmetics: COSMETICS, avatarCount: AVATAR_COUNT, rules: RULES })
  })

  api.use(requireUser)

  api.get('/ice', (_req, res) => {
    const iceServers: object[] = [{ urls: 'stun:stun.l.google.com:19302' }]
    if (config.turnUrls.length && config.turnSecret) {
      // Identifiants temporaires (mécanisme use-auth-secret de coturn).
      const username = `${Math.floor(Date.now() / 1000) + 4 * 3600}:${currentUser(res).id}`
      const credential = createHmac('sha1', config.turnSecret).update(username).digest('base64')
      iceServers.push({ urls: config.turnUrls, username, credential })
    }
    res.json({ iceServers })
  })

  api.get('/rooms', (_req, res) => {
    const user = currentUser(res)
    res.json(isMinor(user) ? [] : rooms.listPublic(user.id, user.blocked.map(String)))
  })

  api.patch('/profile', async (req, res) => {
    const user = currentUser(res)
    user.set(profileBody.parse(req.body))
    await user.save()
    res.json(selfView(user))
  })

  api.post('/shop/:id/buy', async (req, res) => {
    const item = COSMETICS.find((c) => c.id === req.params.id)
    if (!item) {
      res.status(404).json({ error: 'Objet introuvable.' })
      return
    }
    // Une seule opération atomique : ni double achat ni solde négatif en cas de clics simultanés.
    const user = await User.findOneAndUpdate(
      { _id: currentUser(res)._id, inventory: { $ne: item.id }, coins: { $gte: item.price } },
      { $inc: { coins: -item.price }, $push: { inventory: item.id } },
      { returnDocument: 'after' },
    )
    if (!user) {
      res.status(409).json({ error: 'Objet déjà possédé ou coins insuffisants.' })
      return
    }
    res.json(selfView(user))
  })

  api.post('/inventory/:id/equip', async (req, res) => {
    const item = COSMETICS.find((c) => c.id === req.params.id)
    const user =
      item &&
      (await User.findOneAndUpdate(
        { _id: currentUser(res)._id, inventory: item.id },
        { $set: { [`equipped.${item.slot}`]: item.id } },
        { returnDocument: 'after' },
      ))
    if (!user) {
      res.status(404).json({ error: 'Vous ne possédez pas cet objet.' })
      return
    }
    res.json(selfView(user))
  })

  api.get('/leaderboard', async (_req, res) => {
    const users = await User.find({ showInLeaderboard: true, 'stats.matches': { $gt: 0 } })
      .sort({ xp: -1 })
      .limit(50)
    res.json(
      users.map((u) => ({
        id: u.id,
        username: u.username,
        avatar: u.avatar,
        frame: u.equipped.frame,
        xp: u.xp,
        level: levelOf(u.xp),
        stats: u.stats,
      })),
    )
  })

  api.get('/history', async (_req, res) => {
    res.json(await MatchRecord.find({ 'players.user': currentUser(res)._id }).sort({ endedAt: -1 }).limit(30).lean())
  })

  api.get('/blocks', async (_req, res) => {
    const users = await User.find({ _id: { $in: currentUser(res).blocked } })
    res.json(users.map((u) => ({ id: u.id, username: u.username })))
  })

  api.put('/blocks/:id', async (req, res) => {
    const id = objectId.parse(req.params.id)
    const me = currentUser(res)
    if (id === me.id || !(await User.exists({ _id: id }))) {
      res.status(404).json({ error: 'Joueur introuvable.' })
      return
    }
    await User.updateOne({ _id: me._id }, { $addToSet: { blocked: id } })
    rooms.block(me.id, id)
    res.status(204).end()
  })

  api.delete('/blocks/:id', async (req, res) => {
    await User.updateOne({ _id: currentUser(res)._id }, { $pull: { blocked: objectId.parse(req.params.id) } })
    res.status(204).end()
  })

  api.post('/reports', async (req, res) => {
    const { userId, reason, details } = reportBody.parse(req.body)
    const me = currentUser(res)
    if (userId === me.id || !(await User.exists({ _id: userId }))) {
      res.status(404).json({ error: 'Joueur introuvable.' })
      return
    }
    await Report.create({ reporter: me._id, reported: userId, reason, details })
    res.status(204).end()
  })

  return api
}
