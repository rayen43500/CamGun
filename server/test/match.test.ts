import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PLACES, RULES, WEAPONS } from '../src/game/catalog.ts'
import type { ModeId, PlaceId, WeaponId } from '../src/game/catalog.ts'
import { Match, zoneAt } from '../src/game/match.ts'
import type { Pose } from '../src/game/match.ts'

const pose: Pose = { head: [0.4, 0.1, 0.6, 0.4], torso: [0.3, 0.45, 0.7, 1] }
const HEAD = [0.5, 0.25] as const
const BODY = [0.5, 0.7] as const
const T0 = 1_000_000

function setup(mode: ModeId = 'duel', weapon: WeaponId = 'plasma', teams = [0, 1], place: PlaceId = 'remote') {
  const match = new Match(mode, place, teams.map((team, i) => ({ id: `p${i}`, team, weapon })), T0)
  return { match, start: match.startsAt }
}

test('zones : tête, corps, et à côté', () => {
  assert.equal(zoneAt(pose, ...HEAD), 'head')
  assert.equal(zoneAt(pose, ...BODY), 'body')
  assert.equal(zoneAt(pose, 0.05, 0.05), null)
  // Le coin du rectangle de la tête est hors de l'ellipse.
  assert.equal(zoneAt(pose, 0.405, 0.105), null)
})

test('aucun tir pendant le compte à rebours', () => {
  const { match, start } = setup()
  match.pose('p1', pose, start - 10)
  assert.deepEqual(match.fire('p0', 'p1', ...BODY, start - 1), { ok: false, reason: 'not_running' })
})

test('dégâts corps, bonus tête, puis élimination et victoire', () => {
  const { match, start } = setup()
  const cd = WEAPONS.plasma.cooldownMs
  const shoot = (i: number, at: readonly [number, number]) => {
    const now = start + i * cd
    match.pose('p1', pose, now)
    return match.fire('p0', 'p1', ...at, now)
  }
  assert.deepEqual(shoot(0, BODY), { ok: true, hit: true, zone: 'body', damage: 20, hp: 80, eliminated: false })
  assert.deepEqual(shoot(1, HEAD), { ok: true, hit: true, zone: 'head', damage: 40, hp: 40, eliminated: false })
  shoot(2, BODY)
  // Les dégâts comptés s'arrêtent aux HP restants.
  assert.deepEqual(shoot(3, HEAD), { ok: true, hit: true, zone: 'head', damage: 20, hp: 0, eliminated: true })
  assert.equal(match.endReason, 'elimination')
  assert.equal(match.winningTeam(), 0)
  assert.equal(match.fighters.get('p0')!.damage, 100)
})

test('cadence et chargeur sont imposés par le serveur', () => {
  const { match, start } = setup('duel', 'precision')
  const { cooldownMs, reloadMs, magazine } = WEAPONS.precision
  let now = start
  assert.equal(match.fire('p0', null, 0.5, 0.5, now).ok, true)
  assert.deepEqual(match.fire('p0', null, 0.5, 0.5, now + 100), { ok: false, reason: 'cooldown' })
  for (let i = 1; i < magazine; i++) {
    now += cooldownMs
    match.pose('p1', pose, now)
    assert.equal(match.fire('p0', null, 0.5, 0.5, now).ok, true)
  }
  now += cooldownMs
  assert.deepEqual(match.fire('p0', null, 0.5, 0.5, now), { ok: false, reason: 'empty' })
  assert.equal(match.reload('p0', now), true)
  assert.deepEqual(match.fire('p0', null, 0.5, 0.5, now + 10), { ok: false, reason: 'reloading' })
  assert.equal(match.fire('p0', null, 0.5, 0.5, now + reloadMs).ok, true)
})

test('la tolérance de gigue ne permet pas de tirer plus vite', () => {
  const { match, start } = setup('duel', 'laser')
  let fired = 0
  for (let t = 0; t < 4_500; t += 10) if (match.fire('p0', null, 0.5, 0.5, start + t).ok) fired++
  assert.ok(fired <= 11, `${fired} tirs`)
})

test('un tir est validé contre la position récente, pas une position périmée', () => {
  const { match, start } = setup()
  match.pose('p1', pose, start)
  const r = match.fire('p0', 'p1', ...BODY, start + RULES.lagWindowMs)
  assert.equal(r.ok && r.hit, true)
  const later = start + RULES.lagWindowMs + 2_000
  const r2 = match.fire('p0', 'p1', ...BODY, later)
  assert.equal(r2.ok && r2.hit, false)
})

