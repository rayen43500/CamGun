import * as THREE from 'three'
import type { WeaponId } from '../lib/types'
import { createRenderer, frame, lightScene } from './studio'
import { buildWeapon } from './weapons'
import type { WeaponModel } from './weapons'

/** Présentoir : l'arme tourne lentement, et on peut la faire pivoter au doigt. */
export class Turntable {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.1, 20)
  private readonly pivot = new THREE.Group()
  private model: WeaponModel | null = null
  private frameId = 0
  private last = performance.now()
  private angle = -1.15
  private spin = 0
  private entry = 0
  private dragging = false
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas)
    lightScene(this.scene, this.renderer)
    this.scene.add(this.pivot)
    const loop = () => {
      this.frameId = requestAnimationFrame(loop)
      this.draw()
    }
    loop()
  }

  show(id: WeaponId, color: string) {
    this.clear()
    this.model = buildWeapon(id, color)
    const box = new THREE.Box3().setFromObject(this.model.group)
    this.model.group.position.sub(box.getCenter(new THREE.Vector3()))
    this.pivot.add(this.model.group)
    this.entry = 0
    this.resize()
  }

  drag(dx: number) {
    this.dragging = true
    this.angle += dx * 0.01
    this.spin = dx * 0.4
  }
  release() {
    this.dragging = false
  }

  resize = () => {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    // Cadrage sur le profil, le plus large : l'arme ne sort jamais du champ en tournant.
    this.pivot.rotation.set(0, -Math.PI / 2, 0)
    this.pivot.scale.setScalar(1)
    this.pivot.updateMatrixWorld(true)
    frame(this.camera, this.pivot, 1.34)
  }

  dispose() {
    cancelAnimationFrame(this.frameId)
    this.clear()
    this.scene.environment?.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  private clear() {
    if (!this.model) return
    this.pivot.remove(this.model.group)
    this.model.dispose()
    this.model = null
  }

  private draw() {
    const now = performance.now()
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.entry = Math.min(1, this.entry + dt * 2.2)
    const ease = 1 - (1 - this.entry) ** 3
    if (!this.dragging) {
      this.angle += (this.spin + (this.calm ? 0 : 0.35)) * dt
      this.spin *= Math.max(0, 1 - dt * 3)
    }
    this.pivot.rotation.set(0.14, this.angle - (1 - ease) * 1.6, 0, 'XYZ')
    this.pivot.scale.setScalar(0.7 + 0.3 * ease)
    this.model?.animate(now / 1000, 0)
    this.renderer.render(this.scene, this.camera)
  }
}
