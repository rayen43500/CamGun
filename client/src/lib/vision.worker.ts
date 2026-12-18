import { createVision } from './vision.core'
import type { Task } from './vision.core'

type Request = { id: number; task: Task; image?: ImageBitmap; silhouette?: boolean }

const scope = self as unknown as { postMessage(message: unknown): void; onmessage: ((e: MessageEvent<Request>) => void) | null; location: Location }
const vision = createVision(new OffscreenCanvas(1, 1), scope.location.origin, true)

scope.onmessage = async ({ data: { id, task, image, silhouette } }) => {
  try {
    const result = image ? await vision.run(task, image, image.width, image.height, !!silhouette) : await vision.load(task).then(() => null)
    scope.postMessage({ id, result })
  } catch (err) {
    scope.postMessage({ id, error: String(err) })
  } finally {
    image?.close()
  }
}
