const PALETTES = [
  ['#a855f7', '#38bdf8'],
  ['#38bdf8', '#fbbf24'],
  ['#f472b6', '#7dd3fc'],
  ['#4ade80', '#a855f7'],
  ['#fb923c', '#38bdf8'],
  ['#e2e8f0', '#ff5470'],
  ['#818cf8', '#a3e635'],
  ['#ff5470', '#fbbf24'],
]
const VISORS = [
  <rect key="bar" x="11" y="18" width="26" height="7" rx="3.5" />,
  <path key="v" d="M10 16h28l-5 10H15z" />,
  <g key="eyes">
    <circle cx="17" cy="21" r="4.5" />
    <circle cx="31" cy="21" r="4.5" />
  </g>,
  <circle key="cyclop" cx="24" cy="21" r="6.5" />,
]

/** Casques dessinés : pas d'image envoyée par les joueurs, donc rien à modérer. */
export function Avatar({ id, frame, size = 44 }: { id: number; frame?: string; size?: number }) {
  const [helmet, visor] = PALETTES[id % PALETTES.length]
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      aria-hidden="true"
      className="shrink-0 rounded-lg bg-void"
      style={frame ? { boxShadow: `0 0 0 2px ${frame}` } : undefined}
    >
      <path d="M8 22C8 11 15 5 24 5s16 6 16 17v9l-6 10H14L8 31z" fill={helmet} />
      <path d="M24 5c9 0 16 6 16 17v9l-6 10H24z" fill="#000" opacity=".18" />
      <path d="M18 33h12v3H18z" fill="#0c0a1a" opacity=".55" />
      <g fill={visor} stroke="#0c0a1a" strokeWidth="2">
        {VISORS[(id * 3 + (id >> 2)) % VISORS.length]}
      </g>
    </svg>
  )
}
