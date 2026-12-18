import { useEffect, useRef, useState } from 'react'
import type { WeaponId } from '../lib/types'
import type { Turntable } from '../three/turntable'

/** Arme en 3D sur son socle holographique, à faire tourner au doigt ou à la souris. */
export function WeaponViewer({ weapon, color, className = '' }: { weapon: WeaponId; color: string; className?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const grab = useRef<number | null>(null)
  const [table, setTable] = useState<Turntable | null>(null)

  useEffect(() => {
    let closed = false
    let created: Turntable | null = null
    let observer: ResizeObserver | null = null
    const canvas = document.createElement('canvas')
    canvas.className = 'absolute inset-0 size-full'
    host.current!.append(canvas)
    import('../three/turntable')
      .then(({ Turntable }) => {
        if (closed) return
        created = new Turntable(canvas)
        observer = new ResizeObserver(created.resize)
        observer.observe(canvas)
        setTable(created)
      })
      .catch((err) => console.info('Présentoir 3D indisponible :', err))
    return () => {
      closed = true
      observer?.disconnect()
      created?.dispose()
      canvas.remove()
      setTable(null)
    }
  }, [])
  useEffect(() => table?.show(weapon, color), [table, weapon, color])

  return (
    <div
      ref={host}
      aria-hidden="true"
      className={`pedestal relative cursor-grab touch-pan-y select-none active:cursor-grabbing ${className}`}
      onPointerDown={(e) => {
        grab.current = e.clientX
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (grab.current === null) return
        table?.drag(e.clientX - grab.current)
        grab.current = e.clientX
      }}
      onLostPointerCapture={() => {
        grab.current = null
        table?.release()
      }}
    />
  )
}
