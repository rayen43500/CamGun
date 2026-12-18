import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { openDetector } from '../lib/vision'
import type { Pose } from '../lib/types'

export const QUALITIES = {
  low: { label: 'Économe (360p)', width: 640, height: 360 },
  high: { label: 'Nette (720p)', width: 1280, height: 720 },
} as const
export type Quality = keyof typeof QUALITIES

/** 'user' : caméra frontale, pour jouer à distance. 'environment' : caméra arrière, pour jouer sur place. */
export type Facing = 'user' | 'environment'

interface CameraApi {
  facing: Facing
  stream: MediaStream | null
  starting: boolean
  error: string
  devices: MediaDeviceInfo[]
  deviceId: string
  quality: Quality
  detector: 'loading' | 'ready' | 'error'
  start: (options: { facing: Facing; deviceId?: string; quality?: Quality }) => Promise<void>
  stop: () => void
  /** Appelé à chaque analyse (≈ 10 fois par seconde) avec la silhouette du joueur, ou null. */
  onPose: (listener: (pose: Pose | null) => void) => () => void
}
const CameraContext = createContext<CameraApi | null>(null)

function explain(err: unknown) {
  switch ((err as DOMException).name) {
    case 'NotAllowedError':
      return "L'accès à la caméra est refusé. Autorisez-le depuis l'icône de caméra de la barre d'adresse, puis réessayez."
    case 'NotFoundError':
      return 'Aucune caméra détectée. Branchez-en une, puis réessayez.'
    case 'NotReadableError':
      return 'La caméra est déjà utilisée par une autre application. Fermez-la, puis réessayez.'
    default:
      return 'La caméra ne peut pas démarrer. Choisissez un autre appareil ou réessayez.'
  }
}

export function CameraProvider({ children }: { children: ReactNode }) {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [facing, setFacing] = useState<Facing>('user')
  const [deviceId, setDeviceId] = useState('')
  const chosen = useRef<Record<Facing, string>>({ user: localStorage.getItem('gamecam.device') ?? '', environment: '' })
  const [quality, setQuality] = useState<Quality>('low')
  const [detector, setDetector] = useState<CameraApi['detector']>('loading')
  const listeners = useRef(new Set<(pose: Pose | null) => void>())
  const active = useRef<MediaStream | null>(null)
  const request = useRef(0)

  const stop = useCallback(() => {
    request.current++
    active.current?.getTracks().forEach((t) => t.stop())
    active.current = null
    setStream(null)
    setStarting(false)
  }, [])

  const start = useCallback<CameraApi['start']>(
    async (options) => {
      const id = options.deviceId ?? chosen.current[options.facing]
      const rear = options.facing === 'environment'
      const q = options.quality ?? quality
      stop()
      setError('')
      if (!navigator.mediaDevices) {
        setError("La caméra n'est disponible qu'en HTTPS ou sur localhost.")
        return
      }
      const mine = request.current
      setStarting(true)
      // Sur place, la vidéo n'est pas transmise et la cible peut être loin : toujours la meilleure qualité.
      const { width, height } = QUALITIES[rear ? 'high' : q]
      const video = { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 24, max: 30 } }
      try {
        const next = await navigator.mediaDevices
          .getUserMedia({ video: { ...video, ...(id ? { deviceId: { exact: id } } : { facingMode: options.facing }) }, audio: false })
          .catch((err) => {
            // L'appareil mémorisé n'est plus branché : on prend celui par défaut.
            if (id && err.name === 'OverconstrainedError') return navigator.mediaDevices.getUserMedia({ video, audio: false })
            throw err
          })
        // L'utilisateur a arrêté ou changé de caméra pendant la demande d'autorisation.
        if (mine !== request.current) {
          next.getTracks().forEach((t) => t.stop())
          return
        }
        const track = next.getVideoTracks()[0]
        track.addEventListener('ended', () => {
          if (active.current !== next) return
          stop()
          setError('La caméra a été déconnectée.')
        })
        active.current = next
        const usedId = track.getSettings().deviceId ?? ''
        chosen.current[options.facing] = usedId
        if (!rear) localStorage.setItem('gamecam.device', usedId)
        setFacing(options.facing)
        setDeviceId(usedId)
        setQuality(q)
        setStream(next)
        setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'))
      } catch (err) {
        if (mine === request.current) setError(explain(err))
      } finally {
        if (mine === request.current) setStarting(false)
      }
    },
    [quality, stop],
  )

  useEffect(() => {
    if (!stream || facing !== 'user') return
    let stopped = false
    let timer = 0
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = stream
    void video.play().catch(() => {})

    openDetector('pose').then(
      (detector) => {
        if (stopped) return
        setDetector('ready')
        const analyse = async () => {
          if (stopped) return
          const startedAt = performance.now()
          if (listeners.current.size && video.readyState >= 2) {
            const pose = await detector.run(video).catch(() => null)
            if (stopped) return
            listeners.current.forEach((l) => l(pose))
          }
          timer = window.setTimeout(analyse, Math.max(20, 100 - (performance.now() - startedAt)))
        }
        void analyse()
      },
      (err) => {
        console.error('Détection indisponible :', err)
        if (!stopped) setDetector('error')
      },
    )
    return () => {
      stopped = true
      clearTimeout(timer)
      video.srcObject = null
    }
  }, [stream, facing])

  const onPose = useCallback<CameraApi['onPose']>((listener) => {
    listeners.current.add(listener)
    return () => void listeners.current.delete(listener)
  }, [])

  const value = useMemo(
    () => ({ facing, stream, starting, error, devices, deviceId, quality, detector, start, stop, onPose }),
    [facing, stream, starting, error, devices, deviceId, quality, detector, start, stop, onPose],
  )
  return <CameraContext value={value}>{children}</CameraContext>
}

export function useCamera() {
  const camera = useContext(CameraContext)
  if (!camera) throw new Error('CameraProvider manquant')
  return camera
}

/** Si la caméra tourne déjà du mauvais côté en arrivant sur la page, on la retourne. */
export function useFacing(wanted: Facing | undefined) {
  const { stream, starting, facing, start } = useCamera()
  const wrong = !!wanted && !!stream && !starting && facing !== wanted
  useEffect(() => {
    if (wrong) void start({ facing: wanted })
  }, [wrong, wanted, start])
}

export function useOwnPose() {
  const { stream, onPose } = useCamera()
  const [pose, setPose] = useState<Pose | null>(null)
  useEffect(() => onPose(setPose), [onPose])
  return stream ? pose : null
}
