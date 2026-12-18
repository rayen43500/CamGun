import { PLACES, RULES, WEAPONS } from './catalog.ts'
import type { ModeId, PlaceId, WeaponId } from './catalog.ts'

/** Rectangle normalisé (0..1) dans l'image brute de la caméra : [x0, y0, x1, y1]. */
export type Box = [number, number, number, number]
export interface Pose {
  head: Box | null
  torso: Box | null
}
export type Zone = 'head' | 'body' | 'limb'

export interface Fighter {
  id: string
  team: number
  weapon: WeaponId
  hp: number
  ammo: number
  /** Munitions restantes des armes rangées : changer d'arme ne recharge pas. */
  stowed: Map<WeaponId, number>
  nextFireAt: number
  reloadingUntil: number
  poses: { at: number; pose: Pose }[]
  lastVisibleAt: number
  nextHideDamageAt: number
  eliminatedAt: number | null
  shots: number
  hits: number
  headshots: number
  damage: number
  kills: number
}

export type FireResult =
  | { ok: false; reason: 'not_running' | 'dead' | 'cooldown' | 'reloading' | 'empty' | 'bad_target' | 'no_camera' }
  | { ok: true; hit: false }
  | { ok: true; hit: true; zone: Zone; damage: number; hp: number; eliminated: boolean }

export type HiddenEvent = { id: string; damage: number; hp: number; eliminated: boolean }

const area = (b: Box | null) => (b ? Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]) : 0)

export function isVisible(pose: Pose | null): pose is Pose {
  return !!pose && area(pose.head) + area(pose.torso) >= RULES.minTargetArea
}

export function zoneAt(pose: Pose, x: number, y: number): Zone | null {
  const m = RULES.hitMargin
  if (pose.head) {
    const [x0, y0, x1, y1] = pose.head
    const dx = (x - (x0 + x1) / 2) / ((x1 - x0) / 2 + m)
    const dy = (y - (y0 + y1) / 2) / ((y1 - y0) / 2 + m)
    if (dx * dx + dy * dy <= 1) return 'head'
  }
  if (pose.torso) {
    const [x0, y0, x1, y1] = pose.torso
    if (x >= x0 - m && x <= x1 + m && y >= y0 - m && y <= y1 + m) return 'body'
  }
  return null
}

/**
 * Moteur de combat autoritaire. Aucune E/S et aucune horloge interne :
 * l'appelant fournit `now`, ce qui rend les règles testables.
 */
export class Match {
  readonly mode: ModeId
  readonly place: PlaceId
  readonly startsAt: number
  readonly endsAt: number
  readonly fighters = new Map<string, Fighter>()
  endedAt: number | null = null
  endReason: 'elimination' | 'time' | null = null

  constructor(mode: ModeId, place: PlaceId, players: { id: string; team: number; weapon: WeaponId }[], now: number) {
    this.mode = mode
    this.place = place
    this.startsAt = now + PLACES[place].countdownMs
    this.endsAt = this.startsAt + PLACES[place].matchMs
    players.forEach((p, i) =>
      this.fighters.set(p.id, {
        id: p.id,
        weapon: p.weapon,
        // Hors mode équipe, chaque joueur est sa propre équipe.
        team: mode === 'team' ? p.team : i,
        hp: RULES.maxHp,
        ammo: WEAPONS[p.weapon].magazine,
        stowed: new Map(),
        nextFireAt: 0,
        reloadingUntil: 0,
        poses: [],
        lastVisibleAt: this.startsAt,
        nextHideDamageAt: 0,
        eliminatedAt: null,
        shots: 0,
        hits: 0,
        headshots: 0,
        damage: 0,
        kills: 0,
      }),
    )
  }

  isRunning(now: number) {
    return this.endedAt === null && now >= this.startsAt
  }

  pose(id: string, pose: Pose | null, now: number) {
    const f = this.fighters.get(id)
    if (!f || !isVisible(pose)) return
    f.lastVisibleAt = Math.max(f.lastVisibleAt, now)
    f.poses.push({ at: now, pose })
    while (f.poses[0].at < now - RULES.lagWindowMs) f.poses.shift()
  }

  currentPose(id: string, now: number): Pose | null {
    const last = this.fighters.get(id)?.poses.at(-1)
    return last && now - last.at <= RULES.lagWindowMs ? last.pose : null
  }

  reload(id: string, now: number) {
    const f = this.fighters.get(id)
    if (!f || f.eliminatedAt !== null || !this.isRunning(now)) return false
    this.settleReload(f, now)
    const w = WEAPONS[f.weapon]
    if (f.reloadingUntil || f.ammo === w.magazine) return false
    f.reloadingUntil = now + w.reloadMs
    return true
  }

  /** Sur place uniquement. Interrompt un rechargement en cours. */
  switchWeapon(id: string, weapon: WeaponId, now: number) {
    const f = this.fighters.get(id)
    if (!f || f.eliminatedAt !== null || this.place !== 'onsite' || !this.isRunning(now) || f.weapon === weapon) return false
    this.settleReload(f, now)
    f.reloadingUntil = 0
    f.stowed.set(f.weapon, f.ammo)
    f.weapon = weapon
    f.ammo = f.stowed.get(weapon) ?? WEAPONS[weapon].magazine
    // Le délai du tir précédent reste dû : pas de contournement en alternant deux armes.
    f.nextFireAt = Math.max(f.nextFireAt, now + RULES.switchMs)
    return true
  }

