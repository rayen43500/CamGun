export type WeaponId = 'laser' | 'plasma' | 'blaster' | 'precision'
export type ModeId = 'duel' | 'ffa' | 'team'
export type PlaceId = 'onsite' | 'remote'
export type Zone = 'head' | 'body' | 'limb'
export type Slot = 'crosshair' | 'beam' | 'frame'
export type Box = [number, number, number, number]
export interface Pose {
  head: Box | null
  torso: Box | null
}

export interface Weapon {
  name: string
  damage: number
  magazine: number
  cooldownMs: number
  reloadMs: number
}
export interface Cosmetic {
  id: string
  slot: Slot
  name: string
  price: number
  color: string
  shape?: 'cross' | 'dot' | 'circle' | 'chevron'
}
export interface Catalog {
  weapons: Record<WeaponId, Weapon>
  modes: Record<ModeId, { name: string; minPlayers: number; maxPlayers: number }>
  places: Record<PlaceId, { name: string; modes: ModeId[]; countdownMs: number }>
  cosmetics: Cosmetic[]
  avatarCount: number
  rules: {
    zoneMultiplier: Record<Zone, number>
    switchMs: number
    reconnectMs: number
    hideGraceMs: number
    hideDamage: number
  }
}

export interface Stats {
  matches: number
  wins: number
  kills: number
  shots: number
  hits: number
  damage: number
}
export interface Me {
  id: string
  username: string
  email: string
  avatar: number
  xp: number
  level: number
  coins: number
  weapon: WeaponId
  inventory: string[]
  equipped: Record<Slot, string>
  stats: Stats
  showInLeaderboard: boolean
  minor: boolean
}

export interface Member {
  id: string
  username: string
  avatar: number
  level: number
  beam: string
  frame: string
  weapon: WeaponId
  team: number
  ready: boolean
  cameraOn: boolean
  sessionId: string | null
}
export interface RoomState {
  code: string
  place: PlaceId
  playArea: string
  walkOnly: boolean
  mode: ModeId
  isPrivate: boolean
  maxPlayers: number
  hostId: string
  inMatch: boolean
  members: Member[]
}

export interface Fighter {
  id: string
  team: number
  weapon: WeaponId
  hp: number
  ammo: number
  reloadInMs: number
  hiddenMs: number
  kills: number
  pose: Pose | null
}
export interface Tick {
  startsInMs: number
  remainingMs: number
  fighters: Fighter[]
}
export interface Shot {
  by: string
  target: string | null
  /** Position dans la vidéo, en mode à distance seulement. */
  x?: number
  y?: number
  beam: string
  hit: boolean
  zone?: Zone
  damage?: number
  hp?: number
  eliminated?: boolean
}
export interface HiddenHit {
  id: string
  damage: number
  hp: number
  eliminated: boolean
}

interface PlayerLine {
  username: string
  team: number
  weapon: WeaponId
  won: boolean
  hp: number
  kills: number
  damage: number
  shots: number
  hits: number
  headshots: number
  xp: number
  coins: number
}
export interface MatchResult {
  mode: ModeId
  place: PlaceId
  endReason: 'elimination' | 'time'
  durationMs: number
  draw: boolean
  players: (PlayerLine & { id: string; avatar: number })[]
}
export interface HistoryEntry {
  _id: string
  mode: ModeId
  /** Absent des matchs joués avant l'arrivée du mode sur place. */
  place?: PlaceId
  endedAt: string
  durationMs: number
  players: (PlayerLine & { user: string })[]
}
