import type { WeaponId } from './types'

// Sons synthétisés : aucun fichier audio à charger.
let muted = localStorage.getItem('gamecam.muted') === '1'
export const isMuted = () => muted
export function setMuted(value: boolean) {
  muted = value
  localStorage.setItem('gamecam.muted', value ? '1' : '0')
}

interface Rack {
  ctx: AudioContext
  dry: AudioNode
  /** Réverbération courte, qui donne l'impression de tirer dans une pièce. */
  wet: AudioNode
  noise: AudioBuffer
}
let rack: Rack | null = null

function open(): Rack | null {
  if (muted) return null
  if (!rack) {
    const ctx = new AudioContext()
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.ratio.value = 8
    limiter.connect(ctx.destination)

    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    noise.getChannelData(0).forEach((_, i, data) => (data[i] = Math.random() * 2 - 1))

    const length = Math.floor(ctx.sampleRate * 0.9)
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c)
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.5
    }
    const room = ctx.createConvolver()
    room.buffer = impulse
    const send = ctx.createGain()
    send.gain.value = 0.4
    send.connect(room).connect(limiter)
    rack = { ctx, dry: limiter, wet: send, noise }
  }
  void rack.ctx.resume()
  return rack
}

function envelope({ ctx, dry, wet }: Rack, at: number, seconds: number, volume: number, echo: boolean) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  gain.connect(dry)
  if (echo) gain.connect(wet)
  return gain
}

function tone(type: OscillatorType, from: number, to: number, seconds: number, volume: number, delay = 0, echo = false) {
  const r = open()
  if (!r) return
  const at = r.ctx.currentTime + delay
  const osc = r.ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(from, at)
  osc.frequency.exponentialRampToValueAtTime(to, at + seconds)
  osc.connect(envelope(r, at, seconds, volume, echo))
  osc.start(at)
  osc.stop(at + seconds)
}

function hiss(filter: BiquadFilterType, from: number, to: number, seconds: number, volume: number, delay = 0, q = 1, echo = false) {
  const r = open()
  if (!r) return
  const at = r.ctx.currentTime + delay
  const source = r.ctx.createBufferSource()
  source.buffer = r.noise
  source.loop = true
  const shape = r.ctx.createBiquadFilter()
  shape.type = filter
  shape.Q.value = q
  shape.frequency.setValueAtTime(from, at)
  shape.frequency.exponentialRampToValueAtTime(to, at + seconds)
  source.connect(shape).connect(envelope(r, at, seconds, volume, echo))
  source.start(at, Math.random() * 0.5)
  source.stop(at + seconds)
}

const FIRE: Record<WeaponId, () => void> = {
  laser() {
    tone('sawtooth', 2100, 190, 0.17, 0.16, 0, true)
    tone('square', 900, 120, 0.1, 0.08)
    hiss('highpass', 5200, 2400, 0.05, 0.14)
  },
  plasma() {
    tone('square', 620, 80, 0.26, 0.14, 0, true)
    tone('sine', 1500, 240, 0.2, 0.16)
    tone('sine', 130, 48, 0.2, 0.34)
    hiss('bandpass', 2600, 420, 0.24, 0.3, 0, 3, true)
  },
  blaster() {
    tone('sine', 170, 34, 0.42, 0.7)
    tone('sawtooth', 340, 42, 0.3, 0.2, 0, true)
    hiss('lowpass', 4200, 160, 0.4, 0.55, 0, 1, true)
    hiss('highpass', 2600, 3800, 0.16, 0.07, 0.3)
  },
  precision() {
    tone('sawtooth', 3600, 90, 0.4, 0.17, 0, true)
    tone('triangle', 1800, 60, 0.55, 0.2, 0, true)
    tone('sine', 120, 30, 0.5, 0.6)
    hiss('bandpass', 6500, 260, 0.6, 0.34, 0, 1.5, true)
  },
}

export const sound = {
  fire: (weapon: WeaponId) => FIRE[weapon](),
  hit(head: boolean) {
    tone('triangle', head ? 1900 : 1250, head ? 2700 : 1400, 0.07, 0.26)
    hiss('highpass', 6000, 3000, 0.04, 0.16)
    if (head) tone('sine', 2600, 3300, 0.24, 0.18, 0.06, true)
  },
  hurt() {
    tone('sawtooth', 190, 46, 0.3, 0.32)
    hiss('lowpass', 1800, 200, 0.26, 0.45)
  },
  crack() {
    for (let i = 0; i < 5; i++) hiss('highpass', 5000 + Math.random() * 3000, 3600, 0.05, 0.28, i * 0.035 + Math.random() * 0.02, 4)
    tone('triangle', 4200, 2300, 0.12, 0.1, 0.02, true)
  },
  /** Déclic discret quand la cible entre dans le viseur. */
  lock: () => tone('sine', 1300, 1750, 0.045, 0.07),
  heartbeat() {
    tone('sine', 66, 38, 0.15, 0.6)
    tone('sine', 58, 34, 0.17, 0.45, 0.2)
  },
  reload() {
    hiss('bandpass', 1900, 1100, 0.06, 0.5, 0, 5)
    tone('square', 210, 150, 0.05, 0.1, 0.02)
  },
  /** Cellule enclenchée : fin du rechargement. */
  loaded() {
    hiss('bandpass', 1300, 2300, 0.06, 0.55, 0, 5)
    tone('square', 150, 230, 0.06, 0.12)
    tone('sine', 420, 1250, 0.24, 0.14, 0.05)
  },
  swap() {
    hiss('bandpass', 900, 2600, 0.11, 0.35, 0, 2)
    tone('square', 260, 190, 0.04, 0.09, 0.1)
  },
  empty: () => hiss('bandpass', 2100, 1500, 0.035, 0.4, 0, 6),
  callout() {
    tone('sawtooth', 220, 440, 0.16, 0.12, 0, true)
    tone('square', 660, 880, 0.22, 0.08, 0.09, true)
  },
  countdown(last: boolean) {
    tone('triangle', last ? 1046 : 523, last ? 1046 : 523, last ? 0.55 : 0.12, 0.24, 0, last)
    if (last) tone('sawtooth', 90, 190, 0.5, 0.2, 0, true)
  },
  end(won: boolean) {
    const notes = won ? [523, 659, 784, 1047, 1319] : [440, 392, 330, 262]
    notes.forEach((n, i) => {
      tone('triangle', n, n, 0.34, 0.22, i * 0.12, true)
      tone('sawtooth', n / 2, n / 2, 0.3, 0.06, i * 0.12)
    })
  },
}
