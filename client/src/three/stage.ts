import * as THREE from 'three'
import type { WeaponId } from '../lib/types'
import { createRenderer, lightScene } from './studio'
import { buildWeapon, glowTexture } from './weapons'
import type { WeaponModel } from './weapons'

const FOV = 50
const TARGET_DISTANCE = 7
/** Finesse du rendu, de la meilleure à la plus légère. */
const QUALITY = [1.6, 1.2, 0.85]
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

/** Caractère de chaque arme : recul, forme du tir, taille à l'écran. */
const FEEL: Record<WeaponId, { kick: number; lift: number; settle: number; speed: number; width: number; scale: number }> = {
  laser: { kick: 0.035, lift: 0.09, settle: 16, speed: 0.07, width: 0.018, scale: 1.12 },
  plasma: { kick: 0.05, lift: 0.08, settle: 13, speed: 0.16, width: 0.06, scale: 0.92 },
  blaster: { kick: 0.1, lift: 0.17, settle: 9, speed: 0.11, width: 0.045, scale: 0.9 },
  precision: { kick: 0.12, lift: 0.14, settle: 7, speed: 0.05, width: 0.05, scale: 0.86 },
}

interface Effect {
  update(age: number): boolean
  dispose(): void
}

/** Arme à la première personne et effets de tir, dessinés au-dessus de la vidéo. */
export class WeaponStage {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 30)
  private readonly rig = new THREE.Group()
  private readonly flash = new THREE.PointLight('#ffffff', 0, 2, 1.6)
  private readonly halo = glowTexture()
  private readonly effects: { born: number; effect: Effect }[] = []
  private readonly aim = new THREE.Vector2()
  private readonly sway = new THREE.Vector2()
  private readonly swayTarget = new THREE.Vector2()
  private model: WeaponModel | null = null
  private wanted: { id: WeaponId; color: string } | null = null
  private current: { id: WeaponId; color: string } | null = null
  private ammo = { count: 1, magazine: 1 }
  private reload: { from: number; until: number } | null = null
  private kick = 0
  private kickSpeed = 0
  private heat = 0
  /** 0 : arme rangée sous l'écran. 1 : en main. */
  private raised = 0
  private visible = true
  private frameId = 0
  private last = performance.now()
  private barrel = 0
  private quality = 0
  private pace = { frames: 0, since: performance.now() }

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas, QUALITY[0])
    lightScene(this.scene, this.renderer)
    this.rig.add(this.flash)
    this.scene.add(this.rig)
    this.resize()
    const loop = () => {
      this.frameId = requestAnimationFrame(loop)
      this.draw()
    }
    loop()
    addEventListener('deviceorientation', this.onTilt)
  }

  resize = () => {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  setWeapon(id: WeaponId, color: string) {
    this.wanted = { id, color }
  }

  setAmmo(count: number, magazine: number, reloadMs: number, reloadTotalMs: number) {
    this.ammo = { count, magazine }
    const now = performance.now()
    if (reloadMs > 0) this.reload ??= { from: now + reloadMs - reloadTotalMs, until: now + reloadMs }
    else this.reload = null
  }

  setVisible(visible: boolean) {
    this.visible = visible
  }

  /** Point visé, de -1 à 1 sur chaque axe (0, 0 : centre de l'écran). */
  aimAt(x: number, y: number) {
    this.aim.set(x, y)
  }

  fire() {
    if (!this.model || !this.current) return
    const feel = FEEL[this.current.id]
    this.kickSpeed += 1 * (reduced.matches ? 0.4 : 1)
    this.heat = 1
    this.flash.color.set(this.current.color)
    this.flash.intensity = 5
    this.rig.updateMatrixWorld(true)

    const barrels = this.model.muzzles
    const color = new THREE.Color(this.current.color)
    const end = this.target()
    for (const [i, local] of barrels.entries()) {
      const start = this.model.group.localToWorld(local.clone())
      this.flashSprite(start, color, this.current.id === 'laser' ? 0.16 : 0.28)
      // Le double canon converge vers la cible en deux traits légèrement décalés.
      const spread = barrels.length > 1 ? (i - 0.5) * 0.1 : 0
      this.bolt(start, end.clone().add(new THREE.Vector3(spread, 0, 0)), color, feel)
    }
    if (this.current.id === 'precision') this.spiral(this.model.group.localToWorld(barrels[0].clone()), end, color)
    this.barrel++
  }

  /** Gerbe d'étincelles à l'endroit visé, quand le serveur confirme la touche. */
  impact(strong: boolean) {
    if (!this.current) return
    const color = new THREE.Color(strong ? '#ffd166' : this.current.color)
    const at = this.target()
    this.sparks(at, color, strong ? 70 : 40, strong ? 3.4 : 2.4)
    this.shockwave(at, color, strong ? 0.85 : 0.55)
  }

  dispose() {
    cancelAnimationFrame(this.frameId)
    removeEventListener('deviceorientation', this.onTilt)
    this.effects.forEach((e) => e.effect.dispose())
    this.model?.dispose()
    this.halo.dispose()
    this.scene.environment?.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  // Sans autorisation (iPhone), l'événement n'arrive pas : il reste la respiration de l'arme.
  private tilt: { beta: number; gamma: number } | null = null
  private readonly onTilt = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return
    if (this.tilt) {
      const limit = (v: number) => THREE.MathUtils.clamp(v, -6, 6)
      this.swayTarget.x += limit(e.gamma - this.tilt.gamma) * 0.006
      this.swayTarget.y += limit(e.beta - this.tilt.beta) * 0.006
      this.swayTarget.clampScalar(-0.12, 0.12)
    }
    this.tilt = { beta: e.beta, gamma: e.gamma }
  }

  private target() {
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * TARGET_DISTANCE
    return new THREE.Vector3(this.aim.x * half * this.camera.aspect, this.aim.y * half, -TARGET_DISTANCE)
  }

  private draw() {
    const now = performance.now()
    // Un onglet revenu au premier plan ne doit pas rejouer toute l'animation d'un coup.
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    const time = now / 1000
    this.adapt(now)

    const swapping = this.wanted && (this.wanted.id !== this.current?.id || this.wanted.color !== this.current?.color)
    const goal = this.visible && !swapping ? 1 : 0
    this.raised += (goal - this.raised) * Math.min(1, dt * (goal ? 9 : 16))
    if (swapping && (this.raised < 0.04 || !this.model)) {
      if (this.model) {
        this.rig.remove(this.model.group)
        this.model.dispose()
      }
      this.current = this.wanted!
      this.model = buildWeapon(this.current.id, this.current.color)
      this.rig.add(this.model.group)
      this.flash.position.copy(this.model.muzzles[0]).add(new THREE.Vector3(0, 0.05, -0.02))
      this.raised = 0
      // Prépare les matières pendant que l'arme est encore hors de vue, pour éviter un à-coup.
      this.renderer.compile(this.scene, this.camera)
    }

    if (this.model && this.current) this.pose(this.model, this.current.id, time, dt, now)
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const { born, effect } = this.effects[i]
      if (effect.update((now - born) / 1000)) continue
      effect.dispose()
      this.effects.splice(i, 1)
    }
    this.renderer.render(this.scene, this.camera)
  }

  /** Sous 40 images par seconde, on allège le rendu plutôt que de laisser le jeu saccader. */
  private adapt(now: number) {
    this.pace.frames++
    const elapsed = now - this.pace.since
    if (elapsed < 1500) return
    const fps = (this.pace.frames * 1000) / elapsed
    this.pace = { frames: 0, since: now }
    // Un onglet en arrière-plan ne dessine presque plus : ce n'est pas un manque de puissance.
    if (fps > 40 || fps < 5 || this.quality === QUALITY.length - 1) return
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[++this.quality]))
    this.resize()
  }

  private pose(model: WeaponModel, id: WeaponId, time: number, dt: number, now: number) {
    const feel = FEEL[id]
    // Recul : impulsion puis ressort amorti.
    this.kick += this.kickSpeed * Math.min(1, dt * 40)
    this.kickSpeed *= Math.max(0, 1 - dt * 40)
    this.kick *= Math.max(0, 1 - dt * feel.settle)
    this.kick = Math.min(this.kick, 1.6)
    this.heat = Math.max(0, this.heat - dt * 2.6)
    this.flash.intensity *= Math.max(0, 1 - dt * 22)
    this.sway.lerp(this.swayTarget, Math.min(1, dt * 10))
    this.swayTarget.multiplyScalar(Math.max(0, 1 - dt * 5))

    const aspect = this.camera.aspect
    const calm = reduced.matches ? 0 : 1
    // Téléphone vertical : au centre, entre les commandes. Écran large : à droite.
    const x = THREE.MathUtils.clamp((aspect - 0.5) * 0.17, 0.004, 0.22) + this.sway.x * 0.5
    const y = -0.2 + Math.sin(time * 1.7) * 0.0022 * calm + this.sway.y * 0.3
    const lowered = (1 - this.raised) * 0.34

    // Rechargement : l'arme s'incline, la cellule tombe, une nouvelle monte.
    let tilt = 0
    let drop = 0
    if (this.reload) {
      const p = THREE.MathUtils.clamp((now - this.reload.from) / (this.reload.until - this.reload.from), 0, 1)
      tilt = Math.sin(Math.min(1, p * 3.4) * Math.PI * 0.5) * (1 - THREE.MathUtils.smoothstep(p, 0.82, 1))
      drop = p < 0.35 ? THREE.MathUtils.smoothstep(p, 0.08, 0.35) : 1 - THREE.MathUtils.smoothstep(p, 0.42, 0.72)
      model.setEnergy(p)
    } else model.setEnergy(this.ammo.count / this.ammo.magazine)
    model.setScreen(this.ammo.count, this.ammo.magazine, !!this.reload)
    model.cell.position.y = -drop * 0.3
    model.cell.rotation.x = drop * 0.6

    this.rig.position.set(x + tilt * -0.03, y - lowered - tilt * 0.03 + this.kick * 0.012, -0.6 + this.kick * feel.kick)
    this.rig.up.set(0, 1, 0)
    // Matrix4.lookAt oriente -Z vers la cible, comme pour une caméra : le canon est justement sur -Z.
    const m = new THREE.Matrix4().lookAt(this.rig.position, this.target(), this.rig.up)
    this.rig.quaternion.setFromRotationMatrix(m)
    this.rig.rotateX(this.kick * feel.lift + tilt * 0.12 - (1 - this.raised) * 0.9 + this.sway.y * 0.6)
    this.rig.rotateY(tilt * 0.16 - this.sway.x * 0.8)
    this.rig.rotateZ(tilt * -0.62 + this.kick * 0.04 * (this.barrel % 2 ? 1 : -1) + Math.sin(time * 1.1) * 0.006 * calm)
    model.group.scale.setScalar(feel.scale)
    this.flash.position.copy(model.muzzles[0]).multiplyScalar(feel.scale).add(new THREE.Vector3(0, 0.05, 0))
    model.animate(time, this.heat)
  }

  // ---------- Effets

  private add(object: THREE.Object3D, update: (age: number) => boolean, dispose: () => void) {
    this.scene.add(object)
    this.effects.push({
      born: performance.now(),
      effect: {
        update,
        dispose: () => {
          this.scene.remove(object)
          dispose()
        },
      },
    })
  }

  private additive(color: THREE.Color, opacity = 1) {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    })
  }

  private flashSprite(at: THREE.Vector3, color: THREE.Color, size: number) {
    const tint = new THREE.SpriteMaterial({ map: this.halo, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, toneMapped: false })
    const white = tint.clone()
    white.color.set('#ffffff')
    const outer = new THREE.Sprite(tint)
    const inner = new THREE.Sprite(white)
    const group = new THREE.Group()
    group.add(outer, inner)
    group.position.copy(at)
    const spin = Math.random() * Math.PI
    this.add(
      group,
      (age) => {
        const p = age / 0.13
        outer.scale.set(size * (1 + p), size * (1 + p) * 0.8, 1)
        inner.scale.setScalar(size * 0.5 * (1 - p * 0.5))
        tint.rotation = spin
        tint.opacity = white.opacity = Math.max(0, 1 - p)
        return p < 1
      },
      () => {
        tint.dispose()
        white.dispose()
      },
    )
  }

  /** Trait d'énergie : la tête part du canon, la queue la rattrape, l'ensemble s'amincit. */
  private bolt(start: THREE.Vector3, end: THREE.Vector3, color: THREE.Color, feel: { speed: number; width: number }) {
    const geometry = new THREE.CylinderGeometry(1, 0.22, 1, 24, 1, true)
    geometry.rotateX(Math.PI / 2)
    const glow = this.additive(color, 0.55)
    const core = this.additive(new THREE.Color('#ffffff'))
    const outer = new THREE.Mesh(geometry, glow)
    const inner = new THREE.Mesh(geometry, core)
    const group = new THREE.Group()
    group.add(outer, inner)
    const head = new THREE.Vector3()
    const tail = new THREE.Vector3()
    const life = feel.speed * 2.6
    this.add(
      group,
      (age) => {
        const p = Math.min(1, age / feel.speed)
        const q = THREE.MathUtils.clamp((age - feel.speed * 0.7) / (life - feel.speed * 0.7), 0, 1)
        head.lerpVectors(start, end, p)
        tail.lerpVectors(start, end, q * q)
        group.position.lerpVectors(tail, head, 0.5)
        group.lookAt(head)
        const length = Math.max(0.01, head.distanceTo(tail))
        const fade = 1 - q
        outer.scale.set(feel.width * fade, feel.width * fade, length)
        inner.scale.set(feel.width * 0.35 * fade, feel.width * 0.35 * fade, length)
        glow.opacity = 0.6 * fade
        core.opacity = fade
        return age < life
      },
      () => {
        geometry.dispose()
        glow.dispose()
        core.dispose()
      },
    )
  }

  /** Spirale qui persiste autour du tir du Precision Beam. */
  private spiral(start: THREE.Vector3, end: THREE.Vector3, color: THREE.Color) {
    const axis = end.clone().sub(start)
    const u = new THREE.Vector3(0, 1, 0).cross(axis).normalize()
    const v = axis.clone().normalize().cross(u)
    const points = Array.from({ length: 220 }, (_, i) => {
      const t = i / 219
      const a = t * 60
      const r = 0.05 + t * 0.06
      return start.clone().addScaledVector(axis, t).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r)
    })
    const geometry = new THREE.BufferGeometry().setFromPoints(points)
    const material = new THREE.LineBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    this.add(
      new THREE.Line(geometry, material),
      (age) => {
        material.opacity = Math.max(0, 0.9 - age / 0.55)
        return age < 0.5
      },
      () => {
        geometry.dispose()
        material.dispose()
      },
    )
  }

  private sparks(at: THREE.Vector3, color: THREE.Color, count: number, speed: number) {
    const geometry = new THREE.BufferGeometry()
    const position = new Float32Array(count * 3)
    const velocity = Array.from({ length: count }, () => {
      const a = Math.random() * Math.PI * 2
      const s = speed * (0.25 + Math.random())
      return new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s + 0.6, Math.random() * s)
    })
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    const material = new THREE.PointsMaterial({ map: this.halo, color, size: 0.3, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    this.add(
      points,
      (age) => {
        velocity.forEach((v, i) => {
          position[i * 3] = at.x + v.x * age
          position[i * 3 + 1] = at.y + v.y * age - 3.4 * age * age
          position[i * 3 + 2] = at.z + v.z * age
        })
        geometry.attributes.position.needsUpdate = true
        material.opacity = Math.max(0, 1 - age / 0.6)
        material.size = 0.34 * (1 - age)
        return age < 0.6
      },
      () => {
        geometry.dispose()
        material.dispose()
      },
    )
  }

  private shockwave(at: THREE.Vector3, color: THREE.Color, size: number) {
    const geometry = new THREE.RingGeometry(0.93, 1, 56)
    const material = this.additive(color, 0.9)
    const ring = new THREE.Mesh(geometry, material)
    ring.position.copy(at)
    this.add(
      ring,
      (age) => {
        const p = age / 0.36
        ring.scale.setScalar(size * (0.15 + (1 - (1 - p) ** 3)))
        material.opacity = 0.8 * (1 - p)
        return p < 1
      },
      () => {
        geometry.dispose()
        material.dispose()
      },
    )
  }
}
