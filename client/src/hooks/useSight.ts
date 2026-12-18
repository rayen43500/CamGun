import { useCallback, useEffect, useRef, useState } from 'react'
import type { Look } from '../lib/sight'
import { openDetector } from '../lib/vision'
import type { Detector } from '../lib/vision'

const NOTHING: Look = { kind: 'none' }

/**
 * Détection côté tireur. `aim` suit en continu ce qui se trouve sous le viseur ;
 * `shoot` juge l'image affichée à l'instant exact du tir.
 */
export function useSight(stream: MediaStream | null) {
  const video = useRef<HTMLVideoElement>(null)
  const detector = useRef<Detector<'look'> | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [aim, setAim] = useState<Look>(NOTHING)

  const shoot = useCallback(async (): Promise<Look> => {
    if (!detector.current || !video.current?.videoWidth) return NOTHING
    return detector.current.run(video.current, true)
  }, [])

  useEffect(() => {
    const el = video.current
    if (!stream || !el) return
    let stopped = false
    let timer = 0
    let failures = 0
    el.srcObject = stream
    void el.play().catch(() => {})

    openDetector('look').then(
      (loaded) => {
        if (stopped) return
        detector.current = loaded
        setStatus('ready')
        const watch = async () => {
          if (stopped) return
          const startedAt = performance.now()
          try {
            if (el.videoWidth) {
              const seen = await loaded.run(el)
              if (stopped) return
              setAim(seen)
            }
            failures = 0
          } catch (err) {
            // Une image isolée peut échouer (changement d'objectif) ; pas dix de suite.
            if (stopped) return
            if (++failures >= 10) {
              console.error('Détection interrompue :', err)
              setStatus('error')
              return
            }
          }
          // Un peu de repos entre deux analyses : le téléphone chauffe moins.
          timer = window.setTimeout(watch, Math.max(50, (performance.now() - startedAt) * 0.6))
        }
        void watch()
      },
      (err) => {
        console.error('Détection indisponible :', err)
        if (!stopped) setStatus('error')
      },
    )
    return () => {
      stopped = true
      clearTimeout(timer)
      el.srcObject = null
      setAim(NOTHING)
    }
  }, [stream])

  return { video, status, aim, shoot }
}
