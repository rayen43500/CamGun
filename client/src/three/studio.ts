import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { WeaponId } from '../lib/types'
import { buildWeapon } from './weapons'

/** Réglages communs à tous les rendus : mêmes reflets, mêmes lumières néon. */
export function createRenderer(canvas: HTMLCanvasElement, maxRatio = 2) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, maxRatio))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15
  return renderer
}

export function lightScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  scene.environment = pmrem.fromScene(room, 0.03).texture
  scene.environmentIntensity = 0.75
  room.dispose()
  pmrem.dispose()
  const key = new THREE.DirectionalLight('#ffffff', 2.2)
  key.position.set(-0.6, 1.6, 0.9)
  const violet = new THREE.DirectionalLight('#a855f7', 2.4)
  violet.position.set(-1.6, 0.2, -0.4)
  const blue = new THREE.DirectionalLight('#38bdf8', 2)
  blue.position.set(1.6, 0.5, 0.2)
  scene.add(key, violet, blue)
}

const cache = new Map<string, Promise<string>>()
let booth: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null = null

/** Photo de profil d'une arme, sur fond transparent. Chaque combinaison n'est rendue qu'une fois. */
export function weaponImage(id: WeaponId, color: string) {
  const key = `${id}|${color}`
  let image = cache.get(key)
  if (!image) {
    image = Promise.resolve().then(() => photograph(id, color))
    image.catch(() => cache.delete(key))
    cache.set(key, image)
  }
  return image
}

function photograph(id: WeaponId, color: string) {
  if (!booth) {
    const renderer = createRenderer(document.createElement('canvas'), 1)
    renderer.setSize(640, 320, false)
    const scene = new THREE.Scene()
    lightScene(scene, renderer)
    booth = { renderer, scene, camera: new THREE.PerspectiveCamera(22, 2, 0.1, 10) }
  }
  const { renderer, scene, camera } = booth
  const model = buildWeapon(id, color)
  model.setEnergy(1)
  model.animate(0.5, 0)
  // Profil trois quarts, canon vers la droite.
  model.group.rotation.set(0.12, -Math.PI / 2 + 0.42, 0, 'YXZ')
  scene.add(model.group)
  model.group.updateMatrixWorld(true)
  frame(camera, model.group, 1.02)
  renderer.render(scene, camera)
  const url = renderer.domElement.toDataURL('image/png')
  scene.remove(model.group)
  model.dispose()
  return url
}

/** Recule la caméra jusqu'à ce que l'objet remplisse l'image, sans tenir compte des halos. */
export function frame(camera: THREE.PerspectiveCamera, object: THREE.Object3D, margin: number) {
  const box = new THREE.Box3()
  object.traverse((o) => {
    if (o instanceof THREE.Mesh) box.expandByObject(o)
  })
  const center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const distance = Math.max(size.y / 2 / half, size.x / 2 / (half * camera.aspect)) * margin + size.z / 2
  camera.position.set(center.x, center.y, center.z + distance)
  camera.lookAt(center)
}
