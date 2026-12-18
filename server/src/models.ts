import mongoose, { Schema } from 'mongoose'
import type { HydratedDocument, InferSchemaType } from 'mongoose'
import { config } from './config.ts'
import { DEFAULT_ITEMS, MODE_IDS, PLACE_IDS, WEAPON_IDS, levelOf } from './game/catalog.ts'

const counter = { type: Number, required: true, default: 0 } as const

const userSchema = new Schema(
  {
    username: { type: String, required: true },
    usernameKey: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    birthDate: { type: Date, required: true },
    avatar: counter,
    xp: { ...counter, index: -1 },
    coins: { type: Number, required: true, default: 100 },
    weapon: { type: String, enum: WEAPON_IDS, required: true, default: 'laser' },
    inventory: { type: [String], required: true, default: () => [...DEFAULT_ITEMS] },
    equipped: {
      type: new Schema(
        {
          crosshair: { type: String, required: true, default: 'cross-default' },
          beam: { type: String, required: true, default: 'beam-default' },
          frame: { type: String, required: true, default: 'frame-default' },
        },
        { _id: false },
      ),
      required: true,
      default: () => ({}),
    },
    stats: {
      type: new Schema(
        { matches: counter, wins: counter, kills: counter, shots: counter, hits: counter, damage: counter },
        { _id: false },
      ),
      required: true,
      default: () => ({}),
    },
    showInLeaderboard: { type: Boolean, required: true, default: true },
    blocked: { type: [Schema.Types.ObjectId], required: true, default: [] },
  },
  { timestamps: true },
)

const matchSchema = new Schema({
  mode: { type: String, enum: MODE_IDS, required: true },
  place: { type: String, enum: PLACE_IDS, required: true, default: 'remote' },
  endedAt: { type: Date, required: true },
  durationMs: { type: Number, required: true },
  endReason: { type: String, required: true },
  players: [
    {
      _id: false,
      user: { type: Schema.Types.ObjectId, required: true },
      username: { type: String, required: true },
      team: { type: Number, required: true },
      weapon: { type: String, required: true },
      won: { type: Boolean, required: true },
      hp: { type: Number, required: true },
      kills: { type: Number, required: true },
      damage: { type: Number, required: true },
      shots: { type: Number, required: true },
      hits: { type: Number, required: true },
      headshots: { type: Number, required: true },
      xp: { type: Number, required: true },
      coins: { type: Number, required: true },
    },
  ],
})
matchSchema.index({ 'players.user': 1, endedAt: -1 })

const reportSchema = new Schema(
  {
    reporter: { type: Schema.Types.ObjectId, required: true },
    reported: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, required: true },
    details: { type: String, default: '' },
    status: { type: String, enum: ['open', 'closed'], required: true, default: 'open', index: true },
  },
  { timestamps: true },
)

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>
export const User = mongoose.model('User', userSchema)
export const MatchRecord = mongoose.model('Match', matchSchema)
export const Report = mongoose.model('Report', reportSchema)

export function ageOf(birthDate: Date, now = new Date()) {
  const months =
    (now.getUTCFullYear() - birthDate.getUTCFullYear()) * 12 + now.getUTCMonth() - birthDate.getUTCMonth()
  return Math.floor((now.getUTCDate() < birthDate.getUTCDate() ? months - 1 : months) / 12)
}
export const isMinor = (u: UserDoc) => ageOf(u.birthDate) < config.adultAge

/** Ce que le joueur voit de son propre compte. */
export function selfView(u: UserDoc) {
  return {
    id: u.id as string,
    username: u.username,
    email: u.email,
    avatar: u.avatar,
    xp: u.xp,
    level: levelOf(u.xp),
    coins: u.coins,
    weapon: u.weapon,
    inventory: u.inventory,
    equipped: u.equipped,
    stats: u.stats,
    showInLeaderboard: u.showInLeaderboard,
    minor: isMinor(u),
  }
}
