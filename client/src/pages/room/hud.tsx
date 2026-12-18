import { Camera, CameraOff, LogOut, RotateCw, Volume2, VolumeX } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { HpBar } from '../../components/HpBar'
import { clock } from '../../lib/api'
import type { Silhouette } from '../../lib/sight'
import { isMuted, setMuted, sound } from '../../lib/sound'
import type { Box, Shot, Tick } from '../../lib/types'
import { useCamera } from '../../state/camera'
import type { Facing } from '../../state/camera'

/** Caméra, chrono, son et sortie : communs aux deux modes. */
export function TopBar({ remainingMs, dead, facing }: { remainingMs: number; dead: boolean; facing: Facing }) {
  const camera = useCamera()
  const navigate = useNavigate()
  const [muted, setMutedState] = useState(isMuted)
  const urgent = remainingMs > 0 && remainingMs <= 30_000
  const icon = 'hud-glass pointer-events-auto grid size-11 place-items-center rounded-full'
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 grid grid-cols-[1fr_auto_1fr] items-start px-3 pt-[max(0.6rem,env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={camera.stream ? camera.stop : () => void camera.start({ facing })}
        className={`pointer-events-auto flex h-11 items-center gap-2 justify-self-start rounded-full px-3.5 font-semibold ${camera.stream ? 'bg-danger text-void' : 'bg-raised text-ink'}`}
      >
        {camera.stream ? <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-void motion-reduce:animate-none" /> : null}
        {camera.stream ? <CameraOff aria-hidden size={19} /> : <Camera aria-hidden size={19} />}
        <span className="max-sm:sr-only">{camera.stream ? 'Caméra active : couper' : 'Réactiver la caméra'}</span>
      </button>
      <p
        className={`hud-notch px-9 pb-2 font-display text-[1.7rem] leading-none font-bold tabular-nums ${urgent ? 'animate-pulse text-danger' : ''}`}
        aria-label="Temps restant"
      >
        {clock(remainingMs)}
      </p>
      <div className="flex gap-2 justify-self-end">
        <button
          type="button"
          aria-label={muted ? 'Activer le son' : 'Couper le son'}
          onClick={() => {
            setMuted(!muted)
            setMutedState(!muted)
          }}
          className={icon}
        >
          {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
        <button
          type="button"
          aria-label="Quitter"
          onClick={() => {
            if (dead || confirm('Quitter le match ? Vous serez compté comme éliminé.')) navigate('/jouer')
          }}
          className={icon}
        >
          <LogOut aria-hidden size={20} />
        </button>
      </div>
    </div>
  )
}

/** Plaque de joueur : avatar, nom et énergie. En miroir pour l'adversaire. */
export function FighterPlate(props: {
  name: string
  label: string
  hp: number
  avatar: number
  frame?: string
  color?: string
  mirrored?: boolean
  className?: string
}) {
  const { name, label, hp, avatar, frame, color, mirrored = false, className = '' } = props
  const last = useRef(hp)
  const [struck, setStruck] = useState(0)
  useEffect(() => {
    if (hp < last.current) setStruck((n) => n + 1)
    last.current = hp
  }, [hp])
  return (
    <div key={struck} className={`flex items-center gap-1 ${mirrored ? 'flex-row-reverse text-right' : ''} ${struck ? 'plate-struck' : ''} ${hp === 0 ? 'opacity-60 grayscale' : ''} ${className}`}>
      <span className="rounded-lg bg-void/70 p-0.5">
        <Avatar id={avatar} size={42} frame={frame} />
      </span>
      <div className={`min-w-0 flex-1 rounded-sm px-1.5 py-1 [text-shadow:0_1px_2px_#000] ${mirrored ? 'bg-linear-to-l' : 'bg-linear-to-r'} from-black/65 to-black/15`}>
        <p className={`mb-1 flex items-end justify-between gap-2 font-display leading-none font-bold ${mirrored ? 'flex-row-reverse' : ''}`}>
          <span className="truncate pb-px" style={{ color }}>
            {name}
          </span>
          <span className={`text-xl tabular-nums ${hp <= 30 ? 'text-danger' : ''}`}>{hp}</span>
        </p>
        <HpBar hp={hp} label={label} segmented mirrored={mirrored} />
      </div>
    </div>
  )
}

/** Secondes avant le départ, avec un signal sonore sur les cinq dernières. */
export function useCountdown(tick: Tick | null) {
  const count = tick ? Math.ceil(tick.startsInMs / 1000) : null
  const last = useRef<number | null>(null)
  useEffect(() => {
    if (count === null || count === last.current) return
    // Une arrivée en cours de match (reconnexion) ne rejoue pas le signal de départ.
    if (count <= 5 && (count > 0 || last.current !== null)) sound.countdown(count === 0)
    last.current = count
  }, [count])
  return count
}

// ---------- Dégâts reçus

/** Fissure en étoile, dessinée une fois pour toutes à partir d'un point d'impact. */
function crack(x: number, y: number, size: number, seed: number) {
  let s = seed
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647
  const rays = Array.from({ length: 11 }, (_, i) => {
    const angle = (i / 11) * Math.PI * 2 + random() * 0.45
    const length = size * (0.45 + random() * 0.75)
    let a = angle
    return Array.from({ length: 6 }, (_, k) => {
      a += (random() - 0.5) * 0.32
      const r = (length * (k + 1)) / 6
      return [x + Math.cos(a) * r, y + Math.sin(a) * r] as const
    })
  })
  const line = (points: (readonly [number, number])[]) => points.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`).join('L')
  return [
    ...rays.map((r) => `M${x} ${y}L${line(r)}`),
    ...[0, 1, 2].flatMap((ring) => rays.map((r, i) => (random() > 0.35 ? `M${line([r[ring], rays[(i + 1) % rays.length][ring]])}` : ''))),
  ].join('')
}

/**
 * Visière du casque : bord assombri, verre qui se fissure à 60, 35 et 15 HP, battement de cœur en dessous de 30.
 * `trigger` change à chaque coup reçu.
 */
export function Visor({ hp, trigger }: { hp: number; trigger: number }) {
  const cracks = useMemo(() => [crack(300, 70, 190, 7), crack(40, 400, 230, 41), crack(340, 620, 260, 99)], [])
  const broken = hp <= 0 ? 3 : hp <= 15 ? 3 : hp <= 35 ? 2 : hp <= 60 ? 1 : 0
  const critical = hp > 0 && hp <= 30
  const before = useRef(broken)
  useEffect(() => {
    if (broken > before.current) sound.crack()
    before.current = broken
  }, [broken])
  useEffect(() => {
    if (!critical) return
    const timer = setInterval(sound.heartbeat, 1000)
    return () => clearInterval(timer)
  }, [critical])
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <div className="visor absolute inset-0" />
      <svg viewBox="0 0 390 700" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" fill="none">
        {cracks.slice(0, broken).map((d) => (
          <g key={d} className="crack">
            <path d={d} stroke="#000" strokeWidth="2.6" opacity=".35" transform="translate(1 1.5)" />
            <path d={d} stroke="#fff" strokeWidth="1.1" opacity=".75" />
          </g>
        ))}
      </svg>
      {critical && <div className="critical absolute inset-0" />}
      {trigger > 0 && <div key={trigger} className="hurt absolute inset-0" />}
    </div>
  )
}

/** Secoue l'écran à chaque coup reçu. À poser sur le conteneur de l'arène. */
export function useShake(trigger: number) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!trigger || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    ref.current?.animate(
      [0, -11, 9, -7, 5, -2, 0].map((x, i) => ({ transform: `translate(${x}px, ${i % 2 ? 6 - i : i - 6}px) rotate(${x * 0.06}deg)` })),
      { duration: 340, easing: 'ease-out' },
    )
  }, [trigger])
  return ref
}

// ---------- Annonces

interface Callout {
  key: number
  text: string
  color: string
}

/** Annonces façon jeu d'arcade : tête, séries, élimination. */
export function useCallouts(userId: string) {
  const [callout, setCallout] = useState<Callout | null>(null)
  const streak = useRef(0)
  const first = useRef(true)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  const announce = useCallback((text: string, color: string) => {
    sound.callout()
    setCallout({ key: performance.now(), text, color })
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCallout(null), 1300)
  }, [])

  const onShot = useCallback(
    (s: Shot) => {
      const opening = s.hit && first.current
      if (s.hit) first.current = false
      if (s.by !== userId) return
      streak.current = s.hit ? streak.current + 1 : 0
      if (!s.hit) return
      if (s.eliminated) announce('Élimination !', 'var(--color-danger)')
      else if (s.zone === 'head') announce('En pleine tête !', 'var(--color-warn)')
      else if (streak.current >= 3) announce(`Série ×${streak.current}`, 'var(--color-electric)')
      else if (opening) announce('Premier touché !', 'var(--color-violet)')
    },
    [announce, userId],
  )
  return { callout, onShot }
}

export function CalloutBanner({ callout }: { callout: Callout | null }) {
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 top-[24%] grid place-items-center">
      <AnimatePresence mode="popLayout">
        {callout && (
          <motion.p
            key={callout.key}
            initial={{ scale: 2.1, opacity: 0, skewX: -10 }}
            animate={{ scale: 1, opacity: 1, skewX: -10 }}
            exit={{ scale: 0.92, opacity: 0, skewX: -10 }}
            transition={{ type: 'spring', stiffness: 620, damping: 26 }}
            className="callout px-4 text-center font-display text-[2.4rem] leading-tight font-bold"
            style={{ '--holo': callout.color } as CSSProperties}
          >
            {callout.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Montant qui s'envole à côté du viseur. */
export function DamagePop({ pop }: { pop: { key: number; text: string; color: string; big: boolean } | null }) {
  if (!pop) return null
  const side = pop.key % 2 ? 1 : -1
  return (
    <span
      key={pop.key}
      className={`damage-pop pointer-events-none absolute top-1/2 left-1/2 font-display font-bold ${pop.big ? 'text-6xl' : 'text-4xl'}`}
      style={{ color: pop.color, '--side': side } as CSSProperties}
    >
      {pop.text}
    </span>
  )
}

// ---------- Cible

/** Passe d'une position dans l'image caméra à une position à l'écran (vidéo recadrée au centre). */
function projector(video: HTMLVideoElement | null, w: number, h: number) {
  if (!video?.videoWidth) return null
  const scale = Math.max(w / video.videoWidth, h / video.videoHeight)
  return ([x0, y0, x1, y1]: Box) => ({
    left: w / 2 + (x0 - 0.5) * video.videoWidth * scale,
    top: h / 2 + (y0 - 0.5) * video.videoHeight * scale,
    width: (x1 - x0) * video.videoWidth * scale,
    height: (y1 - y0) * video.videoHeight * scale,
  })
}

/** Cadre qui épouse l'adversaire tant que le viseur est sur lui. */
export function TargetFrame({ video, box, name, hp, w, h }: { video: HTMLVideoElement | null; box: Box; name: string; hp: number; w: number; h: number }) {
  const raw = projector(video, w, h)?.(box)
  if (!raw) return null
  // Le cadre reste à l'écran même si la personne en dépasse (adversaire très proche).
  const pad = 14
  const left = Math.max(8, raw.left - pad)
  const top = Math.max(160, raw.top - pad)
  const rect = {
    left,
    top,
    width: Math.max(40, Math.min(w - 8, raw.left + raw.width + pad) - left),
    height: Math.max(40, Math.min(h - 8, raw.top + raw.height + pad) - top),
  }
  const corner = 'absolute size-6 border-danger'
  return (
    <motion.div
      initial={{ opacity: 0, scale: 1.25 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.16 }}
      className="pointer-events-none absolute transition-[left,top,width,height] duration-150 ease-linear"
      style={rect}
    >
      <i className={`${corner} top-0 left-0 border-t-3 border-l-3`} />
      <i className={`${corner} top-0 right-0 border-t-3 border-r-3`} />
      <i className={`${corner} bottom-0 left-0 border-b-3 border-l-3`} />
      <i className={`${corner} right-0 bottom-0 border-r-3 border-b-3`} />
      <span className="absolute bottom-full left-0 mb-1 bg-danger px-2 font-display text-sm font-bold whitespace-nowrap text-void">
        {name} · {hp} HP
      </span>
    </motion.div>
  )
}

/** Illumine un instant la forme exacte de la personne touchée. */
export function SilhouetteFlash({ video, flash, w, h }: { video: HTMLVideoElement | null; flash: { key: number; shape: Silhouette; color: string } | null; w: number; h: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    if (!el || !flash) return
    const { width, height, alpha } = flash.shape
    el.width = width
    el.height = height
    const g = el.getContext('2d', { willReadFrequently: true })!
    g.fillStyle = flash.color
    g.fillRect(0, 0, 1, 1)
    const [r, gr, b] = g.getImageData(0, 0, 1, 1).data
    const image = g.createImageData(width, height)
    for (let i = 0; i < alpha.length; i++) {
      // Le contour brille plus que l'intérieur.
      const x = i % width
      const inner = Math.min(alpha[i - 2] ?? 0, alpha[i + 2] ?? 0, alpha[i - width * 2] ?? 0, alpha[i + width * 2] ?? 0)
      const edge = x > 2 && x < width - 3 && alpha[i] > 110 && inner < 110
      image.data.set(edge ? [255, 255, 255, 255] : [r, gr, b, alpha[i] * 0.62], i * 4)
    }
    g.putImageData(image, 0, 0)
    const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' })
    return () => fade.cancel()
  }, [flash])
  const rect = flash && projector(video, w, h)?.(flash.shape.region)
  return rect ? (
    <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute max-w-none mix-blend-screen" style={rect} />
  ) : null
}

// ---------- Commandes

/** Bouton de tir : chaque trait autour est une munition. */
export function FireButton(props: { ammo: number; magazine: number; reloadInMs: number; reloadMs: number; shot: number; cooldownMs: number; onFire: () => void }) {
  const { ammo, magazine, reloadInMs, reloadMs, shot, cooldownMs, onFire } = props
  const reloading = reloadInMs > 0
  const loaded = reloading ? Math.floor((1 - reloadInMs / reloadMs) * magazine) : ammo
  return (
    <button
      type="button"
      aria-label="FIRE"
      // Au toucher, pas au relâchement : l'image analysée est celle de l'instant du tir.
      onPointerDown={onFire}
      className="fire-button group relative grid size-36 place-items-center rounded-full"
    >
      <svg viewBox="-72 -72 144 144" className="absolute inset-0 size-full" aria-hidden="true" fill="none">
        {Array.from({ length: magazine }, (_, i) => {
          const gap = magazine > 12 ? 5 : 8
          return (
            <circle
              key={i}
              r="66"
              pathLength="360"
              strokeWidth="7"
              strokeDasharray={`${360 / magazine - gap} 360`}
              transform={`rotate(${-90 + (i * 360) / magazine + gap / 2})`}
              stroke={reloading ? 'var(--color-warn)' : ammo <= Math.ceil(magazine / 4) ? 'var(--color-danger)' : 'var(--color-electric)'}
              opacity={i < loaded ? 1 : 0.2}
              className="transition-opacity duration-100"
            />
          )
        })}
        {shot > 0 && !reloading && (
          <circle key={shot} r="55" pathLength="100" strokeWidth="4" stroke="#fff" transform="rotate(-90)" className="reticle-cooldown" style={{ animationDuration: `${cooldownMs}ms` }} />
        )}
      </svg>
      <span className="fire-core grid size-[6.4rem] place-content-center rounded-full text-center font-display leading-none font-bold transition-transform group-active:scale-90">
        <span className="text-[1.7rem] tracking-wide">FIRE</span>
        <span className="mt-1 text-lg tabular-nums opacity-85" aria-label="Munitions">
          {reloading ? '• • •' : `${ammo}/${magazine}`}
        </span>
      </span>
    </button>
  )
}

export function ReloadButton({ reloading, urgent, onReload }: { reloading: boolean; urgent: boolean; onReload: () => void }) {
  return (
    <button
      type="button"
      onClick={onReload}
      className={`flex min-h-12 items-center gap-2 rounded-full px-4 font-display font-bold ${urgent && !reloading ? 'animate-bounce bg-danger text-void motion-reduce:animate-none' : 'hud-glass'}`}
    >
      <RotateCw aria-hidden size={19} className={reloading ? 'animate-spin text-warn' : ''} />
      {reloading ? 'Recharge…' : 'Recharger'}
    </button>
  )
}
