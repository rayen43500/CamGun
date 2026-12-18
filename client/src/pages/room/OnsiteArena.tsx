import { Camera } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Avatar } from '../../components/Avatar'
import { Reticle } from '../../components/Reticle'
import { WeaponArt } from '../../components/WeaponArt'
import { WeaponView } from '../../components/WeaponView'
import type { WeaponHandle } from '../../components/WeaponView'
import { Button, ErrorText } from '../../components/ui'
import { useSight } from '../../hooks/useSight'
import { useWakeLock } from '../../hooks/useWakeLock'
import type { Look, Silhouette } from '../../lib/sight'
import { socket } from '../../lib/socket'
import { sound } from '../../lib/sound'
import type { Member, RoomState, Shot, Tick, WeaponId } from '../../lib/types'
import { useCamera } from '../../state/camera'
import { useMe, useSession } from '../../state/session'
import { SafetyRules } from './SafetyRules'
import {
  CalloutBanner,
  DamagePop,
  FighterPlate,
  FireButton,
  ReloadButton,
  SilhouetteFlash,
  TargetFrame,
  TopBar,
  Visor,
  useCallouts,
  useCountdown,
  useShake,
} from './hud'

let nextKey = 0

/** Sans effet sur iPhone : Safari ne propose pas la vibration. Le flash et le son prennent le relais. */
const buzz = (pattern: number | number[]) => navigator.vibrate?.(pattern)

function useViewport() {
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight })
  useEffect(() => {
    const update = () => setSize({ w: innerWidth, h: innerHeight })
    addEventListener('resize', update)
    return () => removeEventListener('resize', update)
  }, [])
  return size
}

/**
 * Annonce un tir au serveur. Le temps d'analyse varie d'un tir à l'autre : un tir parti à la bonne
 * cadence peut arriver un peu trop tôt après le précédent. On le représente alors, sans le perdre.
 */
function sendShot(shot: { target: string | null; zone: string | null }, attempts = 3) {
  socket.emit('match:tag', shot, (reply: { shot?: { ok: boolean; reason?: string } }) => {
    if (reply.shot?.reason === 'cooldown' && attempts > 1) setTimeout(() => sendShot(shot, attempts - 1), 70)
  })
}

