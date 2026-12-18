import { motion } from 'motion/react'
import { useMemo } from 'react'

const COLORS = ['#a855f7', '#38bdf8', '#fbbf24', '#f1eeff']

/** Éclats de victoire, une seule fois. */
export function Burst() {
  const shards = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => {
        const angle = Math.random() * Math.PI * 2
        const reach = 120 + Math.random() * 380
        return {
          x: Math.cos(angle) * reach,
          y: Math.sin(angle) * reach * 0.6,
          color: COLORS[i % COLORS.length],
          length: 8 + Math.random() * 26,
          turn: (angle * 180) / Math.PI,
          time: 0.9 + Math.random() * 0.8,
        }
      }),
    [],
  )
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null
  return (
    <div aria-hidden="true" className="pointer-events-none absolute top-14 left-1/2">
      {shards.map((s, i) => (
        <motion.i
          key={i}
          className="absolute h-1 rounded-full"
          style={{ width: s.length, background: s.color, rotate: s.turn }}
          initial={{ x: 0, y: 0, opacity: 1, scaleX: 0.2 }}
          animate={{ x: s.x, y: [0, s.y, s.y + 170], opacity: [1, 1, 0], scaleX: 1 }}
          transition={{ duration: s.time, ease: 'easeOut' }}
        />
      ))}
    </div>
  )
}
