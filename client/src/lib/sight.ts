import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision'
import { headOf } from './pose'
import type { Box, Zone } from './types'

/** Forme de la personne touchée, pour l'illuminer à l'écran. Opacité par pixel, dans `region` de l'image. */
export interface Silhouette {
  width: number
  height: number
  alpha: Uint8ClampedArray<ArrayBuffer>
  region: Box
}
/** Ce que le téléphone voit au centre de sa caméra, là où pointe le viseur. Positions de 0 à 1 dans l'image. */
export type Look = { kind: 'none' } | { kind: 'doubt' } | { kind: 'hit'; zone: Zone; box: Box; silhouette?: Silhouette }

/** En dessous, c'est le décor. Entre les deux, le doute : personne ne perd de HP. */
const BACKGROUND = 0.3
const CERTAIN = 0.7
const INPUT = 512
const SILHOUETTE = 160
/** Part centrale de l'image analysée en premier : 1,5 m à plus de 10 m. Plus près, on prend l'image entière. */
const CENTRAL = 0.5

interface Point {
  x: number
  y: number
}
type Mask = { width: number; height: number; getAsFloat32Array(): Float32Array }

export function look(
  model: PoseLandmarker,
  canvas: HTMLCanvasElement | OffscreenCanvas,
  image: CanvasImageSource,
  width: number,
  height: number,
  silhouette: boolean,
): Look {
  if (!width || !height) return { kind: 'none' }
  const context = canvas.getContext('2d') as CanvasRenderingContext2D
  const analysePart = (part: number) => {
    const side = part * Math.max(width, height)
    const w = Math.min(width, side)
    const h = Math.min(height, side)
    const scale = INPUT / Math.max(w, h)
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h, 0, 0, canvas.width, canvas.height)
    const region: Box = [0.5 - w / width / 2, 0.5 - h / height / 2, 0.5 + w / width / 2, 0.5 + h / height / 2]
    return analyse(model, canvas, region, silhouette)
  }
  return analysePart(CENTRAL) ?? analysePart(1) ?? { kind: 'none' }
}

/** Renvoie null si aucune personne n'est présente dans l'image analysée. */
function analyse(model: PoseLandmarker, canvas: HTMLCanvasElement | OffscreenCanvas, region: Box, silhouette: boolean): Look | null {
  const { width, height } = canvas
  // Lecture par copie : avec la variante « callback », les silhouettes sont vides sur GPU.
  const result = model.detect(canvas)
  try {
    if (!result.landmarks.length) return null
    const center = { x: width / 2, y: height / 2 }
    const candidates = result.landmarks.flatMap((landmarks, i) => {
      const points = landmarks.map((p) => ({ x: p.x * width, y: p.y * height }))
      const { zone, distance } = zoneAt(points, center)
      const mask = result.segmentationMasks?.[i]
      const certainty = (mask && silhouetteAt(mask, landmarks, center, width, height)) ?? (distance <= 0 ? 1 : 0)
      if (certainty < BACKGROUND) return []
      const ys = points.map((p) => p.y)
      return [{ points, mask, zone, certainty, size: Math.max(...ys) - Math.min(...ys) }]
    })
    // Silhouettes superposées : la plus grande est la plus proche, c'est elle qui est touchée.
    const best = candidates.sort((a, b) => b.size - a.size)[0]
    if (!best) return { kind: 'none' }
    if (best.certainty < CERTAIN) return { kind: 'doubt' }
    return {
      kind: 'hit',
      zone: best.zone,
      box: boxOf(best.points, width, height, region),
      silhouette: silhouette && best.mask ? shrink(best.mask, region) : undefined,
    }
  } finally {
    result.close()
  }
}

/** Cadre de la personne dans l'image entière. */
function boxOf(points: Point[], width: number, height: number, [x0, y0, x1, y1]: Box): Box {
  const head = headOf(points)
  const xs = [...points.map((p) => p.x), head.x - head.halfW, head.x + head.halfW]
  const ys = [...points.map((p) => p.y), head.y - head.halfH]
  const inside = (v: number, max: number) => Math.min(1, Math.max(0, v / max))
  return [
    x0 + inside(Math.min(...xs), width) * (x1 - x0),
    y0 + inside(Math.min(...ys), height) * (y1 - y0),
    x0 + inside(Math.max(...xs), width) * (x1 - x0),
    y0 + inside(Math.max(...ys), height) * (y1 - y0),
  ]
}

function shrink(mask: Mask, region: Box): Silhouette {
  const values = mask.getAsFloat32Array()
  const scale = SILHOUETTE / Math.max(mask.width, mask.height)
  const width = Math.round(mask.width * scale)
  const height = Math.round(mask.height * scale)
  const alpha = new Uint8ClampedArray(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      alpha[y * width + x] = values[Math.floor(y / scale) * mask.width + Math.floor(x / scale)] * 255
    }
  }
  return { width, height, alpha, region }
}

/** Probabilité que le point appartienne à la personne, ou null si la silhouette est inexploitable. */
function silhouetteAt(
  mask: Mask,
  landmarks: NormalizedLandmark[],
  point: Point,
  width: number,
  height: number,
): number | null {
  const values = mask.getAsFloat32Array()
  const read = (nx: number, ny: number) => {
    const x = Math.min(mask.width - 1, Math.max(0, Math.round(nx * mask.width)))
    const y = Math.min(mask.height - 1, Math.max(0, Math.round(ny * mask.height)))
    return values[y * mask.width + x]
  }
  // Certains GPU renvoient une silhouette vide alors qu'une personne est détectée : on la compare à son propre torse.
  const torso = [11, 12, 23, 24].map((i) => landmarks[i])
  const middle = { x: torso.reduce((s, p) => s + p.x, 0) / 4, y: torso.reduce((s, p) => s + p.y, 0) / 4 }
  const checks = [middle, ...torso].filter((p) => p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1)
  if (checks.length && checks.every((p) => read(p.x, p.y) < 0.05)) return null

  let sum = 0
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) sum += read((point.x + dx) / width, (point.y + dy) / height)
  }
  return sum / 25
}

const LIMBS = [
  [11, 13, 15, 19],
  [12, 14, 16, 20],
  [23, 25, 27, 31],
  [24, 26, 28, 32],
]

function toSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

/** Partie du corps la plus proche du point ; distance négative ou nulle à l'intérieur. */
export function zoneAt(points: Point[], p: Point): { zone: Zone; distance: number } {
  const head = headOf(points)
  const reach = Math.hypot((p.x - head.x) / head.halfW, (p.y - head.y) / head.halfH)
  const toHead = (reach - 1) * head.halfW

  const quad = [11, 12, 24, 23].map((i) => points[i])
  let inside = false
  let toTorso = Infinity
  quad.forEach((a, i) => {
    const b = quad[(i + 1) % 4]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
    toTorso = Math.min(toTorso, toSegment(p, a, b))
  })
  // Les points des épaules et des hanches sont aux articulations : le buste déborde un peu autour.
  toTorso = inside ? -toTorso : toTorso - head.halfW * 0.35

  if (toHead <= 0) return { zone: 'head', distance: toHead }
  if (toTorso <= 0) return { zone: 'body', distance: toTorso }
  let toLimb = Infinity
  for (const chain of LIMBS) {
    for (let i = 1; i < chain.length; i++) toLimb = Math.min(toLimb, toSegment(p, points[chain[i - 1]], points[chain[i]]))
  }
  toLimb -= head.halfW * 0.5
  const distance = Math.min(toHead, toTorso, toLimb)
  return { zone: distance === toLimb ? 'limb' : distance === toTorso ? 'body' : 'head', distance }
}
