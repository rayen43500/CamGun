import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { WeaponId } from '../lib/types'

/**
 * Armes modélisées par le code : aucun fichier 3D à télécharger.
 * Unités en mètres, canon vers -Z, dessus vers +Y, origine au sommet de la poignée.
 */
export interface WeaponModel {
  group: THREE.Group
  /** Sortie des tirs, dans le repère de l'arme. */
  muzzles: THREE.Vector3[]
  /** Chargeur d'énergie : il tombe puis revient pendant le rechargement. */
  cell: THREE.Group
  /** Éléments lumineux, dont l'intensité suit l'énergie restante et les tirs. */
  setEnergy(level: number): void
  setScreen(ammo: number, magazine: number, reloading: boolean): void
  /** Animation propre à l'arme (bobines, plasma…), `heat` de 0 à 1 juste après un tir. */
  animate(time: number, heat: number): void
  dispose(): void
}

type V3 = [number, number, number]

/** Grain de métal brossé, partagé par toutes les matières. */
function grainTexture() {
  const size = 128
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = '#9a9a9a'
  g.fillRect(0, 0, size, size)
  for (let i = 0; i < 900; i++) {
    const v = 110 + Math.random() * 110
    g.fillStyle = `rgba(${v},${v},${v},.35)`
    g.fillRect(Math.random() * size, Math.random() * size, 6 + Math.random() * 36, 1)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(6, 6)
  return t
}

/** Halo doux, utilisé pour simuler l'éblouissement autour des pièces lumineuses. */
export function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.25, 'rgba(255,255,255,.45)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

class Builder {
  readonly group = new THREE.Group()
  readonly cell = new THREE.Group()
  readonly muzzles: THREE.Vector3[] = []
  readonly halos: { material: THREE.SpriteMaterial | THREE.MeshBasicMaterial; base: number }[] = []
  readonly color: THREE.Color
  readonly glow: THREE.MeshBasicMaterial
  readonly core: THREE.MeshBasicMaterial
  private readonly grain = grainTexture()
  private readonly halo = glowTexture()
  private readonly screenCanvas = document.createElement('canvas')
  private readonly screenTexture: THREE.CanvasTexture
  private screenKey = ''
  readonly metal: THREE.MeshStandardMaterial
  readonly dark: THREE.MeshStandardMaterial
  readonly steel: THREE.MeshStandardMaterial
  readonly rubber: THREE.MeshStandardMaterial
  readonly copper: THREE.MeshStandardMaterial
  readonly glass: THREE.MeshStandardMaterial

  constructor(color: string) {
    this.color = new THREE.Color(color)
    const std = (hex: number, metalness: number, roughness: number) =>
      new THREE.MeshStandardMaterial({ color: hex, metalness, roughness, roughnessMap: this.grain })
    this.metal = std(0x3a3d4a, 0.95, 0.62)
    this.dark = std(0x16171f, 0.55, 0.85)
    this.steel = std(0xb9bfd0, 1, 0.42)
    this.rubber = std(0x0d0d12, 0, 1)
    this.copper = std(0xd98a4e, 1, 0.45)
    this.glass = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: 0.05,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    })
    this.glow = new THREE.MeshBasicMaterial({ color: this.color, toneMapped: false })
    this.core = new THREE.MeshBasicMaterial({ color: this.color.clone().lerp(new THREE.Color('#fff'), 0.65), toneMapped: false })
    this.screenCanvas.width = 192
    this.screenCanvas.height = 112
    this.screenTexture = new THREE.CanvasTexture(this.screenCanvas)
    this.screenTexture.colorSpace = THREE.SRGBColorSpace
    this.group.add(this.cell)
  }

  paint(hex: number, metalness = 0.35, roughness = 0.55) {
    return new THREE.MeshStandardMaterial({ color: hex, metalness, roughness, roughnessMap: this.grain })
  }

  add(geometry: THREE.BufferGeometry, material: THREE.Material, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], parent: THREE.Object3D = this.group) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...at)
    mesh.rotation.set(...rot)
    parent.add(mesh)
    return mesh
  }

  box(size: V3, material: THREE.Material, at: V3, rot?: V3, parent?: THREE.Object3D, radius = 0.003) {
    const r = Math.min(radius, Math.min(...size) / 2.1)
    return this.add(new RoundedBoxGeometry(...size, 2, r), material, at, rot, parent)
  }

  /** Cylindre couché le long du canon. */
  tube(radius: number, length: number, material: THREE.Material, at: V3, options: { front?: number; open?: boolean; parent?: THREE.Object3D } = {}) {
    const g = new THREE.CylinderGeometry(radius, options.front ?? radius, length, 28, 1, options.open ?? false)
    g.rotateX(Math.PI / 2)
    return this.add(g, material, at, undefined, options.parent)
  }

  ring(radius: number, thickness: number, material: THREE.Material, at: V3, parent?: THREE.Object3D) {
    return this.add(new THREE.TorusGeometry(radius, thickness, 10, 32), material, at, undefined, parent)
  }

  /** Pièce découpée de profil : points en (avant, haut), épaisseur en largeur, arêtes biseautées. */
  profile(points: [number, number][], width: number, material: THREE.Material, x = 0, bevel = 0.004) {
    const shape = new THREE.Shape(points.map(([f, u]) => new THREE.Vector2(f, u)))
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.001, width - bevel * 2),
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 3,
      curveSegments: 4,
    })
    g.translate(0, 0, -(width - bevel * 2) / 2)
    g.rotateY(Math.PI / 2)
    return this.add(g, material, [x, 0, 0])
  }

  shine(at: V3, size: number, opacity = 0.55, parent: THREE.Object3D = this.group) {
    const material = new THREE.SpriteMaterial({
      map: this.halo,
      color: this.color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const sprite = new THREE.Sprite(material)
    sprite.position.set(...at)
    sprite.scale.setScalar(size)
    parent.add(sprite)
    this.halos.push({ material, base: opacity })
    return sprite
  }

  /** Lueur plaquée sur un flanc : contrairement à un halo, elle ne traverse pas la coque. */
  wash(x: number, y: number, z: number, length: number, height: number, opacity: number) {
    const material = new THREE.MeshBasicMaterial({ map: this.halo, color: this.color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    this.add(new THREE.PlaneGeometry(length, height), material, [x, y, z], [0, x < 0 ? -Math.PI / 2 : Math.PI / 2, 0])
    this.halos.push({ material, base: opacity })
  }

  bolts(points: V3[], radius = 0.0028) {
    for (const [x, y, z] of points) {
      const g = new THREE.CylinderGeometry(radius, radius, 0.003, 6)
      g.rotateZ(Math.PI / 2)
      this.add(g, this.steel, [x, y, z])
    }
  }

  /** Écran de munitions tourné vers le joueur. */
  screen(width: number, at: V3, tilt = -0.45) {
    this.box([width * 1.16, width * 0.7, 0.006], this.dark, at, [tilt, 0, 0])
    const normal = new THREE.Vector3(0, 0, 0.0042).applyEuler(new THREE.Euler(tilt, 0, 0))
    this.add(
      new THREE.PlaneGeometry(width, width * 0.58),
      new THREE.MeshBasicMaterial({ map: this.screenTexture, toneMapped: false }),
      [at[0], at[1] + normal.y, at[2] + normal.z],
      [tilt, 0, 0],
    )
  }

  drawScreen(ammo: number, magazine: number, reloading: boolean) {
    const key = `${ammo}/${magazine}/${reloading}`
    if (key === this.screenKey) return
    this.screenKey = key
    const g = this.screenCanvas.getContext('2d')!
    const { width: w, height: h } = this.screenCanvas
    const low = ammo <= Math.ceil(magazine / 4)
    const tint = reloading ? '#fbbf24' : low ? '#ff5470' : `#${this.color.getHexString()}`
    g.fillStyle = '#05040c'
    g.fillRect(0, 0, w, h)
    g.fillStyle = tint
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `700 ${reloading ? 50 : 74}px "Chakra Petch", sans-serif`
    g.fillText(reloading ? '• • •' : String(ammo), w / 2, 46)
    const gap = 3
    const step = (w - 20) / magazine
    for (let i = 0; i < magazine; i++) {
      g.globalAlpha = i < ammo && !reloading ? 1 : 0.2
      g.fillRect(10 + i * step, 88, Math.max(1.5, step - gap), 14)
    }
    g.globalAlpha = 1
    this.screenTexture.needsUpdate = true
  }

  finish(animate: (time: number, heat: number) => void = () => {}): WeaponModel {
    const bright = this.color.clone()
    const hot = new THREE.Color('#ffffff')
    let energy = 1
    return {
      group: this.group,
      muzzles: this.muzzles,
      cell: this.cell,
      setEnergy: (level) => (energy = level),
      setScreen: (ammo, magazine, reloading) => this.drawScreen(ammo, magazine, reloading),
      animate: (time, heat) => {
        const pulse = 0.88 + Math.sin(time * 3.2) * 0.12
        const level = (0.22 + 0.78 * energy) * pulse
        this.glow.color.copy(bright).multiplyScalar(level).lerp(hot, heat * 0.7)
        for (const h of this.halos) h.material.opacity = h.base * level * (1 + heat * 1.4)
        animate(time, heat)
      },
      dispose: () => {
        this.group.traverse((o) => {
          if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite)) return
          o.geometry.dispose()
          ;(o.material as THREE.Material).dispose()
        })
        this.grain.dispose()
        this.halo.dispose()
        this.screenTexture.dispose()
      },
    }
  }
}

/** Poignée commune : caoutchouc strié, pontet et détente. */
function grip(b: Builder, scale = 1) {
  const s = scale
  b.profile([[-0.075 * s, -0.012], [-0.012 * s, -0.012], [-0.022 * s, -0.05 * s], [-0.034 * s, -0.118 * s], [-0.098 * s, -0.112 * s], [-0.088 * s, -0.06 * s]], 0.034, b.rubber, 0, 0.007)
  for (let i = 0; i < 5; i++) {
    b.box([0.0372, 0.003, 0.034 * s], b.dark, [0, (-0.045 - i * 0.012) * s, (0.056 + i * 0.0022) * s], [0.16, 0, 0], undefined, 0.001)
  }
  // Pontet
  b.box([0.011, 0.004, 0.058], b.metal, [0, -0.052, -0.024])
  b.box([0.011, 0.034, 0.004], b.metal, [0, -0.036, -0.053], [-0.25, 0, 0])
  b.box([0.008, 0.026, 0.007], b.steel, [0, -0.032, -0.014], [0.35, 0, 0])
}

function laser(color: string) {
  const b = new Builder(color)
  const shell = b.paint(0xa9aebf, 0.45, 0.5)
  const violet = b.paint(0x3d2492, 0.7, 0.5)

  b.profile([[-0.084, 0.006], [-0.092, 0.03], [-0.07, 0.056], [0.1, 0.056], [0.152, 0.044], [0.168, 0.024], [0.15, 0.006]], 0.044, shell, 0, 0.006)
  b.profile([[-0.072, -0.016], [-0.078, 0.008], [0.158, 0.008], [0.148, -0.016], [0.066, -0.022]], 0.036, b.dark)
  // Flasques latéraux et rainure lumineuse
  for (const x of [-0.0225, 0.0225]) {
    b.profile([[-0.06, 0.016], [-0.05, 0.026], [0.02, 0.026], [0.03, 0.016]], 0.004, violet, x, 0.001)
    b.box([0.003, 0.0055, 0.1], b.glow, [x, 0.034, -0.085], undefined, undefined, 0.001)
    for (let i = 0; i < 4; i++) b.box([0.004, 0.016, 0.0055], b.rubber, [x, 0.04, 0.044 + i * 0.0105], [0.35, 0, 0], undefined, 0.001)
    b.wash(x * 1.09, 0.034, -0.085, 0.2, 0.04, 0.5)
    // Lignes de panneau
    b.box([0.0012, 0.044, 0.0014], b.rubber, [x, 0.031, -0.026], undefined, undefined, 0.0004)
    b.box([0.0012, 0.0014, 0.075], b.rubber, [x, 0.0125, 0.02], undefined, undefined, 0.0004)
  }
  b.bolts([[-0.0228, 0.012, -0.12], [0.0228, 0.012, -0.12], [-0.0228, 0.012, 0.06], [0.0228, 0.012, 0.06]])
  // Canon à ailettes
  b.tube(0.0125, 0.085, b.steel, [0, 0.029, -0.2])
  for (let i = 0; i < 4; i++) b.ring(0.0155, 0.0024, b.metal, [0, 0.029, -0.183 - i * 0.012])
  b.tube(0.0165, 0.018, b.metal, [0, 0.029, -0.243])
  b.ring(0.0115, 0.0026, b.glow, [0, 0.029, -0.2525])
  b.shine([0, 0.029, -0.254], 0.06, 0.6)
  // Organes de visée et arrière
  b.box([0.005, 0.011, 0.008], b.metal, [0, 0.066, -0.13])
  b.box([0.0024, 0.0045, 0.004], b.core, [0, 0.0715, -0.126], undefined, undefined, 0.001)
  for (const x of [-0.0085, 0.0085]) b.box([0.007, 0.011, 0.01], b.metal, [x, 0.066, 0.058])
  b.screen(0.034, [0, 0.037, 0.094], -0.22)
  grip(b)
  b.box([0.036, 0.014, 0.066], violet, [0, -0.12, 0.066], [0.08, 0, 0], b.cell)
  b.box([0.0375, 0.004, 0.044], b.glow, [0, -0.119, 0.066], [0.08, 0, 0], b.cell, 0.001)
  b.muzzles.push(new THREE.Vector3(0, 0.029, -0.258))
  return b.finish()
}

function plasma(color: string) {
  const b = new Builder(color)
  const violet = b.paint(0x351f7d, 0.7, 0.5)

  b.profile([[-0.12, -0.004], [-0.126, 0.03], [-0.1, 0.05], [0.16, 0.05], [0.2, 0.034], [0.206, 0.004], [0.18, -0.018], [0.02, -0.02], [-0.07, -0.016]], 0.05, b.metal, 0, 0.006)
  // Carénage supérieur ouvert sur quatre cellules de plasma
  for (const x of [-0.0245, 0.0245]) {
    b.profile([[-0.112, 0.046], [-0.1, 0.066], [-0.066, 0.07], [-0.056, 0.05], [0.126, 0.05], [0.136, 0.068], [0.168, 0.06], [0.19, 0.04]], 0.009, violet, x, 0.002)
    b.profile([[-0.09, 0.0], [-0.08, 0.026], [0.02, 0.026], [0.034, 0.012], [0.02, -0.006]], 0.006, violet, x * 1.06, 0.002)
    b.box([0.003, 0.004, 0.14], b.glow, [x * 1.08, 0.036, -0.09], undefined, undefined, 0.001)
    b.bolts([[x * 1.16, 0.013, -0.15], [x * 1.16, 0.013, 0.05], [x * 1.16, 0.0, -0.17]])
  }
  const cells: THREE.Mesh[] = []
  for (let i = 0; i < 4; i++) {
    const z = 0.04 - i * 0.043
    const tank = new THREE.CylinderGeometry(0.0165, 0.0165, 0.038, 24, 1, true)
    const orb = b.add(new THREE.CapsuleGeometry(0.0085, 0.014, 6, 16), b.core, [0, 0.07, z])
    cells.push(orb)
    b.add(tank, b.glass, [0, 0.07, z])
    for (const y of [0.051, 0.09]) b.add(new THREE.CylinderGeometry(0.0185, 0.0185, 0.006, 24), b.steel, [0, y, z])
    b.shine([0, 0.07, z], 0.09, 0.5)
  }
  // Canon ajouré
  b.tube(0.011, 0.12, b.steel, [0, 0.018, -0.25])
  for (let i = 0; i < 5; i++) b.ring(0.0205, 0.0032, i % 2 ? b.metal : b.copper, [0, 0.018, -0.214 - i * 0.019])
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2
    b.box([0.005, 0.005, 0.09], b.metal, [Math.cos(a) * 0.021, 0.018 + Math.sin(a) * 0.021, -0.25])
  }
  b.tube(0.021, 0.022, b.dark, [0, 0.018, -0.311], { front: 0.025 })
  b.ring(0.015, 0.0036, b.glow, [0, 0.018, -0.323])
  b.shine([0, 0.018, -0.326], 0.09, 0.6)
  // Poignée avant, crosse
  b.profile([[0.1, -0.02], [0.14, -0.02], [0.134, -0.072], [0.112, -0.072]], 0.028, b.rubber, 0, 0.006)
  b.box([0.018, 0.02, 0.07], b.dark, [0, 0.016, 0.15])
  b.profile([[-0.18, 0.04], [-0.196, 0.034], [-0.196, -0.05], [-0.18, -0.044]], 0.034, b.rubber, 0, 0.006)
  b.screen(0.038, [0, 0.068, 0.092], -0.5)
  grip(b)
  b.box([0.03, 0.07, 0.034], violet, [0, -0.05, -0.085], [-0.12, 0, 0], b.cell, 0.005)
  b.box([0.0315, 0.044, 0.008], b.glow, [0, -0.052, -0.085], [-0.12, 0, 0], b.cell, 0.001)
  b.muzzles.push(new THREE.Vector3(0, 0.018, -0.33))
  return b.finish((time, heat) => {
    cells.forEach((c, i) => {
      const s = 1 + Math.sin(time * 5 + i * 1.4) * 0.16 + heat * 0.5
      c.scale.set(s, 1 + Math.sin(time * 3.4 + i) * 0.22, s)
      c.position.y = 0.07 + Math.sin(time * 2.6 + i * 1.9) * 0.004
    })
  })
}

