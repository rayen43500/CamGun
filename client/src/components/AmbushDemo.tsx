import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { FighterPlate } from '../pages/room/hud'
import { sound } from '../lib/sound'
import type { Zone } from '../lib/types'
import { useSession } from '../state/session'
import { Reticle } from './Reticle'
import { WeaponView } from './WeaponView'
import type { WeaponHandle } from './WeaponView'

/** Cachettes : position masquée et position à découvert, dans le dessin de 640 x 440. */
const SPOTS = [
  { hidden: { x: 318, y: 440, rotate: 0 }, out: { x: 318, y: 236, rotate: 0 } },
  { hidden: { x: -70, y: 238, rotate: 14 }, out: { x: 108, y: 238, rotate: 8 } },
  { hidden: { x: 590, y: 232, rotate: -6 }, out: { x: 478, y: 232, rotate: -13 } },
]
const MAGAZINE = 12
const DAMAGE: Record<Zone, number> = { head: 40, body: 20, limb: 10 }

interface Hit {
  key: number
  x: number
  y: number
  text: string
  color: string
}

/** Adversaire au téléphone, origine à la base du cou. */
function Opponent() {
  return (
    <g>
      <g data-zone="body">
        <path d="M-74 210C-78 70-60 14-20 2H20C60 14 78 70 74 210z" fill="#2b2550" />
        <path d="M-74 210C-78 70-60 14-20 2L-6 12C-34 40-44 96-42 210z" fill="#3a3270" />
        <path d="M-26 0C-30 26 30 26 26 0L18-14H-18z" fill="#1d1838" />
        <path d="M-8 22-12 70M8 22 11 62" stroke="#c084fc" strokeWidth="3" strokeLinecap="round" />
        <path d="M-38 120H38" stroke="#38bdf8" strokeWidth="3" opacity=".8" />
      </g>
      <g data-zone="head">
        <path d="M-37-44C-40-92-18-108 2-108S42-92 37-44C32-10 16 4 0 4S-32-10-37-44z" fill="#d99a78" />
        <path d="M-41-42C-52-100-26-120 4-120S52-98 41-44C38-66 34-76 22-82-2-72-22-74-32-80-38-70-40-58-41-42z" fill="#17102b" />
        <path d="M-40-58H40L36-36C22-30 12-32 4-42H-4C-12-32-22-30-36-36z" fill="#0b0817" />
        <path d="M-36-54H36L34-46H-34z" fill="#38bdf8" />
        <path d="M-10-12C-4-8 6-8 12-13" fill="none" stroke="#7d4636" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M-42-60H-34V-30H-42zM34-60H42V-30H34z" fill="#a855f7" />
      </g>
      <g data-zone="limb">
        <path d="M60 150C76 116 70 76 50 52L30 66C46 90 46 118 36 144z" fill="#4a408c" />
        <path d="M50 54C46 38 26 36 22 48L30 68z" fill="#d99a78" />
        <rect x="8" y="22" width="30" height="50" rx="5" fill="#0b0817" transform="rotate(-8 23 47)" />
        <circle cx="30" cy="33" r="4" fill="#ff5470" />
      </g>
    </g>
  )
}

