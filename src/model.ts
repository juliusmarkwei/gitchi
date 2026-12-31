import type { Mood, Stage } from './pet.ts'

export type Rgb = [number, number, number]
export type Eyes = 'open' | 'closed' | 'smile' | 'narrow' | 'angry' | 'wild'

export const EYES: Record<Mood, Eyes> = {
  ecstatic: 'smile',
  happy: 'open',
  suspicious: 'narrow',
  peckish: 'open',
  grumpy: 'angry',
  feral: 'wild',
}

export interface Pose {
  stage: Stage
  mood: Mood
  yaw: number
  eyes: Eyes
  mouthOpen: boolean
}

export const FUR: Record<Mood, Rgb> = {
  ecstatic: [255, 134, 200],
  happy: [120, 220, 130],
  suspicious: [96, 200, 232],
  peckish: [248, 208, 92],
  grumpy: [244, 128, 84],
  feral: [196, 58, 70],
}

const INK: Rgb = [28, 22, 40]
const WHITE: Rgb = [255, 255, 255]
const CREAM: Rgb = [255, 243, 214]
const BLUSH: Rgb = [255, 120, 140]
const HORN: Rgb = [250, 226, 160]

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))

const ball = (x: number, y: number, z: number, r: number) => Math.hypot(x, y, z) - r

function egg(x: number, y: number, z: number, rx: number, ry: number, rz: number) {
  const k0 = Math.hypot(x / rx, y / ry, z / rz)
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz))
  return k1 === 0 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1
}

type Point = [number, number, number]

function limb(x: number, y: number, z: number, a: Point, b: Point, ra: number, rb: number) {
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const [px, py, pz] = [x - a[0], y - a[1], z - a[2]]
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t)
}

function blend(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

const SPIKES: Point[] = [[0.78, -0.42, 0.17], [0.3, -0.72, 0.19], [-0.18, -0.62, 0.15]]

type Part = 'fur' | 'shell' | 'horn' | 'tip'

export function createModel({ stage, mood, eyes, mouthOpen }: Omit<Pose, 'yaw'>) {
  const fur = FUR[mood]
  let part: Part = 'fur'

  function distance(x: number, y: number, z: number) {
    const side = Math.abs(x)
    let d = blend(egg(x, y + 0.42, z, 0.66, 0.58, 0.58), egg(x, y - 0.22, z, 0.86, 0.7, 0.72), 0.3)
    part = 'fur'
    const add = (other: number, name: Part) => {
      if (other >= d) return
      d = other
      part = name
    }

    if (stage === 'hatchling') {
      const rim = -0.36 + 0.13 * Math.abs(((Math.atan2(z, x) / Math.PI) * 5 + 10) % 2 - 1)
      add(Math.max(egg(x, y + 0.42, z, 0.82, 0.68, 0.76), y - rim), 'shell')
      add(limb(x, y, z, [0, 0.85, 0], [0.12, 1.12, 0], 0.07, 0.03), 'fur')
      return d
    }

    d = blend(d, ball(side - 0.32, y + 0.96, z - 0.2, 0.21), 0.08)
    d = blend(d, limb(side, y, z, [0.6, -0.25, 0.2], [0.86, -0.46, 0.36], 0.15, 0.12), 0.06)
    d = blend(d, limb(x, y, z, [0, -0.62, -0.5], [0, -0.3, -1.05], 0.18, 0.12), 0.1)
    add(ball(x, y + 0.22, z + 1.12, 0.17), 'tip')

    if (stage === 'kid') {
      d = blend(d, limb(side, y, z, [0.3, 0.8, 0], [0.46, 1.14, 0], 0.07, 0.05), 0.05)
      add(ball(side - 0.48, y - 1.2, z, 0.13), 'tip')
      return d
    }

    d = blend(d, limb(side, y, z, [0.5, 0.66, 0], [0.76, 1.18, 0], 0.24, 0.06), 0.08)
    for (const [height, depth, size] of SPIKES) {
      add(limb(x, y, z, [0, height, depth], [0, height + 0.16, depth - 0.24], size, 0.03), 'horn')
    }
    if (stage === 'elder') {
      add(limb(side, y, z, [0.2, 0.82, 0.3], [0.3, 1.16, 0.42], 0.12, 0.08), 'horn')
      add(limb(side, y, z, [0.3, 1.16, 0.42], [0.22, 1.4, 0.36], 0.08, 0.02), 'horn')
      add(limb(x, y, z, [0, -0.12, 0.62], [0, -0.6, 0.72], 0.24, 0.06), 'shell')
    }
    return d
  }

  function face(x: number, y: number): Rgb | null {
    const side = Math.abs(x)
    const ex = side - 0.34
    const ey = y - 0.28
    if (eyes === 'smile' || eyes === 'closed') {
      const curve = eyes === 'smile' ? 0.1 - 5 * ex * ex : -0.06 + 3 * ex * ex
      if (Math.abs(ex) < 0.19 && Math.abs(ey - curve) < 0.065) return INK
    } else {
      const lid = eyes === 'narrow' ? 0.02 : eyes === 'angry' ? 0.08 + ex * 0.8 : 1
      if ((ex / 0.165) ** 2 + (ey / 0.225) ** 2 < 1 && ey < lid) {
        if (eyes === 'wild') return Math.hypot(ex, ey) < 0.07 ? INK : [255, 236, 120]
        return Math.hypot(x - Math.sign(x) * 0.34 + 0.05, ey - (lid < 1 ? -0.05 : 0.09)) < 0.065 ? WHITE : INK
      }
      if (lid < 1 && Math.abs(ex) < 0.2 && ey >= lid && ey < lid + 0.08) return INK
    }
    if (((side - 0.6) / 0.12) ** 2 + ((y - 0.02) / 0.09) ** 2 < 1) return BLUSH
    if (mouthOpen && (x / 0.13) ** 2 + ((y + 0.06) / 0.12) ** 2 < 1) return [150, 30, 60]
    if (!mouthOpen && side < 0.1 && Math.abs(y + 0.02 - 3 * x * x) < 0.045) return INK
    return null
  }

  function color(x: number, y: number, z: number): Rgb {
    distance(x, y, z)
    if (part === 'shell') return CREAM
    if (part === 'horn') return HORN
    if (part === 'tip') return mix(fur, WHITE, 0.65)
    if (z > 0.2) {
      const feature = face(x, y)
      if (feature) return feature
      if ((x / 0.42) ** 2 + ((y + 0.56) / 0.36) ** 2 < 1) return mix(fur, CREAM, 0.7)
    }
    return fur
  }

  return { distance, color }
}