function blaster(color: string) {
  const b = new Builder(color)
  const shell = b.paint(0x2e2a52, 0.65, 0.55)
  const hazard = b.paint(0xf2b01e, 0.2, 0.6)

  b.profile([[-0.13, -0.006], [-0.14, 0.04], [-0.11, 0.072], [0.06, 0.072], [0.1, 0.06], [0.12, 0.05], [0.12, -0.022], [0.03, -0.03], [-0.08, -0.022]], 0.086, shell, 0, 0.009)
  b.profile([[-0.105, 0.074], [-0.085, 0.09], [0.03, 0.09], [0.05, 0.074]], 0.05, b.metal, 0, 0.004)
  // Bandes de danger
  for (const x of [-0.0445, 0.0445]) {
    for (let i = 0; i < 5; i++) b.box([0.0035, 0.026, 0.008], i % 2 ? b.rubber : hazard, [x, -0.004, -0.04 - i * 0.0115], [0.5, 0, 0], undefined, 0.001)
    b.box([0.004, 0.02, 0.085], b.dark, [x, 0.042, -0.02])
    b.box([0.0055, 0.0055, 0.07], b.glow, [x, 0.046, -0.02], undefined, undefined, 0.001)
    b.box([0.0055, 0.0055, 0.07], b.glow, [x, 0.036, -0.02], undefined, undefined, 0.001)
    b.wash(x * 1.075, 0.041, -0.02, 0.16, 0.06, 0.6)
    b.box([0.0012, 0.0016, 0.2], b.rubber, [x * 0.985, 0.017, 0.01], undefined, undefined, 0.0004)
    b.box([0.0012, 0.06, 0.0016], b.rubber, [x * 0.985, 0.032, 0.055], undefined, undefined, 0.0004)
    b.bolts([[x * 1.02, 0.062, 0.1], [x * 1.02, 0.0, 0.1], [x * 1.02, 0.062, -0.1], [x * 1.02, 0.024, -0.105]], 0.004)
  }
  // Deux canons, bobines de cuivre
  const coils: THREE.Mesh[] = []
  for (const x of [-0.025, 0.025]) {
    b.tube(0.0155, 0.2, b.steel, [x, 0.02, -0.21])
    for (let i = 0; i < 8; i++) coils.push(b.ring(0.0185, 0.0036, b.copper, [x, 0.02, -0.145 - i * 0.0088]))
    b.tube(0.0225, 0.05, b.metal, [x, 0.02, -0.262])
    for (let i = 0; i < 3; i++) b.ring(0.0228, 0.0018, b.dark, [x, 0.02, -0.248 - i * 0.013])
    b.tube(0.0225, 0.014, b.dark, [x, 0.02, -0.296], { front: 0.026 })
    b.tube(0.0155, 0.004, b.core, [x, 0.02, -0.3025])
    b.ring(0.0175, 0.0034, b.glow, [x, 0.02, -0.304])
    b.shine([x, 0.02, -0.308], 0.1, 0.55)
    b.muzzles.push(new THREE.Vector3(x, 0.02, -0.312))
  }
  b.box([0.03, 0.012, 0.13], b.metal, [0, 0.05, -0.2])
  b.box([0.008, 0.004, 0.12], b.glow, [0, 0.0575, -0.2], undefined, undefined, 0.001)
  b.box([0.066, 0.02, 0.05], shell, [0, -0.012, -0.145])
  // Poignée de transport
  for (const z of [0.03, -0.055]) b.box([0.016, 0.03, 0.012], b.metal, [0, 0.102, z])
  b.box([0.02, 0.012, 0.11], b.rubber, [0, 0.12, -0.012], undefined, undefined, 0.005)
  b.screen(0.05, [0, 0.078, 0.112], -0.5)
  grip(b, 1.05)
  // Batterie
  b.tube(0.03, 0.07, b.dark, [0, -0.052, -0.085], { parent: b.cell })
  for (const z of [-0.052, -0.118]) b.tube(0.032, 0.008, b.steel, [0, -0.052, z], { parent: b.cell })
  for (let i = 0; i < 3; i++) b.ring(0.0302, 0.0026, b.glow, [0, -0.052, -0.068 - i * 0.017], b.cell)
  b.shine([0, -0.06, -0.085], 0.11, 0.35, b.cell)
  return b.finish((_time, heat) => {
    b.copper.emissive.setRGB(1, 0.28, 0.06).multiplyScalar(heat * 1.6)
    coils.forEach((c, i) => c.scale.setScalar(1 + heat * 0.08 * Math.sin(i)))
  })
}

