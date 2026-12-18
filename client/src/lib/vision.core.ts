import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { createLandmarker, toPose } from './pose'
import { look } from './sight'
import type { Look } from './sight'
import type { Pose } from './types'

/** 'look' : qui est sous le viseur (sur place). 'pose' : où suis-je dans l'image (à distance). */
export type Task = 'look' | 'pose'
export interface Results {
  look: Look
  pose: Pose | null
}
export type Surface = HTMLCanvasElement | OffscreenCanvas

/** Analyse d'images, indépendante de l'endroit où elle s'exécute (worker ou page). */
export function createVision(canvas: Surface, origin: string, inWorker: boolean) {
  const models = new Map<Task, Promise<PoseLandmarker>>()
  const load = (task: Task) => {
    let model = models.get(task)
    if (!model) {
      model = createLandmarker(
        origin,
        inWorker,
        // À distance, on suit toujours la même personne. Sur place, chaque image est analysée seule.
        task === 'pose' ? { runningMode: 'VIDEO', numPoses: 1 } : { runningMode: 'IMAGE', numPoses: 2, outputSegmentationMasks: true },
      )
      model.catch(() => models.delete(task))
      models.set(task, model)
    }
    return model
  }
  return {
    load,
    async run(task: Task, image: CanvasImageSource, width: number, height: number, silhouette: boolean): Promise<Look | Pose | null> {
      const model = await load(task)
      if (task === 'look') return look(model, canvas, image, width, height, silhouette)
      const points = model.detectForVideo(image as ImageBitmap | HTMLVideoElement, performance.now()).landmarks[0]
      return points ? toPose(points, width, height) : null
    },
  }
}
