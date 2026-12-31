import { writeFileSync } from 'node:fs'
import { poseFor } from '../src/behavior.ts'
import type { Clip } from '../src/behavior.ts'
import type { Mood, Stage } from '../src/pet.ts'
import { drawPixels } from '../src/render.ts'

const [file = 'picture.svg', ...poses] = process.argv.slice(2)
const [columns, rows, size, margin] = [88, 80, 4, 12]
const width = poses.length * columns * size + margin * 2
const height = rows * size + margin * 2

const body = poses.flatMap((text, index) => {
  const [stage, mood, clip, frame] = text.split(',')
  const pose = poseFor(clip as Clip, Number(frame), stage as Stage, mood as Mood)
  return drawPixels(pose, columns, rows, 4, 1).flatMap((line, y) =>
    line.map((pixel, x) => pixel &&
      `<rect x="${margin + (index * columns + x) * size}" y="${margin + y * size}" width="${size + 0.2}" height="${size + 0.2}" fill="rgb(${pixel.map(Math.round)})"/>`))
})

writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="14" fill="#16141f"/>${body.filter(Boolean).join('')}</svg>`)
