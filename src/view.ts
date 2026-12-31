import { EYES, FUR } from './model.ts'
import type { Rgb } from './model.ts'
import type { Status } from './pet.ts'
import { drawPixels, toCells } from './render.ts'
import { ago, facts, quip } from './words.ts'

export type Reaction = 'purr' | 'nom' | null

const isColorful = process.stdout.isTTY && !process.env.NO_COLOR
const isTruecolor = /truecolor|24bit/.test(process.env.COLORTERM ?? '')

function code(layer: 38 | 48, color: Rgb) {
  if (isTruecolor) return `${layer};2;${color.map(Math.round).join(';')}`
  const [r, g, b] = color.map(channel => Math.round((channel / 255) * 5)) as Rgb
  return `${layer};5;${16 + 36 * r + 6 * g + b}`
}

export const tint = (color: Rgb, text: string) => (isColorful ? `\x1b[${code(38, color)}m${text}\x1b[0m` : text)
export const dim = (text: string) => (isColorful ? `\x1b[2m${text}\x1b[0m` : text)

export function drawPet(status: Status, rows: number, { yaw = -0.35, reaction = null, tick = 0 }: { yaw?: number; reaction?: Reaction; tick?: number } = {}) {
  if (!isColorful) return []
  const eyes = reaction ? 'smile' : tick % 40 > 37 ? 'closed' : EYES[status.mood]
  const pose = { stage: status.stage, mood: reaction ? 'ecstatic' : status.mood, yaw, eyes, mouthOpen: reaction === 'nom' && tick % 4 < 2 } as const
  return toCells(drawPixels(pose, rows * 4 + 4, rows * 2)).map(row =>
    `${row.map(({ glyph, front, back }) =>
      `\x1b[0${front ? `;${code(38, front)}` : ''}${back ? `;${code(48, back)}` : ''}m${glyph}`).join('')}\x1b[0m`)
}

export function drawStats(status: Status) {
  const filled = Math.round(status.fullness * 20)
  const row = (label: string, value: string) => `${dim(label.padEnd(11))}${value}`
  return [
    `${tint(FUR[status.mood], status.name)} the ${status.stage}, ${status.mood}`,
    row('fullness', tint(FUR[status.mood], '█'.repeat(filled)) + dim('░'.repeat(20 - filled))),
    ...facts(status).map(([label, value]) => row(label, value)),
  ]
}

export const drawLine = (status: Status) =>
  `${tint(FUR[status.mood], status.name)} is ${status.mood}: ${quip(status.mood, Math.floor(Math.random() * 3))} ${dim(`last meal ${ago(status.hoursSinceMeal)}`)}`
