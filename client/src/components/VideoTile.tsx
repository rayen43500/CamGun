import { CameraOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Box, Pose } from '../lib/types'

export interface Impact {
  key: number
  x: number
  y: number
  color: string
  label: string
}

function Brackets({ box, color, flip }: { box: Box; color: string; flip: boolean }) {
  const [x0, y0, x1, y1] = box
  const corner = 'absolute size-4 border-current'
  return (
    <div
      className="absolute transition-all duration-100 ease-linear"
      style={{
        color,
        left: `${(flip ? 1 - x1 : x0) * 100}%`,
        top: `${y0 * 100}%`,
        width: `${(x1 - x0) * 100}%`,
        height: `${(y1 - y0) * 100}%`,
      }}
    >
      <i className={`${corner} top-0 left-0 border-t-2 border-l-2`} />
      <i className={`${corner} top-0 right-0 border-t-2 border-r-2`} />
      <i className={`${corner} bottom-0 left-0 border-b-2 border-l-2`} />
      <i className={`${corner} right-0 bottom-0 border-r-2 border-b-2`} />
    </div>
  )
}

/**
 * Affiche un flux vidéo entier, sans recadrage. Le cadre intérieur (data-frame) a exactement les
 * proportions de l'image : une position dans ce cadre est donc une position dans la caméra.
 */
export function VideoTile({
  stream,
  mirrored = false,
  pose,
  poseColor = '#38bdf8',
  impacts = [],
  targetId,
  placeholder = 'Caméra coupée',
  children,
}: {
  stream: MediaStream | null
  mirrored?: boolean
  pose?: Pose | null
  poseColor?: string
  impacts?: Impact[]
  targetId?: string
  placeholder?: string
  children?: ReactNode
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [ratio, setRatio] = useState(16 / 9)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    video.srcObject = stream
    if (stream) void video.play().catch(() => {})
  }, [stream])

  return (
    <div className="relative grid size-full place-items-center overflow-hidden bg-black [container-type:size]">
      <div
        data-frame={targetId}
        className="relative overflow-hidden"
        style={{ width: `min(100cqw, ${100 * ratio}cqh)`, aspectRatio: ratio }}
      >
        <video
          ref={ref}
          muted
          playsInline
          autoPlay
          hidden={!stream}
          onResize={({ currentTarget: v }) => v.videoWidth && setRatio(v.videoWidth / v.videoHeight)}
          className={`size-full ${mirrored ? '-scale-x-100' : ''}`}
        />
        {!stream && (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-2 p-2 text-center text-mute">
            <CameraOff aria-hidden size={28} />
            {placeholder}
          </div>
        )}
        {stream && pose?.head && <Brackets box={pose.head} color={poseColor} flip={mirrored} />}
        {stream && pose?.torso && <Brackets box={pose.torso} color={poseColor} flip={mirrored} />}
        {impacts.map((i) => (
          <span
            key={i.key}
            className="impact pointer-events-none absolute font-display text-2xl font-bold"
            style={{
              left: `${(mirrored ? 1 - i.x : i.x) * 100}%`,
              top: `${i.y * 100}%`,
              color: i.color,
              textShadow: '0 0 4px #000, 0 2px 2px #000',
            }}
          >
            {i.label}
          </span>
        ))}
      </div>
      {children}
    </div>
  )
}
