import type { NormalizedLandmark, PoseLandmarker, PoseLandmarkerOptions } from '@mediapipe/tasks-vision'
import type { Box, Pose } from './types'

const NOSE = 0
const EARS = [7, 8]
const SHOULDERS = [11, 12]
const HIPS = [23, 24]

/** La bibliothèque et le modèle sont servis par notre propre domaine : aucune image ne quitte l'appareil. */
export async function createLandmarker(origin: string, inWorker: boolean, options: PoseLandmarkerOptions): Promise<PoseLandmarker> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.forVisionTasks(`${origin}/wasm`, inWorker)
  const create = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(files, {
      ...options,
      baseOptions: { modelAssetPath: `${origin}/models/pose_landmarker_lite.task`, delegate },
    })
  try {
    return await create('GPU')
  } catch {
    return await create('CPU')
  }
}

type Point = { x: number; y: number }
const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Ellipse de la tête, à partir des points du corps en pixels. Fonctionne aussi de profil et de dos. */
export function headOf(points: Point[]) {
  const toNeck = dist(points[NOSE], mid(points[SHOULDERS[0]], points[SHOULDERS[1]]))
  // De face, l'écart des oreilles donne la largeur ; de profil, la distance au cou prend le relais.
  const halfW = Math.max(dist(points[EARS[0]], points[EARS[1]]) * 0.62, toNeck * 0.36)
  return { ...mid(points[EARS[0]], points[EARS[1]]), halfW, halfH: halfW * 1.35 }
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

function clampBox(b: Box): Box | null {
  const box = b.map(clamp) as Box
  return box[2] - box[0] > 0.005 && box[3] - box[1] > 0.005 ? box : null
}

/**
 * Mode à distance : convertit les points du corps en deux zones de collision (tête et torse).
 * Les bras sont exclus : on vise le joueur, pas ses mains.
 */
export function toPose(landmarks: NormalizedLandmark[], width: number, height: number): Pose | null {
  const seen = (i: number) => landmarks[i].visibility > 0.5
  if (!seen(NOSE) && !SHOULDERS.some(seen)) return null

  // En pixels, pour que les proportions ne dépendent pas du format de l'image.
  const points = landmarks.map((p) => ({ x: p.x * width, y: p.y * height }))
  const normalize = (x0: number, y0: number, x1: number, y1: number) =>
    clampBox([x0 / width, y0 / height, x1 / width, y1 / height])

  const { x, y, halfW, halfH } = headOf(points)
  const head = normalize(x - halfW, y - halfH, x + halfW, y + halfH)

  const xs = [...SHOULDERS, ...HIPS].map((i) => points[i].x)
  const pad = halfW * 0.3
  const top = mid(points[SHOULDERS[0]], points[SHOULDERS[1]]).y - pad
  // Joueur assis : les hanches sont estimées hors de l'image, la zone s'arrête alors au bord.
  const bottom = Math.max(points[HIPS[0]].y, points[HIPS[1]].y)
  const torso = normalize(Math.min(...xs) - pad, top, Math.max(...xs) + pad, bottom)

  return head || torso ? { head, torso } : null
}
