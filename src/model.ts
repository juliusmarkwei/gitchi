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
  arms?: [number, number]
  armSwing?: number
  legSwing?: number
  isSitting?: boolean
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
const GOLD: Rgb = [255, 200, 60]

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

type Point = readonly [number, number, number]
type Part = 'skin' | 'shirt' | 'legs' | 'shell' | 'horn' | 'gold' | 'tip'

const HEAD_FRONT = 0.5

function block(x: number, y: number, z: number, [cx, cy, cz]: Point, [hx, hy, hz]: Point, round: number) {
  const dx = Math.abs(x - cx) - hx + round
  const dy = Math.abs(y - cy) - hy + round
  const dz = Math.abs(z - cz) - hz + round
  const [ox, oy, oz] = [Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)]
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(dx, dy, dz), 0) - round
}

function stud(x: number, y: number, z: number, cy: number, radius: number, half: number) {
  const dr = Math.sqrt(x * x + z * z) - radius
  const dy = Math.abs(y - cy) - half
  const [or, oy] = [Math.max(dr, 0), Math.max(dy, 0)]
  return Math.sqrt(or * or + oy * oy) + Math.min(Math.max(dr, dy), 0)
}

const SITTING_DROP = 0.3

export function createModel({ stage, mood, eyes, mouthOpen, arms = [0, 0], armSwing = 0, legSwing = 0, isSitting = false }: Omit<Pose, 'yaw'>) {
  const drop = isSitting && stage !== 'hatchling' ? SITTING_DROP : 0
  const angles = [-1, 1].map((sign, i) => {
    const [raise, swing, step] = [arms[i] ?? 0, sign * armSwing, isSitting ? 1.4 : sign * legSwing]
    return {
      raiseCos: Math.cos(raise), raiseSin: Math.sin(raise),
      swingCos: Math.cos(swing), swingSin: Math.sin(swing),
      stepCos: Math.cos(step), stepSin: Math.sin(step),
    }
  })

  function arm(side: number, y: number, z: number, angle: (typeof angles)[number]) {
    const [px, py] = [side - 0.68, y + 0.08]
    const down = py * angle.raiseCos - px * angle.raiseSin
    return block(
      px * angle.raiseCos + py * angle.raiseSin,
      down * angle.swingCos - z * angle.swingSin,
      down * angle.swingSin + z * angle.swingCos,
      [0, -0.34, 0], [0.19, 0.38, 0.22], 0.05)
  }

  function leg(side: number, y: number, z: number, angle: (typeof angles)[number]) {
    const down = y + 0.8
    return block(
      side - 0.24,
      down * angle.stepCos - z * angle.stepSin,
      down * angle.stepSin + z * angle.stepCos,
      [0, -0.22, 0], [0.21, 0.24, 0.26], 0.04)
  }

  const skin = FUR[mood]
  const colors: Record<Part, Rgb> = {
    skin,
    shirt: mix(skin, INK, 0.5),
    legs: mix(skin, INK, 0.72),
    shell: CREAM,
    horn: HORN,
    gold: GOLD,
    tip: mix(skin, WHITE, 0.65),
  }
  let part: Part = 'skin'

  function distance(x: number, height: number, z: number) {
    const y = height + drop
    const side = Math.abs(x)
    let d = block(x, y, z, [0, 0.42, 0], [0.66, 0.5, HEAD_FRONT], 0.13)
    part = 'skin'
    const add = (other: number, name: Part) => {
      if (other >= d) return
      d = other
      part = name
    }

    if (stage === 'hatchling') {
      const zigzag = Math.abs((((x + z) / 0.44) % 2 + 2) % 2 - 1)
      add(Math.max(block(x, y, z, [0, -0.5, 0], [0.82, 0.66, 0.66], 0.12), (y + 0.12 - zigzag * 0.2) * 0.7), 'shell')
      add(stud(x, y, z, 0.98, 0.26, 0.1), 'skin')
      return d
    }

    add(block(x, y, z, [0, -0.44, 0], [0.46, 0.4, 0.28], 0.04), 'shirt')
    const angle = angles[x < 0 ? 0 : 1]
    if (angle) {
      add(arm(side, y, z, angle), 'skin')
      add(leg(side, y, z, angle), 'legs')
    }

    if (stage === 'kid') {
      add(stud(x, y, z, 0.98, 0.26, 0.1), 'skin')
      add(block(side, y, z, [0.44, 1.08, 0], [0.06, 0.2, 0.06], 0.01), 'skin')
      add(block(side, y, z, [0.44, 1.3, 0], [0.13, 0.12, 0.13], 0.03), 'tip')
      return d
    }

    add(block(side, y, z, [0.48, 1.0, 0], [0.17, 0.2, 0.14], 0.03), 'skin')
    add(block(side, y, z, [0.55, 1.22, 0], [0.09, 0.14, 0.11], 0.02), 'skin')
    add(block(x, y, z, [0, 0.62, -0.58], [0.1, 0.2, 0.14], 0.02), 'horn')
    add(block(x, y, z, [0, 0.12, -0.58], [0.1, 0.16, 0.14], 0.02), 'horn')
    add(block(x, y, z, [0, -0.7, -0.5], [0.11, 0.11, 0.32], 0.03), 'skin')
    if (stage === 'adult') {
      add(stud(x, y, z, 0.98, 0.24, 0.1), 'skin')
      return d
    }

    add(block(x, y, z, [0, 0.98, 0], [0.3, 0.1, 0.3], 0.01), 'gold')
    add(block(side, y, z, [0.23, 1.18, 0], [0.07, 0.14, 0.3], 0.01), 'gold')
    add(block(x, y, z, [0, 1.2, 0], [0.07, 0.2, 0.3], 0.01), 'gold')
    add(block(x, y, z, [0, -0.3, 0.42], [0.26, 0.26, 0.14], 0.04), 'shell')
    return d
  }

  const mouthCurve = (x: number) => {
    if (eyes === 'narrow') return 0.1
    return eyes === 'angry' || eyes === 'wild' ? 0.16 - 2.2 * x * x : 0.08 + 3.2 * x * x
  }

  function face(x: number, y: number): Rgb | null {
    const side = Math.abs(x)
    const ex = side - 0.37
    const ey = y - 0.545
    if (eyes === 'smile' || eyes === 'closed') {
      const curve = eyes === 'smile' ? 0.08 - 5 * ex * ex : -0.02
      if (Math.abs(ex) < 0.17 && Math.abs(ey - curve) < 0.065) return INK
    } else {
      const lid = eyes === 'narrow' ? 0.09 : eyes === 'angry' ? 0.08 + ex * 0.8 : 1
      if (Math.abs(ex) < 0.11 && Math.abs(ey) < 0.185 && ey < lid) {
        if (eyes === 'wild') return Math.hypot(ex, ey) < 0.07 ? INK : [255, 236, 120]
        return Math.abs(x - Math.sign(x) * 0.37 + 0.04) < 0.06 && Math.abs(ey - (lid < 1 ? -0.04 : 0.11)) < 0.075 ? WHITE : INK
      }
      if (lid < 1 && Math.abs(ex) < 0.18 && ey >= lid && ey < lid + 0.09) return INK
    }
    if (Math.abs(side - 0.52) < 0.08 && Math.abs(y - 0.24) < 0.06) return BLUSH
    if (mouthOpen && side < 0.15 && Math.abs(y - 0.14) < 0.1) return [150, 30, 60]
    if (!mouthOpen && side < 0.26 && Math.abs(y - mouthCurve(x)) < 0.06) return INK
    return null
  }

  function color(x: number, y: number, z: number): Rgb {
    distance(x, y, z)
    return (part === 'skin' && z > HEAD_FRONT - 0.08 && face(x, y + drop)) || colors[part]
  }

  return { distance, color }
}
