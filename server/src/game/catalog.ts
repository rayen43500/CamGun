// Toutes les valeurs d'équilibrage du jeu sont ici. Le client les reçoit via GET /api/catalog.

export const WEAPONS = {
  laser: { name: 'Basic Laser', damage: 10, magazine: 20, cooldownMs: 450, reloadMs: 1600 },
  plasma: { name: 'Plasma', damage: 20, magazine: 12, cooldownMs: 900, reloadMs: 2000 },
  blaster: { name: 'Energy Blaster', damage: 30, magazine: 8, cooldownMs: 1400, reloadMs: 2400 },
  precision: { name: 'Precision Beam', damage: 40, magazine: 5, cooldownMs: 2000, reloadMs: 2800 },
} as const
export type WeaponId = keyof typeof WEAPONS
export const WEAPON_IDS = Object.keys(WEAPONS) as [WeaponId, ...WeaponId[]]

export const RULES = {
  maxHp: 100,
  /** Avec le Plasma (20) : tête 40, corps 20, bras ou jambe 10. */
  zoneMultiplier: { head: 2, body: 1, limb: 0.5 },
  /** Délai avant de pouvoir tirer après un changement d'arme (sur place). */
  switchMs: 900,
  /** Sur place, un joueur déconnecté plus longtemps perd la partie. */
  reconnectMs: 30_000,
  /** La vidéo arrive avec du retard chez le tireur : on valide le tir contre les positions récentes. */
  lagWindowMs: 600,
  /** Au-delà de ce délai hors champ, le joueur perd des HP. */
  hideGraceMs: 4_000,
  hideDamage: 5,
  hideEveryMs: 1_000,
  /** Marge autour des zones de collision (fraction de l'image). */
  hitMargin: 0.015,
  /** Surface minimale de la silhouette pour être considéré visible. */
  minTargetArea: 0.01,
} as const

export const MODES = {
  duel: { name: 'One vs One', minPlayers: 2, maxPlayers: 2 },
  ffa: { name: 'Free For All', minPlayers: 2, maxPlayers: 4 },
  team: { name: 'Team Battle', minPlayers: 2, maxPlayers: 4 },
} as const
export type ModeId = keyof typeof MODES
export const MODE_IDS = Object.keys(MODES) as [ModeId, ...ModeId[]]

/**
 * Sur place : même lieu, chacun voit sa caméra arrière et le téléphone du tireur détecte la cible.
 * À distance : chacun chez soi, en vidéo, et le téléphone de la cible détecte sa propre position.
 */
export const PLACES = {
  onsite: { name: 'Sur place', modes: ['duel'], countdownMs: 15_000, matchMs: 300_000, hidePenalty: false },
  remote: { name: 'À distance', modes: ['duel', 'ffa', 'team'], countdownMs: 5_000, matchMs: 180_000, hidePenalty: true },
} as const satisfies Record<string, { modes: readonly ModeId[]; [key: string]: unknown }>
export type PlaceId = keyof typeof PLACES
export const PLACE_IDS = Object.keys(PLACES) as [PlaceId, ...PlaceId[]]

export type Slot = 'crosshair' | 'beam' | 'frame'
export interface Cosmetic {
  id: string
  slot: Slot
  name: string
  price: number
  color: string
  shape?: 'cross' | 'dot' | 'circle' | 'chevron'
}

// Uniquement cosmétique : aucun objet ne modifie les dégâts, la cadence ou la visée.
export const COSMETICS: Cosmetic[] = [
  { id: 'cross-default', slot: 'crosshair', name: 'Standard', price: 0, color: '#e9e6ff', shape: 'cross' },
  { id: 'cross-dot', slot: 'crosshair', name: 'Point net', price: 80, color: '#5ce1ff', shape: 'dot' },
  { id: 'cross-circle', slot: 'crosshair', name: 'Orbite', price: 150, color: '#c084ff', shape: 'circle' },
  { id: 'cross-chevron', slot: 'crosshair', name: 'Chevron', price: 220, color: '#ffd166', shape: 'chevron' },
  { id: 'beam-default', slot: 'beam', name: 'Violet néon', price: 0, color: '#a855f7' },
  { id: 'beam-blue', slot: 'beam', name: 'Bleu électrique', price: 100, color: '#38bdf8' },
  { id: 'beam-acid', slot: 'beam', name: 'Acide', price: 180, color: '#a3e635' },
  { id: 'beam-solar', slot: 'beam', name: 'Solaire', price: 260, color: '#fb923c' },
  { id: 'frame-default', slot: 'frame', name: 'Sobre', price: 0, color: '#4a4470' },
  { id: 'frame-violet', slot: 'frame', name: 'Aura violette', price: 120, color: '#a855f7' },
  { id: 'frame-ice', slot: 'frame', name: 'Givre', price: 200, color: '#7dd3fc' },
  { id: 'frame-gold', slot: 'frame', name: 'Or', price: 400, color: '#fbbf24' },
]
export const DEFAULT_ITEMS = COSMETICS.filter((c) => c.price === 0).map((c) => c.id)
export const AVATAR_COUNT = 8

export const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 50)) + 1

export function rewards(p: { damage: number; kills: number; won: boolean }) {
  return {
    xp: 20 + Math.round(p.damage / 4) + p.kills * 15 + (p.won ? 50 : 0),
    coins: 5 + p.kills * 5 + (p.won ? 15 : 0),
  }
}
