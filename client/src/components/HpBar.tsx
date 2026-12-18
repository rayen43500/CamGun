import { motion } from 'motion/react'

/** Barre de vie. Segmentée, chaque bloc vaut 10 HP ; la traînée blanche montre ce qui vient d'être perdu. */
export function HpBar({
  hp,
  label,
  big = false,
  segmented = false,
  mirrored = false,
}: {
  hp: number
  label: string
  big?: boolean
  segmented?: boolean
  mirrored?: boolean
}) {
  const color = hp > 50 ? 'var(--color-ok)' : hp > 25 ? 'var(--color-warn)' : 'var(--color-danger)'
  const side = mirrored ? 'right-0' : 'left-0'
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={hp}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`relative w-full overflow-hidden bg-black/70 ${segmented ? `hp-segments h-3.5 ${mirrored ? 'skew-x-[24deg]' : '-skew-x-[24deg]'}` : `rounded-sm ${big ? 'h-4' : 'h-2'}`}`}
    >
      <motion.div
        className={`absolute inset-y-0 ${side} bg-ink`}
        initial={false}
        animate={{ width: `${hp}%` }}
        transition={{ duration: 0.45, delay: 0.3 }}
      />
      <motion.div
        className={`absolute inset-y-0 ${side}`}
        initial={false}
        animate={{ width: `${hp}%`, backgroundColor: color }}
        transition={{ duration: 0.1 }}
      />
      {segmented && <div className="absolute inset-x-0 top-0 h-1/2 bg-white/25" />}
    </div>
  )
}