test('se cacher fait perdre des HP, même avec une silhouette minuscule', () => {
  const { match, start } = setup()
  const speck: Pose = { head: [0.5, 0.5, 0.51, 0.51], torso: null }
  for (let t = 0; t <= RULES.hideGraceMs + 2_500; t += 100) {
    match.pose('p0', pose, start + t)
    match.pose('p1', speck, start + t)
    match.tick(start + t)
  }
  assert.equal(match.fighters.get('p0')!.hp, 100)
  assert.equal(match.fighters.get('p1')!.hp, 85)
})

test('équipes : pas de tir allié, victoire de la dernière équipe en vie', () => {
  const { match, start } = setup('team', 'laser', [0, 0, 1, 1])
  assert.deepEqual(match.fire('p0', 'p1', ...BODY, start), { ok: false, reason: 'bad_target' })
  assert.deepEqual(match.fire('p0', 'inconnu', ...BODY, start), { ok: false, reason: 'bad_target' })
  match.forfeit('p2', start)
  assert.equal(match.endedAt, null)
  match.forfeit('p3', start)
  assert.equal(match.winningTeam(), 0)
})

test('fin au temps : égalité si HP identiques', () => {
  const { match } = setup()
  match.pose('p0', pose, match.endsAt)
  match.pose('p1', pose, match.endsAt)
  match.tick(match.endsAt)
  assert.equal(match.endReason, 'time')
  assert.equal(match.winningTeam(), null)
})

const onsite = (weapon: WeaponId = 'plasma') => setup('duel', weapon, [0, 1], 'onsite')

test('sur place : dégâts par zone annoncée, 40 / 20 / 10 au Plasma', () => {
  const { match, start } = onsite()
  const cd = WEAPONS.plasma.cooldownMs
  const damage = (['head', 'body', 'limb'] as const).map((zone, i) => {
    const r = match.tag('p0', 'p1', zone, start + i * cd)
    return r.ok && r.hit && r.damage
  })
  assert.deepEqual(damage, [40, 20, 10])
  assert.equal(match.fighters.get('p1')!.hp, 30)
})

test('sur place : un tir raté coûte une munition, la cadence reste imposée', () => {
  const { match, start } = onsite()
  assert.deepEqual(match.tag('p0', null, null, start), { ok: true, hit: false })
  assert.equal(match.fighters.get('p0')!.ammo, WEAPONS.plasma.magazine - 1)
  assert.deepEqual(match.tag('p0', 'p1', 'head', start + 100), { ok: false, reason: 'cooldown' })
  assert.deepEqual(match.tag('p0', 'p0', 'head', start + 5_000), { ok: false, reason: 'bad_target' })
})

test('sur place : se cacher ne coûte aucun HP', () => {
  const { match, start } = onsite()
  for (let t = 0; t <= 60_000; t += 500) assert.deepEqual(match.tick(start + t), [])
  assert.equal(match.fighters.get('p0')!.hp, 100)
})

test('les deux modes ne se mélangent pas', () => {
  const a = onsite()
  assert.deepEqual(a.match.fire('p0', 'p1', ...BODY, a.start), { ok: false, reason: 'bad_target' })
  const b = setup()
  assert.deepEqual(b.match.tag('p0', 'p1', 'head', b.start), { ok: false, reason: 'bad_target' })
  assert.equal(b.match.switchWeapon('p0', 'laser', b.start), false)
  assert.ok(PLACES.onsite.countdownMs > PLACES.remote.countdownMs)
})

test("changer d'arme garde les munitions et le délai dû", () => {
  const { match, start } = onsite('precision')
  match.tag('p0', 'p1', 'body', start)
  assert.equal(match.switchWeapon('p0', 'laser', start + 10), true)
  // Le Precision Beam impose 2 s : passer au laser ne les efface pas.
  assert.deepEqual(match.tag('p0', 'p1', 'body', start + RULES.switchMs + 10), { ok: false, reason: 'cooldown' })
  assert.equal(match.tag('p0', 'p1', 'body', start + WEAPONS.precision.cooldownMs).ok, true)
  match.switchWeapon('p0', 'precision', start + 10_000)
  assert.equal(match.fighters.get('p0')!.ammo, WEAPONS.precision.magazine - 1)
})