/** Mode sur place : caméra arrière en plein écran, viseur fixe au centre, on vise en bougeant le téléphone. */
export function OnsiteArena({ room, tick }: { room: RoomState; tick: Tick | null }) {
  const user = useMe()
  const { catalog, cosmetic } = useSession()
  const camera = useCamera()
  const { video, status, aim, shoot } = useSight(camera.stream)
  const count = useCountdown(tick)
  const { w, h } = useViewport()
  const { callout, onShot: announceShot } = useCallouts(user.id)
  useWakeLock()

  const gun = useRef<WeaponHandle>(null)
  const nextFireAt = useRef(0)
  const [shot, setShot] = useState(0)
  const [hit, setHit] = useState<{ key: number; strong: boolean } | null>(null)
  const [pop, setPop] = useState<{ key: number; text: string; color: string; big: boolean } | null>(null)
  const [flash, setFlash] = useState<{ key: number; shape: Silhouette; color: string } | null>(null)
  const [hurt, setHurt] = useState(0)
  const root = useShake(hurt)

  const fighter = tick?.fighters.find((f) => f.id === user.id)
  const opponent = tick?.fighters.find((f) => f.id !== user.id)
  const me = room.members.find((m) => m.id === user.id)
  const rival = room.members.find((m) => m.id === opponent?.id)
  const beamColor = cosmetic(me?.beam ?? user.equipped.beam).color
  const live = useRef({ fighter, opponentId: opponent?.id, running: false, beamColor })
  live.current = { fighter, opponentId: opponent?.id, running: tick?.startsInMs === 0, beamColor }

  const reload = useCallback(() => {
    const { fighter: f, running } = live.current
    if (!f || !running || f.hp === 0 || f.reloadInMs > 0 || f.ammo === catalog.weapons[f.weapon].magazine) return
    sound.reload()
    buzz(15)
    socket.emit('match:reload')
  }, [catalog])

  const fire = useCallback(async () => {
    const { fighter: f, opponentId, running } = live.current
    const now = performance.now()
    if (!f || !opponentId || !running || f.hp === 0 || f.reloadInMs > 0 || now < nextFireAt.current) return
    if (status !== 'ready' || !camera.stream) return
    if (f.ammo === 0) {
      sound.empty()
      reload()
      return
    }
    nextFireAt.current = now + catalog.weapons[f.weapon].cooldownMs
    // L'image est figée maintenant ; l'arme réagit sans attendre le résultat de l'analyse.
    const verdict = shoot().catch((): Look => ({ kind: 'doubt' }))
    gun.current?.fire()
    sound.fire(f.weapon)
    buzz(20)
    setShot((n) => n + 1)

    const seen = await verdict
    if (seen.kind === 'doubt') {
      // Dans le doute, rien n'est envoyé : ni dégât, ni munition perdue.
      setPop({ key: ++nextKey, text: 'Incertain', color: 'var(--color-warn)', big: false })
      return
    }
    // À deux joueurs, la personne sous le viseur est forcément l'adversaire.
    sendShot(seen.kind === 'hit' ? { target: opponentId, zone: seen.zone } : { target: null, zone: null })
    if (seen.kind === 'none') setPop({ key: ++nextKey, text: 'Raté', color: 'var(--color-mute)', big: false })
    else if (seen.silhouette) {
      setFlash({ key: ++nextKey, shape: seen.silhouette, color: seen.zone === 'head' ? '#ffd166' : live.current.beamColor })
    }
  }, [camera.stream, catalog, reload, shoot, status])

  const switchWeapon = (weapon: WeaponId) => {
    if (!fighter || fighter.weapon === weapon || fighter.hp === 0 || count !== 0) return
    sound.swap()
    buzz(15)
    nextFireAt.current = Math.max(nextFireAt.current, performance.now() + catalog.rules.switchMs)
    socket.emit('match:weapon', { weapon })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey) return
      if (e.code === 'Space') {
        e.preventDefault()
        void fire()
      } else if (e.key.toLowerCase() === 'r') reload()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [fire, reload])

  useEffect(() => {
    const onShot = (s: Shot) => {
      announceShot(s)
      if (!s.hit || !s.zone) return
      if (s.by === user.id) {
        const strong = s.zone === 'head'
        sound.hit(strong)
        buzz(strong ? [30, 30, 60] : 40)
        gun.current?.impact(strong)
        setHit({ key: ++nextKey, strong })
        setPop({ key: ++nextKey, text: `-${s.damage}`, color: strong ? '#ffd166' : '#fff', big: strong })
      } else if (s.target === user.id) {
        sound.hurt()
        setHurt((n) => n + 1)
        buzz(s.eliminated ? 600 : [140, 60, 140])
      }
    }
    socket.on('match:shot', onShot)
    return () => void socket.off('match:shot', onShot)
  }, [announceShot, user.id])

  const locked = aim.kind === 'hit'
  const armed = count === 0 && !!fighter && fighter.hp > 0
  useEffect(() => {
    if (locked && armed) sound.lock()
  }, [locked, armed])

  const reloading = (fighter?.reloadInMs ?? 0) > 0
  const wasReloading = useRef(false)
  useEffect(() => {
    if (wasReloading.current && !reloading && armed) sound.loaded()
    wasReloading.current = reloading
  }, [reloading, armed])

  const weapon = fighter && catalog.weapons[fighter.weapon]
  const dead = fighter?.hp === 0

  return (
    <div className="fixed inset-0 touch-none overflow-hidden overscroll-none bg-black select-none" onContextMenu={(e) => e.preventDefault()}>
      <div ref={root} className="absolute inset-0">
        {/* Recadrage centré : le milieu de l'écran reste exactement le milieu de l'image analysée. */}
        <video ref={video} muted playsInline autoPlay hidden={!camera.stream} className={`size-full object-cover ${dead ? 'grayscale' : ''}`} />
        {!camera.stream && <div className="arena-void absolute inset-0" />}

        {tick && fighter && opponent && weapon && (
          <>
            <SilhouetteFlash video={video.current} flash={flash} w={w} h={h} />
            {armed && locked && <TargetFrame video={video.current} box={aim.box} name={rival?.username ?? 'Adversaire'} hp={opponent.hp} w={w} h={h} />}
            <WeaponView
              ref={gun}
              weapon={fighter.weapon}
              color={beamColor}
              ammo={fighter.ammo}
              magazine={weapon.magazine}
              reloadInMs={fighter.reloadInMs}
              reloadMs={weapon.reloadMs}
              visible={armed && !!camera.stream}
            />
            <Visor hp={fighter.hp} trigger={hurt} />
          </>
        )}
      </div>

      {tick && fighter && opponent && weapon ? (
        <>
          {armed && camera.stream && (
            <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-1/2" data-aim={aim.kind}>
              <Reticle
                item={cosmetic(user.equipped.crosshair)}
                zone={locked ? aim.zone : undefined}
                doubt={aim.kind === 'doubt'}
                shot={shot}
                cooldownMs={weapon.cooldownMs}
                hit={hit}
              />
            </div>
          )}
          {armed && <DamagePop pop={pop} />}

          {count === 0 && (
            <div className="pointer-events-none absolute inset-x-3 top-[calc(env(safe-area-inset-top)+4.4rem)] mx-auto grid max-w-3xl grid-cols-2 gap-4">
              <FighterPlate name="Vous" label="Vos points de vie" hp={fighter.hp} avatar={user.avatar} frame={cosmetic(user.equipped.frame).color} />
              <FighterPlate
                mirrored
                name={rival?.username ?? 'Adversaire'}
                label={`Points de vie de ${rival?.username ?? 'l’adversaire'}`}
                hp={opponent.hp}
                avatar={rival?.avatar ?? 0}
                frame={rival && cosmetic(rival.frame).color}
              />
            </div>
          )}

          {armed && (
            <>
              <div className="absolute right-3 bottom-[max(1rem,env(safe-area-inset-bottom))] flex flex-col items-center gap-3">
                <ReloadButton reloading={reloading} urgent={fighter.ammo === 0} onReload={reload} />
                <FireButton
                  ammo={fighter.ammo}
                  magazine={weapon.magazine}
                  reloadInMs={fighter.reloadInMs}
                  reloadMs={weapon.reloadMs}
                  shot={shot}
                  cooldownMs={weapon.cooldownMs}
                  onFire={() => void fire()}
                />
              </div>
              <div role="group" aria-label="Changer d’arme" className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-3 grid gap-1.5">
                {(Object.keys(catalog.weapons) as WeaponId[]).map((id) => {
                  const active = fighter.weapon === id
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={catalog.weapons[id].name}
                      aria-pressed={active}
                      onClick={() => switchWeapon(id)}
                      className={`weapon-slot relative h-11 overflow-hidden transition-[width] duration-200 ${active ? 'is-active w-27' : 'w-22'}`}
                    >
                      <WeaponArt weapon={id} color={beamColor} className="absolute inset-y-0.5 left-1/2 h-10 -translate-x-1/2" />
                    </button>
                  )
                })}
              </div>
            </>
          )}

          <CalloutBanner callout={callout} />
          {count! > 0 && me && <Briefing room={room} me={me} rival={rival} count={count!} />}
          {dead && (
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <p className="callout font-display text-6xl font-bold [--holo:var(--color-danger)]">Éliminé</p>
            </div>
          )}

          {armed && status === 'error' && <Banner>La détection s’est arrêtée. Rechargez la page pour reprendre le match.</Banner>}
          {!dead && rival && !rival.sessionId && (
            <Banner>
              {rival.username} est déconnecté. Sans retour dans les {catalog.rules.reconnectMs / 1000} secondes, la partie est à vous.
            </Banner>
          )}
        </>
      ) : (
        <p className="absolute inset-x-0 bottom-1/4 text-center">Le match se prépare…</p>
      )}

      {!camera.stream && !dead && (
        <div className="absolute inset-0 grid place-content-center justify-items-center gap-4 p-8 text-center">
          <p className="text-lg">Caméra coupée. Vous ne pouvez pas tirer.</p>
          <Button onClick={() => void camera.start({ facing: 'environment' })} disabled={camera.starting}>
            <Camera aria-hidden size={18} /> {camera.starting ? 'Ouverture…' : 'Activer la caméra'}
          </Button>
          <ErrorText>{camera.error}</ErrorText>
        </div>
      )}
      <TopBar remainingMs={tick?.remainingMs ?? 0} dead={dead} facing="environment" />
    </div>
  )
}

