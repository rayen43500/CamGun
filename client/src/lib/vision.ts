import { createVision } from './vision.core'
import type { Results, Task } from './vision.core'

export interface Detector<T extends Task> {
  /** L'image est figée à l'appel ; la réponse arrive quelques dizaines de millisecondes plus tard. */
  run(video: HTMLVideoElement, silhouette?: boolean): Promise<Results[T]>
}

/** Analyse dans un processus séparé : l'affichage reste fluide pendant la détection. */
class WorkerLink {
  private readonly worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' })
  private readonly waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  private lastId = 0

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const request = this.waiting.get(data.id)
      this.waiting.delete(data.id)
      if (data.error) request?.reject(new Error(data.error))
      else request?.resolve(data.result)
    }
    this.worker.onerror = (e) => {
      for (const { reject } of this.waiting.values()) reject(new Error(e.message || 'Worker indisponible'))
      this.waiting.clear()
    }
  }

  close() {
    this.worker.terminate()
  }

  send(message: { task: Task; image?: ImageBitmap; silhouette?: boolean }) {
    return new Promise<unknown>((resolve, reject) => {
      const id = ++this.lastId
      this.waiting.set(id, { resolve, reject })
      this.worker.postMessage({ id, ...message }, message.image ? [message.image] : [])
    })
  }
}

let local: ReturnType<typeof createVision> | null = null
const detectors = new Map<Task, Promise<Detector<Task>>>()

async function open(task: Task): Promise<Detector<Task>> {
  try {
    if (typeof OffscreenCanvas === 'undefined') throw new Error('OffscreenCanvas absent')
    // Un processus par tâche : MediaPipe ne sait pas se charger deux fois dans le même.
    const worker = new WorkerLink()
    try {
      await worker.send({ task })
    } catch (err) {
      worker.close()
      throw err
    }
    return {
      async run(video, silhouette) {
        return (await worker.send({ task, silhouette, image: await createImageBitmap(video) })) as Results[Task]
      },
    }
  } catch (err) {
    // Navigateur plus ancien : même analyse, directement dans la page.
    console.info('Détection dans la page :', err)
    const vision = (local ??= createVision(document.createElement('canvas'), location.origin, false))
    await vision.load(task)
    return {
      run: async (video, silhouette = false) =>
        (await vision.run(task, video, video.videoWidth, video.videoHeight, silhouette)) as Results[Task],
    }
  }
}

/** Chargé une seule fois par tâche, puis partagé entre le lobby et l'arène. */
export function openDetector<T extends Task>(task: T): Promise<Detector<T>> {
  let detector = detectors.get(task)
  if (!detector) {
    detector = open(task)
    detector.catch(() => detectors.delete(task))
    detectors.set(task, detector)
  }
  return detector as Promise<Detector<T>>
}