function precision(color: string) {
  const b = new Builder(color)
  const shell = b.paint(0x23243a, 0.6, 0.5)
  const ivory = b.paint(0xa9aebf, 0.45, 0.5)

  b.profile([[-0.12, 0.0], [-0.126, 0.032], [-0.1, 0.05], [0.13, 0.05], [0.18, 0.04], [0.19, 0.004], [0.14, -0.018], [0.0, -0.02], [-0.07, -0.016]], 0.042, shell, 0, 0.006)
  for (const x of [-0.0215, 0.0215]) {
    b.profile([[-0.1, 0.02], [-0.09, 0.044], [0.06, 0.044], [0.09, 0.03], [0.06, 0.02]], 0.005, ivory, x, 0.0015)
    b.box([0.003, 0.004, 0.11], b.glow, [x * 1.08, 0.011, -0.07], undefined, undefined, 0.001)
    b.bolts([[x * 1.16, 0.032, 0.07], [x * 1.16, 0.032, -0.05], [x * 1.1, 0.004, 0.06]])
  }
  // Rails magnétiques, arc d'énergie entre les deux
  for (const y of [0.041, 0.001]) {
    b.profile([[0.17, y - 0.008], [0.17, y + 0.008], [0.46, y + 0.006], [0.48, y], [0.46, y - 0.006]], 0.02, b.metal, 0, 0.002)
  }
  b.tube(0.0042, 0.3, b.core, [0, 0.021, -0.32])
  for (let i = 0; i < 6; i++) b.ring(0.0105, 0.0022, b.glow, [0, 0.021, -0.205 - i * 0.048])
  for (let i = 0; i < 3; i++) {
    b.box([0.03, 0.058, 0.014], shell, [0, 0.021, -0.23 - i * 0.096], undefined, undefined, 0.004)
    b.box([0.0315, 0.01, 0.006], b.glow, [0, 0.021, -0.23 - i * 0.096], undefined, undefined, 0.001)
  }
  b.shine([0, 0.021, -0.3], 0.16, 0.3)
  b.shine([0, 0.021, -0.485], 0.08, 0.6)
  // Lunette
  b.tube(0.0165, 0.11, b.dark, [0, 0.089, -0.015])
  b.tube(0.0215, 0.034, b.metal, [0, 0.089, -0.084], { front: 0.0235 })
  b.tube(0.0205, 0.026, b.metal, [0, 0.089, 0.05])
  b.ring(0.0205, 0.0022, b.glow, [0, 0.089, 0.0625])
  b.tube(0.0175, 0.003, b.paint(0x1a1040, 0.9, 0.12), [0, 0.089, 0.0622])
  b.shine([0, 0.089, 0.066], 0.05, 0.35)
  b.add(new THREE.CylinderGeometry(0.0075, 0.0075, 0.014, 16), b.steel, [0, 0.11, -0.01])
  for (const z of [0.022, -0.048]) b.box([0.016, 0.028, 0.013], b.metal, [0, 0.063, z])
  // Crosse squelette et bipied replié
  b.box([0.018, 0.013, 0.1], b.metal, [0, 0.03, 0.165])
  b.box([0.018, 0.011, 0.1], b.metal, [0, -0.026, 0.16], [0.32, 0, 0])
  b.profile([[-0.212, 0.052], [-0.228, 0.046], [-0.228, -0.062], [-0.212, -0.056]], 0.034, b.rubber, 0, 0.006)
  for (const x of [-0.013, 0.013]) b.box([0.006, 0.007, 0.13], b.steel, [x, -0.016, -0.25])
  b.screen(0.032, [0.0, 0.05, 0.114], -0.6)
  grip(b)
  b.box([0.028, 0.054, 0.054], shell, [0, -0.044, -0.085], undefined, b.cell, 0.005)
  b.box([0.0295, 0.007, 0.036], b.glow, [0, -0.034, -0.085], undefined, b.cell, 0.001)
  b.box([0.0295, 0.007, 0.036], b.glow, [0, -0.05, -0.085], undefined, b.cell, 0.001)
  b.muzzles.push(new THREE.Vector3(0, 0.021, -0.49))
  return b.finish()
}

const BUILDERS: Record<WeaponId, (color: string) => WeaponModel> = { laser, plasma, blaster, precision }

export function buildWeapon(id: WeaponId, color: string) {
  const model = BUILDERS[id](color)
  model.setScreen(12, 12, false)
  return model
}