/** Présentation des joueurs, puis rappel des consignes pendant que chacun se cache. */
function Briefing({ room, me, rival, count }: { room: RoomState; me: Member; rival?: Member; count: number }) {
  const { catalog, cosmetic } = useSession()
  const side = (member: Member, from: number) => (
    <motion.div
      initial={{ x: from, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 220, damping: 24 }}
      className="grid min-w-0 justify-items-center gap-2"
    >
      <Avatar id={member.avatar} size={76} frame={cosmetic(member.frame).color} />
      <span className="max-w-full truncate font-display text-lg font-bold">{member.username}</span>
    </motion.div>
  )
  return (
    <div className="briefing pointer-events-none absolute inset-0 grid content-center items-center justify-items-center gap-x-12 gap-y-6 px-6 pt-16 landscape:grid-cols-[auto_minmax(0,24rem)] landscape:justify-center">
      <div className="grid justify-items-center gap-5 landscape:gap-2">
        {rival && (
          <div className="grid w-72 grid-cols-[1fr_auto_1fr] items-center gap-3 landscape:hidden">
            {side(me, -90)}
            <motion.span
              initial={{ scale: 3, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.15, type: 'spring', stiffness: 400, damping: 18 }}
              className="font-display text-4xl font-bold text-violet"
            >
              VS
            </motion.span>
            {side(rival, 90)}
          </div>
        )}
        <div className="relative grid size-44 place-items-center">
          <svg viewBox="-50 -50 100 100" className="absolute inset-0 size-full -rotate-90" fill="none" aria-hidden="true">
            <circle r="45" stroke="var(--color-line)" strokeWidth="5" />
            <circle
              r="45"
              pathLength="100"
              stroke="var(--color-electric)"
              strokeWidth="5"
              strokeDasharray={`${(count * 1000 * 100) / catalog.places.onsite.countdownMs} 100`}
              className="transition-[stroke-dasharray] duration-1000 ease-linear"
            />
          </svg>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={count}
              initial={{ scale: 1.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="font-display text-7xl font-bold tabular-nums"
            >
              {count}
            </motion.span>
          </AnimatePresence>
        </div>
        <p className="callout font-display text-4xl font-bold [--holo:var(--color-electric)]">Cachez-vous !</p>
      </div>
      <div className="max-w-sm text-left">
        <SafetyRules room={room} />
      </div>
    </div>
  )
}

function Banner({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="pointer-events-none absolute inset-x-4 top-36 mx-auto max-w-md rounded-md bg-warn p-3 text-center font-semibold text-void">
      {children}
    </p>
  )
}