  /** À distance : le tireur vise un point de la vidéo, comparé aux positions envoyées par la cible. */
  fire(id: string, targetId: string | null, x: number, y: number, now: number): FireResult {
    if (this.place !== 'remote') return { ok: false, reason: 'bad_target' }
    return this.shoot(id, targetId, now, (target) => {
      for (let i = target.poses.length - 1; i >= 0; i--) {
        if (target.poses[i].at < now - RULES.lagWindowMs) break
        const zone = zoneAt(target.poses[i].pose, x, y)
        if (zone) return zone
      }
      return null
    })
  }

  /** Sur place : le téléphone du tireur a reconnu la cible et la zone ; le serveur arbitre le reste. */
  tag(id: string, targetId: string | null, zone: Zone | null, now: number): FireResult {
    if (this.place !== 'onsite') return { ok: false, reason: 'bad_target' }
    return this.shoot(id, targetId, now, () => zone)
  }

  private shoot(id: string, targetId: string | null, now: number, aim: (target: Fighter) => Zone | null): FireResult {
    const f = this.fighters.get(id)
    if (!f || !this.isRunning(now)) return { ok: false, reason: 'not_running' }
    if (f.eliminatedAt !== null) return { ok: false, reason: 'dead' }
    this.settleReload(f, now)
    if (f.reloadingUntil) return { ok: false, reason: 'reloading' }
    if (f.ammo <= 0) return { ok: false, reason: 'empty' }

    const w = WEAPONS[f.weapon]
    // 60 ms de tolérance à la gigue réseau, sans gain cumulé : le tir suivant part de l'échéance prévue.
    if (now < f.nextFireAt - 60) return { ok: false, reason: 'cooldown' }

    const target = targetId === null ? null : this.fighters.get(targetId)
    if (target === undefined || (target && target.team === f.team)) return { ok: false, reason: 'bad_target' }

    f.nextFireAt = Math.max(now, f.nextFireAt) + w.cooldownMs
    f.ammo--
    f.shots++
    if (!target || target.eliminatedAt !== null) return { ok: true, hit: false }

    const zone = aim(target)
    if (!zone) return { ok: true, hit: false }

    const damage = Math.min(target.hp, Math.round(w.damage * RULES.zoneMultiplier[zone]))
    target.hp -= damage
    f.hits++
    f.damage += damage
    if (zone === 'head') f.headshots++
    const eliminated = target.hp === 0
    if (eliminated) {
      f.kills++
      target.eliminatedAt = now
      this.checkEnd(now)
    }
    return { ok: true, hit: true, zone, damage, hp: target.hp, eliminated }
  }

  forfeit(id: string, now: number) {
    const f = this.fighters.get(id)
    if (!f || f.eliminatedAt !== null || this.endedAt !== null) return
    f.hp = 0
    f.eliminatedAt = now
    this.checkEnd(now)
  }

  tick(now: number): HiddenEvent[] {
    const events: HiddenEvent[] = []
    if (!this.isRunning(now)) return events
    for (const f of this.fighters.values()) {
      if (f.eliminatedAt !== null) continue
      this.settleReload(f, now)
      if (PLACES[this.place].hidePenalty && now - f.lastVisibleAt > RULES.hideGraceMs && now >= f.nextHideDamageAt) {
        f.nextHideDamageAt = now + RULES.hideEveryMs
        f.hp = Math.max(0, f.hp - RULES.hideDamage)
        const eliminated = f.hp === 0
        if (eliminated) f.eliminatedAt = now
        events.push({ id: f.id, damage: RULES.hideDamage, hp: f.hp, eliminated })
      }
    }
    this.checkEnd(now)
    if (this.endedAt === null && now >= this.endsAt) {
      this.endedAt = now
      this.endReason = 'time'
    }
    return events
  }

  /** Équipe gagnante, ou null en cas d'égalité. */
  winningTeam(): number | null {
    const hpByTeam = new Map<number, number>()
    for (const f of this.fighters.values()) hpByTeam.set(f.team, (hpByTeam.get(f.team) ?? 0) + f.hp)
    const ranked = [...hpByTeam].sort((a, b) => b[1] - a[1])
    if (!ranked.length || ranked[0][1] === 0 || ranked[0][1] === ranked[1]?.[1]) return null
    return ranked[0][0]
  }

  private settleReload(f: Fighter, now: number) {
    if (f.reloadingUntil && now >= f.reloadingUntil) {
      f.reloadingUntil = 0
      f.ammo = WEAPONS[f.weapon].magazine
    }
  }

  private checkEnd(now: number) {
    if (this.endedAt !== null) return
    const alive = new Set([...this.fighters.values()].filter((f) => f.eliminatedAt === null).map((f) => f.team))
    if (alive.size <= 1) {
      this.endedAt = now
      this.endReason = 'elimination'
    }
  }
}