/** Démonstration jouable de la page d'accueil : l'adversaire sort de ses cachettes, il faut être rapide. */
export function AmbushDemo() {
  const { cosmetic } = useSession()
  const root = useRef<HTMLDivElement>(null)
  const aim = useRef<HTMLDivElement>(null)
  const gun = useRef<WeaponHandle>(null)
  const [hp, setHp] = useState(100)
  const [spot, setSpot] = useState(0)
  const [out, setOut] = useState(true)
  const [ammo, setAmmo] = useState(MAGAZINE)
  const [reloading, setReloading] = useState(false)
  const [zone, setZone] = useState<Zone>()
  const [shot, setShot] = useState(0)
  const [hit, setHit] = useState<{ key: number; strong: boolean } | null>(null)
  const [hits, setHits] = useState<Hit[]>([])
  const nextFireAt = useRef(0)
  const dead = hp === 0

  useEffect(() => {
    if (dead) {
      const t = setTimeout(() => {
        setHp(100)
        setOut(false)
      }, 1500)
      return () => clearTimeout(t)
    }
    const t = setTimeout(
      () => {
        if (!out) setSpot((s) => (s + 1 + Math.floor(Math.random() * 2)) % SPOTS.length)
        setOut(!out)
      },
      out ? 2100 : 650,
    )
    return () => clearTimeout(t)
  }, [out, dead])

  useEffect(() => {
    if (ammo > 0) return
    sound.reload()
    setReloading(true)
    const t = setTimeout(() => {
      sound.loaded()
      setReloading(false)
      setAmmo(MAGAZINE)
    }, 1400)
    return () => clearTimeout(t)
  }, [ammo])

  const track = (e: PointerEvent) => {
    const r = root.current!.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    aim.current!.style.transform = `translate(${x}px, ${y}px)`
    gun.current?.aimAt((x / r.width) * 2 - 1, 1 - (y / r.height) * 2)
    const under = (e.target as Element).closest('[data-zone]')?.getAttribute('data-zone') as Zone | undefined
    setZone(dead ? undefined : (under ?? undefined))
    return { x, y, under }
  }
  const fire = (e: PointerEvent) => {
    const { x, y, under } = track(e)
    const now = performance.now()
    if (dead || reloading || ammo === 0 || now < nextFireAt.current) return
    nextFireAt.current = now + 300
    gun.current?.fire()
    sound.fire('plasma')
    setShot((n) => n + 1)
    setAmmo((n) => n - 1)
    if (under) {
      const strong = under === 'head'
      sound.hit(strong)
      gun.current?.impact(strong)
      setHit({ key: now, strong })
      setHp((v) => Math.max(0, v - DAMAGE[under]))
    }
    const label = { key: now, x, y, text: under ? `-${DAMAGE[under]}` : 'Raté', color: under === 'head' ? '#ffd166' : under ? '#fff' : '#aca4d6' }
    setHits((list) => [...list.slice(-5), label])
  }

  const place = SPOTS[spot]
  return (
    <div
      ref={root}
      onPointerMove={track}
      onPointerDown={fire}
      className="panel relative aspect-[4/5] w-full cursor-none touch-manipulation overflow-hidden select-none sm:aspect-[16/11]"
    >
      <svg viewBox="0 0 640 440" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden="true">
        <defs>
          <linearGradient id="wall" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2c1f66" />
            <stop offset=".55" stopColor="#191340" />
            <stop offset="1" stopColor="#10265a" />
          </linearGradient>
          <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1d1745" />
            <stop offset="1" stopColor="#080616" />
          </linearGradient>
          <radialGradient id="lamp">
            <stop offset="0" stopColor="#c084fc" stopOpacity=".75" />
            <stop offset="1" stopColor="#c084fc" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d="M0 0h640v340H0z" fill="url(#wall)" />
        <path d="M0 340h640v100H0z" fill="url(#floor)" />
        {/* Ruban lumineux au plafond et fenêtre sur la ville */}
        <path d="M0 22H640" stroke="#a855f7" strokeWidth="5" />
        <path d="M0 22H640" stroke="#a855f7" strokeWidth="26" opacity=".22" />
        <path d="M232 70h150v120H232z" fill="#071538" />
        <path d="M238 190v-46h18v-22h20v34h14v-52h22v66h14v-40h20v28h16v-18h14v50z" fill="#10306b" />
        <path d="M262 132v4M268 146v4M298 116v4M304 130v4M336 152v4M342 162v4M366 154v4" stroke="#fbbf24" strokeWidth="3" />
        <path d="M232 70h150v120H232zM307 70v120M232 130h150" fill="none" stroke="#443684" strokeWidth="7" />
        {/* Encadrement de porte, pièce sombre derrière */}
        <path d="M52 96H168V372H52z" fill="#06040f" />
        <motion.g initial={false} animate={spot === 1 && out ? SPOTS[1].out : SPOTS[1].hidden} transition={{ type: 'spring', stiffness: 260, damping: 24 }} style={{ visibility: spot === 1 ? 'visible' : 'hidden' }}>
          <g opacity={dead ? 0.3 : 1}>
            <Opponent />
          </g>
        </motion.g>
        <path d="M0 60h52v320H0z" fill="#221a55" />
        <path d="M44 88H176V372M44 88V372" fill="none" stroke="#5a48b0" strokeWidth="12" />
        {spot !== 1 && (
          <motion.g key={spot} initial={place.hidden} animate={out ? place.out : place.hidden} transition={{ type: 'spring', stiffness: 260, damping: 24 }}>
            <g opacity={dead ? 0.3 : 1}>
              <Opponent />
            </g>
          </motion.g>
        )}
        {/* Armoire */}
        <path d="M520 76h120v304H520z" fill="#30256e" />
        <path d="M520 76h12v304h-12z" fill="#46389a" />
        <path d="M586 76v304" stroke="#1a1340" strokeWidth="4" />
        <path d="M576 214v30M596 214v30" stroke="#38bdf8" strokeWidth="5" strokeLinecap="round" />
        {/* Canapé */}
        <path d="M196 300c0-20 12-30 32-30h186c20 0 32 10 32 30v66H196z" fill="#4c3aa6" />
        <path d="M196 300c0-20 12-30 32-30h186c20 0 32 10 32 30v8H196z" fill="#6a54cf" />
        <path d="M172 320c0-14 8-22 22-22s22 8 22 22v78h-44zM426 320c0-14 8-22 22-22s22 8 22 22v78h-44z" fill="#5a46bd" />
        <path d="M212 340h218v58H212z" fill="#3d2e8a" />
        <path d="M321 342v54" stroke="#2c2068" strokeWidth="4" />
        <circle cx="500" cy="330" r="70" fill="url(#lamp)" />
        <path d="M494 396h14l-4-58h-6z" fill="#0b0817" />
        <circle cx="501" cy="326" r="15" fill="#e9d5ff" />
      </svg>

      <WeaponView ref={gun} weapon="plasma" color={cosmetic('beam-default').color} ammo={ammo} magazine={MAGAZINE} reloadInMs={reloading ? 1400 : 0} reloadMs={1400} visible />
      <div className="visor pointer-events-none absolute inset-0" />
      <FighterPlate className="pointer-events-none absolute top-4 left-4 w-56" name={dead ? 'Éliminé !' : 'Adversaire'} label="Points de vie de l'adversaire" hp={hp} avatar={1} />
      {hits.map((h) => (
        <span key={h.key} className="impact pointer-events-none absolute font-display text-3xl font-bold [text-shadow:0_2px_3px_#000]" style={{ left: h.x, top: h.y, color: h.color }}>
          {h.text}
        </span>
      ))}
      <div ref={aim} className="pointer-events-none absolute top-0 left-0 [transform:translate(50cqw,40cqh)]">
        <div className="-translate-1/2">
          <Reticle item={cosmetic('cross-default')} zone={zone} shot={shot} cooldownMs={300} hit={hit} size={130} />
        </div>
      </div>
    </div>
  )
}
