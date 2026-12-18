import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Ref } from 'react'
import type { WeaponId } from '../lib/types'
import type { WeaponStage } from '../three/stage'

export interface WeaponHandle {
  fire(): void
  impact(strong: boolean): void
  /** Point visé, de -1 à 1 sur chaque axe. */
  aimAt(x: number, y: number): void
}

/** Arme à la première personne, en plein écran au-dessus de la vidéo. Purement visuelle : sans WebGL, on joue sans elle. */
export function WeaponView(props: {
  ref: Ref<WeaponHandle>
  weapon: WeaponId
  color: string
  ammo: number
  magazine: number
  reloadInMs: number
  reloadMs: number
  visible: boolean
}) {
  const { ref, weapon, color, ammo, magazine, reloadInMs, reloadMs, visible } = props
  const host = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<WeaponStage | null>(null)

  useEffect(() => {
    let closed = false
    let created: WeaponStage | null = null
    let observer: ResizeObserver | null = null
    // Un canvas neuf à chaque montage : un contexte WebGL libéré ne se réutilise pas.
    const canvas = document.createElement('canvas')
    canvas.className = 'size-full'
    host.current!.append(canvas)
    import('../three/stage')
      .then(({ WeaponStage }) => {
        if (closed) return
        created = new WeaponStage(canvas)
        observer = new ResizeObserver(created.resize)
        observer.observe(canvas)
        setStage(created)
      })
      .catch((err) => console.info('Arme 3D indisponible :', err))
    return () => {
      closed = true
      observer?.disconnect()
      created?.dispose()
      canvas.remove()
      setStage(null)
    }
  }, [])

  useEffect(() => stage?.setWeapon(weapon, color), [stage, weapon, color])
  useEffect(() => stage?.setAmmo(ammo, magazine, reloadInMs, reloadMs), [stage, ammo, magazine, reloadInMs, reloadMs])
  useEffect(() => stage?.setVisible(visible), [stage, visible])
  useImperativeHandle(
    ref,
    () => ({
      fire: () => stage?.fire(),
      impact: (strong) => stage?.impact(strong),
      aimAt: (x, y) => stage?.aimAt(x, y),
    }),
    [stage],
  )

  return <div ref={host} aria-hidden="true" className="pointer-events-none absolute inset-0" />
}
