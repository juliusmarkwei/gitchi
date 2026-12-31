import { createModel } from './model.ts'
import type { Pose, Rgb } from './model.ts'

export type Pixel = Rgb | null

const TILT = 0.2
const HEIGHT = 2.75
const CENTER = 0.12
const FAR = 1.5
const NEAR_ENOUGH = 0.01
const LIGHT = [-0.45, 0.68, 0.58] as const

export function drawPixels(pose: Pose, width: number, height: number, samples = 2, aspect = 2): Pixel[][] {
  const { distance, color } = createModel(pose)
  const [cosY, sinY, cosT, sinT] = [Math.cos(pose.yaw), Math.sin(pose.yaw), Math.cos(TILT), Math.sin(TILT)]
  const unit = HEIGHT / height

  const at = (sx: number, sy: number, sz: number) => {
    const y = sy * cosT + sz * sinT + CENTER
    const depth = -sy * sinT + sz * cosT
    return [sx * cosY - depth * sinY, y, sx * sinY + depth * cosY] as const
  }

  function trace(sx: number, sy: number): Pixel {
    let sz = FAR
    for (let step = 0; step < 32 && sz > -FAR; step++) {
      const d = distance(...at(sx, sy, sz))
      if (d < NEAR_ENOUGH) return shade(sx, sy, sz, d)
      sz -= d * 0.95
    }
    return null
  }

  function shade(sx: number, sy: number, sz: number, here: number): Rgb {
    const e = 0.01
    const slope = (dx: number, dy: number, dz: number) => distance(...at(sx + dx, sy + dy, sz + dz)) - here
    const [x, y, z] = [slope(e, 0, 0), slope(0, e, 0), slope(0, 0, e)]
    const length = Math.hypot(x, y, z) || 1
    const [nx, ny, nz] = [x / length, y / length, z / length]
    const key = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2])
    const rim = (1 - Math.max(0, nz)) ** 3 * Math.max(0, ny + 0.4) * 0.35
    const light = 0.42 + key * 0.72
    return color(...at(sx, sy, sz)).map(channel => Math.min(255, channel * light + rim * 255)) as Rgb
  }

  return Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, column): Pixel => {
      const hits: Rgb[] = []
      for (let i = 0; i < samples; i++) {
        const hit = trace(
          ((column + (samples > 1 ? 0.25 + (i % 2) * 0.5 : 0.5) - width / 2) * unit) / aspect,
          (height / 2 - row - (i + 0.5) / samples) * unit,
        )
        if (hit) hits.push(hit)
      }
      return hits.length * 2 >= samples && hits.length ? average(hits) : null
    }),
  )
}

function average(colors: Rgb[]): Rgb {
  const total: Rgb = [0, 0, 0]
  for (const [r, g, b] of colors) {
    total[0] += r / colors.length
    total[1] += g / colors.length
    total[2] += b / colors.length
  }
  return total
}

const gap = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

const GLYPHS = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'

function splitCell(corners: Rgb[]) {
  let best = { mask: 15, error: Infinity }
  for (let mask = 8; mask < 16; mask++) {
    const groups = [corners.filter((_, i) => mask & (1 << i)), corners.filter((_, i) => !(mask & (1 << i)))]
    const error = groups.filter(group => group.length).reduce((sum, group) => {
      const middle = average(group)
      return sum + group.reduce((total, color) => total + gap(color, middle), 0)
    }, 0)
    if (error < best.error - 1) best = { mask, error }
  }
  return best.mask
}

export interface Cell {
  glyph: string
  front?: Rgb
  back?: Rgb
}

export function toCells(pixels: Pixel[][]): Cell[][] {
  const rows: Cell[][] = []
  for (let row = 0; row < pixels.length; row += 2) {
    const cells: Cell[] = []
    const [upper = [], lower = []] = pixels.slice(row, row + 2)
    for (let column = 0; column < upper.length; column += 2) {
      const corners = [upper[column], upper[column + 1], lower[column], lower[column + 1]]
      const solid = corners.filter(pixel => pixel != null)
      if (!solid.length) {
        cells.push({ glyph: ' ' })
      } else if (solid.length < 4) {
        const mask = corners.reduce((bits, pixel, i) => bits | (pixel ? 1 << i : 0), 0)
        cells.push({ glyph: GLYPHS.charAt(mask), front: average(solid) })
      } else {
        const mask = splitCell(solid)
        const back = solid.filter((_, i) => !(mask & (1 << i)))
        cells.push({
          glyph: GLYPHS.charAt(mask),
          front: average(solid.filter((_, i) => mask & (1 << i))),
          back: back.length ? average(back) : undefined,
        })
      }
    }
    rows.push(cells)
  }
  return rows
}

export const turn = (step: number, steps: number) => {
  const angle = (step / steps) * Math.PI * 2
  return angle - 0.85 * Math.sin(angle)
}
