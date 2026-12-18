import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Reticle } from '../../components/Reticle'
import { VideoTile } from '../../components/VideoTile'
import type { Impact } from '../../components/VideoTile'
import { WeaponView } from '../../components/WeaponView'
import type { WeaponHandle } from '../../components/WeaponView'
import { socket } from '../../lib/socket'
import { sound } from '../../lib/sound'
import type { Fighter, HiddenHit, Member, RoomState, Shot, Tick } from '../../lib/types'
import { useCamera, useOwnPose } from '../../state/camera'
import { useMe, useSession } from '../../state/session'
import { CalloutBanner, FighterPlate, ReloadButton, TopBar, Visor, useCallouts, useCountdown, useShake } from './hud'
import { TEAMS } from './teams'

interface FeedLine {
  key: number
  text: string
}

let nextKey = 0

/** Mode à distance : on vise les adversaires dans leur vidéo. */
export function Arena({ room, tick, streams }: { room: RoomState; tick: Tick | null; streams: Record<string, MediaStream> }) {
  const user = useMe()
  const { catalog, cosmetic } = useSession()
  const camera = useCamera()
  const ownPose = useOwnPose()

  const [impacts, setImpacts] = useState<(Impact & { target: string })[]>([])
  const [feed, setFeed] = useState<FeedLine[]>([])
  const [hurt, setHurt] = useState(0)
  const [shot, setShot] = useState(0)
  const [hit, setHit] = useState<{ key: number; strong: boolean } | null>(null)
  const { callout, onShot: announceShot } = useCallouts(user.id)
  const root = useShake(hurt)

  const aim = useRef<HTMLDivElement>(null)
  const gun = useRef<WeaponHandle>(null)
  const pointer = useRef({ x: innerWidth / 2, y: innerHeight / 2, down: false })
  const nextFireAt = useRef(0)

  const fighter = tick?.fighters.find((f) => f.id === user.id)
  const live = useRef({ fighter, running: false })
  live.current = { fighter, running: tick?.startsInMs === 0 }

  const members = new Map(room.members.map((m) => [m.id, m]))
  const names = useRef(new Map<string, string>())
  for (const m of room.members) names.current.set(m.id, m.username)

  const draw = useCallback(() => {
    const { x, y } = pointer.current
    if (aim.current) aim.current.style.transform = `translate(${x}px, ${y}px)`
    gun.current?.aimAt((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2)
  }, [])

  const tryFire = useCallback(() => {
    const { fighter: f, running } = live.current
    if (!f || !running || f.hp === 0 || f.reloadInMs > 0 || performance.now() < nextFireAt.current) return
    const weapon = catalog.weapons[f.weapon]
    if (f.ammo === 0) {
      sound.empty()
      socket.emit('match:reload')
      nextFireAt.current = performance.now() + 400
      return
    }
    nextFireAt.current = performance.now() + weapon.cooldownMs

    const { x, y } = pointer.current
    let shot: { target: string | null; x: number; y: number } = { target: null, x: 0, y: 0 }
    for (const el of document.elementsFromPoint(x, y)) {
      const id = el instanceof HTMLElement ? el.dataset.frame : undefined
      if (!id) continue
      const r = el.getBoundingClientRect()
      shot = { target: id, x: (x - r.left) / r.width, y: (y - r.top) / r.height }
      break
    }
    socket.emit('match:fire', shot)

    sound.fire(f.weapon)
    gun.current?.fire()
    setShot((n) => n + 1)
  }, [catalog])

  const reload = useCallback(() => {
    const { fighter: f } = live.current
    if (!f || f.hp === 0 || f.reloadInMs > 0 || f.ammo === catalog.weapons[f.weapon].magazine) return
    sound.reload()
    socket.emit('match:reload')
  }, [catalog])

  // Tir continu tant que le bouton est enfoncé ; la cadence est bornée ici et imposée par le serveur.
  useEffect(() => {
    draw()
    let frame = requestAnimationFrame(function loop() {
      if (pointer.current.down) tryFire()
      frame = requestAnimationFrame(loop)
    })
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) reload()
    }
    const release = () => (pointer.current.down = false)
    const onResize = () => draw()
    addEventListener('keydown', onKey)
    addEventListener('pointerup', release)
    addEventListener('pointercancel', release)
    addEventListener('blur', release)
    addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('keydown', onKey)
      removeEventListener('pointerup', release)
      removeEventListener('pointercancel', release)
      removeEventListener('blur', release)
      removeEventListener('resize', onResize)
    }
  }, [draw, tryFire, reload])

  useEffect(() => {
    const later = new Set<ReturnType<typeof setTimeout>>()
    const expire = (ms: number, fn: () => void) => {
      const t = setTimeout(() => {
        later.delete(t)
        fn()
      }, ms)
      later.add(t)
    }
    const say = (text: string) => {
      const key = ++nextKey
      setFeed((list) => [...list.slice(-3), { key, text }])
      expire(4500, () => setFeed((list) => list.filter((l) => l.key !== key)))
    }
    const name = (id: string) => (id === user.id ? 'Vous' : (names.current.get(id) ?? 'Un joueur'))

    const onShot = (s: Shot) => {
      announceShot(s)
      if (s.target && s.x !== undefined && s.y !== undefined) {
        const key = ++nextKey
        const target = s.target
        const impact = {
          key,
          target,
          x: s.x,
          y: s.y,
          label: s.hit ? `-${s.damage}` : '×',
          color: s.zone === 'head' ? '#fbbf24' : s.hit ? '#ffffff' : '#a79fd0',
        }
        setImpacts((list) => [...list.slice(-12), impact])
        expire(700, () => setImpacts((list) => list.filter((i) => i.key !== key)))
      }
      if (s.hit && s.by === user.id) {
        const strong = s.zone === 'head'
        sound.hit(strong)
        gun.current?.impact(strong)
        setHit({ key: ++nextKey, strong })
      }
      if (s.hit && s.target === user.id) {
        sound.hurt()
        setHurt(++nextKey)
      }
      if (s.eliminated) say(s.target === user.id ? `${name(s.by)} vous a éliminé` : `${name(s.by)} ${s.by === user.id ? 'avez' : 'a'} éliminé ${name(s.target!)}`)
    }
    const onHidden = (h: HiddenHit) => {
      if (h.id === user.id) {
        sound.hurt()
        setHurt(++nextKey)
      }
      if (h.eliminated) say(h.id === user.id ? 'Vous êtes éliminé : hors champ trop longtemps' : `${name(h.id)} est éliminé : hors champ`)
    }
    socket.on('match:shot', onShot)
    socket.on('match:hidden', onHidden)
    return () => {
      socket.off('match:shot', onShot)
      socket.off('match:hidden', onHidden)
      later.forEach(clearTimeout)
    }
  }, [announceShot, user.id])

  const count = useCountdown(tick)

  // Premier affichage de l'arène : sur écran tactile, aucun mouvement ne placerait le viseur et l'arme.
  const visible = !!tick && !!fighter
  useEffect(() => {
    if (visible) draw()
  }, [visible, draw])

  if (!tick || !fighter) return <p className="grid min-h-dvh place-items-center text-mute">Le match se prépare…</p>

  const isTeam = room.mode === 'team'
  // Les adversaires d'abord : ce sont les cibles.
  const others = tick.fighters.filter((f) => f.id !== user.id).sort((a, b) => Number(a.team === fighter.team) - Number(b.team === fighter.team))
  const weapon = catalog.weapons[fighter.weapon]
  const beamColor = cosmetic(members.get(user.id)?.beam ?? user.equipped.beam).color
  const dead = fighter.hp === 0
  const hiddenFor = fighter.hiddenMs
  const grace = catalog.rules.hideGraceMs

  const onMove = (e: PointerEvent) => {
    pointer.current.x = e.clientX
    pointer.current.y = e.clientY
    draw()
  }
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return
    onMove(e)
    pointer.current.down = true
    // Tir immédiat : un clic très bref ne doit pas se perdre entre deux images.
    tryFire()
  }

  return (
    <div
      className="arena fixed inset-0 overflow-hidden bg-void"
      onPointerMove={onMove}
      onPointerDown={onDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={root} className={`grid size-full gap-1 portrait:pb-44 ${others.length === 1 ? '' : others.length === 2 ? 'grid-rows-2 landscape:grid-cols-2 landscape:grid-rows-1' : 'grid-rows-3 landscape:grid-cols-3 landscape:grid-rows-1'}`}>
        {others.map((f) => (
          <OpponentTile
            key={f.id}
            fighter={f}
            member={members.get(f.id)}
            username={names.current.get(f.id) ?? 'Joueur parti'}
            stream={streams[members.get(f.id)?.sessionId ?? ''] ?? null}
            cameraOn={members.get(f.id)?.cameraOn ?? false}
            ally={isTeam && f.team === fighter.team}
            teamColor={isTeam ? TEAMS[f.team].color : undefined}
            impacts={impacts.filter((i) => i.target === f.id)}
          />
        ))}
      </div>

      <WeaponView
        ref={gun}
        weapon={fighter.weapon}
        color={beamColor}
        ammo={fighter.ammo}
        magazine={weapon.magazine}
        reloadInMs={fighter.reloadInMs}
        reloadMs={weapon.reloadMs}
        visible={!dead && count === 0}
      />
      <Visor hp={fighter.hp} trigger={hurt} />

      <TopBar remainingMs={tick.remainingMs} dead={dead} facing="user" />

      <ul aria-live="polite" className="pointer-events-none absolute top-16 right-3 space-y-1.5 text-right">
        <AnimatePresence>
          {feed.map((l) => (
            <motion.li key={l.key} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
              <span className="inline-block rounded-md bg-black/75 px-3 py-1 font-semibold">{l.text}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      <div className="pointer-events-none absolute bottom-3 left-3 w-[min(17rem,44vw)]">
        <div className="mb-2 aspect-video overflow-hidden rounded-md ring-2 ring-line portrait:w-32">
          <VideoTile stream={camera.stream} mirrored pose={ownPose} impacts={impacts.filter((i) => i.target === user.id)} />
        </div>
        <FighterPlate name="Vous" label="Vos points de vie" hp={fighter.hp} avatar={user.avatar} frame={cosmetic(user.equipped.frame).color} />
      </div>

      {!dead && (
        <div className="absolute right-3 bottom-3 grid justify-items-end gap-2">
          <p className="font-display text-4xl leading-none font-bold tabular-nums [text-shadow:0_2px_6px_#000]" aria-label="Munitions">
            {fighter.reloadInMs > 0 ? '• • •' : fighter.ammo}
            <span className="text-xl text-mute"> / {weapon.magazine}</span>
          </p>
          <ReloadButton reloading={fighter.reloadInMs > 0} urgent={fighter.ammo === 0} onReload={reload} />
        </div>
      )}
      <CalloutBanner callout={callout} />

      {count! > 0 && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/45">
          <motion.p key={count} initial={{ scale: 1.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="font-display text-[10rem] leading-none font-bold">
            {count}
          </motion.p>
        </div>
      )}
      {!dead && count === 0 && hiddenFor > 1200 && (
        <div role="alert" className="pointer-events-none absolute inset-x-0 top-1/4 text-center">
          <p className="cut inline-block bg-danger px-7 py-3 font-display text-2xl font-bold text-void">
            {hiddenFor < grace ? `Revenez dans le champ : ${Math.ceil((grace - hiddenFor) / 1000)}` : `Hors champ : -${catalog.rules.hideDamage} HP par seconde`}
          </p>
        </div>
      )}
      {dead && (
        <div className="pointer-events-none absolute inset-x-0 top-1/4 text-center">
          <p className="cut inline-block bg-black/85 px-8 py-4 font-display text-3xl font-bold text-danger">
            Éliminé
            <span className="block text-lg font-semibold text-ink">Vous regardez la fin du match.</span>
          </p>
        </div>
      )}

      {!dead && (
        <div ref={aim} className="pointer-events-none absolute top-0 left-0">
          <div className="-translate-1/2">
            <Reticle item={cosmetic(user.equipped.crosshair)} shot={shot} cooldownMs={weapon.cooldownMs} hit={hit} size={140} />
          </div>
        </div>
      )}
    </div>
  )
}

function OpponentTile(props: {
  fighter: Fighter
  member?: Member
  username: string
  stream: MediaStream | null
  cameraOn: boolean
  ally: boolean
  teamColor?: string
  impacts: Impact[]
}) {
  const { fighter, member, username, stream, cameraOn, ally, teamColor, impacts } = props
  const { cosmetic } = useSession()
  const dead = fighter.hp === 0
  return (
    <div className={`relative min-h-0 min-w-0 ${dead ? 'opacity-40 grayscale' : ''}`}>
      <VideoTile
        stream={cameraOn ? stream : null}
        placeholder={cameraOn ? 'Connexion vidéo…' : 'Hors champ'}
        pose={ally ? null : fighter.pose}
        poseColor={teamColor ?? '#ff5470'}
        impacts={impacts}
        targetId={ally || dead ? undefined : fighter.id}
      />
      <FighterPlate
        className="pointer-events-none absolute top-18 left-3 w-[min(15rem,62%)]"
        name={ally ? `${username} (allié)` : username}
        label={`Points de vie de ${username}`}
        hp={fighter.hp}
        avatar={member?.avatar ?? 0}
        frame={member && cosmetic(member.frame).color}
        color={teamColor}
      />
    </div>
  )
}
