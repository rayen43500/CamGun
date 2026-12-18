import type { CSSProperties, ReactNode } from 'react'
import type { Cosmetic, Zone } from '../lib/types'

type Shape = NonNullable<Cosmetic['shape']>

/** Branches du viseur : --spread les écarte au tir, puis elles se resserrent. */
const arms = (path: string, turns = [0, 90, 180, 270]) =>
  turns.map((turn) => (
    <g key={turn} transform={`rotate(${turn})`}>
      <path className="reticle-arm" d={path} />
    </g>
  ))

const SHAPES: Record<Shape, ReactNode> = {
  cross: (
    <>
      {arms('M-1.6-11H1.6L1-27H-1z')}
      <path d="M-5 33H5M-3.5 39H3.5M-2 45H2" fill="none" strokeWidth="1.4" opacity=".7" />
      <circle r="1.9" />
    </>
  ),
  dot: (
    <>
      <circle r="4.2" />
      <circle r="9" opacity=".18" />
      <g fill="none" strokeWidth="1.5">
        <path d="M-25-9A26.6 26.6 0 0 1-9-25M9-25A26.6 26.6 0 0 1 25-9M25 9A26.6 26.6 0 0 1 9 25M-9 25A26.6 26.6 0 0 1-25 9" />
      </g>
      {arms('M-.8-28H.8V-34H-.8z')}
    </>
  ),
  circle: (
    <>
      <circle r="23" fill="none" strokeWidth="2.4" />
      <circle r="27" fill="none" strokeWidth="1" strokeDasharray="2 5" opacity=".8" />
      {arms('M-1.4-16H1.4V-32H-1.4z')}
      <circle r="1.9" />
    </>
  ),
  chevron: (
    <>
      <path d="M0-1 13 15 9.4 17.6 0 6-9.4 17.6-13 15z" />
      <g fill="none" strokeWidth="1.5">
        <path d="M0 20V46M-7 26H7M-5 34H5M-3 42H3M-34 0H-20M20 0H34" />
        <path d="M-27-4V4M27-4V4" opacity=".7" />
      </g>
      {arms('M-.9-18H.9V-32H-.9z', [0])}
    </>
  ),
}

/** Motif seul, pour la boutique et les aperçus. */
export function Crosshair({ item, size = 56 }: { item: Cosmetic; size?: number }) {
  return (
    <svg viewBox="-48 -48 96 96" width={size} height={size} aria-hidden="true" fill={item.color} stroke={item.color} strokeWidth="0" className="holo" style={{ '--holo': item.color } as CSSProperties}>
      {SHAPES[item.shape ?? 'cross']}
    </svg>
  )
}

const ZONES: Record<Zone, string> = { head: 'TÊTE ×2', body: 'CORPS', limb: 'MEMBRE ×½' }

/**
 * Viseur holographique du combat. `shot` change à chaque tir (écartement et rechargement de la cadence),
 * `hit` à chaque touche confirmée par le serveur.
 */
export function Reticle({
  item,
  zone,
  doubt = false,
  shot,
  cooldownMs,
  hit,
  size = 190,
}: {
  item: Cosmetic
  zone?: Zone
  doubt?: boolean
  shot: number
  cooldownMs: number
  hit: { key: number; strong: boolean } | null
  size?: number
}) {
  const color = zone ? (zone === 'head' ? 'var(--color-warn)' : 'var(--color-danger)') : item.color
  return (
    <div className="relative" style={{ width: size, height: size }}>
      {/* Anneau de poursuite : tourne au repos, accélère et se resserre sur la cible. */}
      <svg viewBox="-95 -95 190 190" className={`reticle-spin absolute inset-0 size-full ${zone ? 'is-locked' : ''}`} aria-hidden="true" fill="none" stroke={color}>
        <circle r="62" strokeWidth="1.2" strokeDasharray="1 7.1" opacity=".75" />
        <circle r="68" strokeWidth="5" strokeDasharray="44 62.8" strokeDashoffset="22" opacity=".22" />
        <circle r="68" strokeWidth="2.4" strokeDasharray="44 62.8" strokeDashoffset="22" opacity=".95" />
      </svg>
      <svg viewBox="-95 -95 190 190" className="holo absolute inset-0 size-full overflow-visible" aria-hidden="true" style={{ '--holo': color } as CSSProperties}>
        <g className={`reticle-ring ${zone ? 'is-locked' : ''}`} fill="none" stroke={color}>
          <path d="M-62-46V-62H-46M46-62H62V-46M62 46V62H46M-46 62H-62V46" strokeWidth="3" opacity={zone ? 1 : 0.35} />
        </g>
        {shot > 0 && (
          <circle key={`c${shot}`} r="40" fill="none" stroke={item.color} strokeWidth="3" strokeLinecap="round" pathLength="100" transform="rotate(-90)" className="reticle-cooldown" style={{ animationDuration: `${cooldownMs}ms` }} />
        )}
        <g key={`s${shot}`} className={shot > 0 ? 'reticle-bloom' : ''} fill={doubt ? 'var(--color-warn)' : zone ? color : item.color} stroke={zone ? color : item.color} strokeWidth="0">
          {SHAPES[item.shape ?? 'cross']}
        </g>
        {hit && (
          <g key={`h${hit.key}`} className="reticle-hit" stroke={hit.strong ? '#ffd166' : '#fff'} strokeWidth={hit.strong ? 6 : 4.5} strokeLinecap="round">
            <path d="M-34-34-17-17M34-34 17-17M34 34 17 17M-34 34-17 17" />
          </g>
        )}
      </svg>
      {(zone || doubt) && (
        <span
          className="absolute top-1/2 left-full -ml-5 -translate-y-1/2 border-l-3 bg-black/60 px-2 py-0.5 font-display text-sm font-bold whitespace-nowrap"
          style={{ color: zone ? color : 'var(--color-warn)', borderColor: 'currentColor' }}
        >
          {zone ? ZONES[zone] : 'INCERTAIN'}
        </span>
      )}
    </div>
  )
}
