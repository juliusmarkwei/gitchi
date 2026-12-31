import { writeFileSync } from 'node:fs'
import { drawPixels } from '../src/render.ts'
import type { Pose } from '../src/model.ts'

const [file = 'picture.svg', size = '14', ...poses] = process.argv.slice(2)
const rows = Number(size)
const [w, h] = [6, 12]
const gap = 2
let body = ''
const list: Pose[] = poses.map(text => {
  const [stage, mood, yaw, eyes = 'open'] = text.split(',')
  return { stage, mood, yaw: Number(yaw), eyes, mouthOpen: false } as Pose
})
const wide = rows * 2 + gap * 2
list.forEach((pose, index) =>
  drawPixels(pose, rows * 2 + 4, rows, 4).forEach((line, y) =>
    line.forEach((pixel, x) => {
      if (!pixel) return
      body += `<rect x="${(index * wide + x) * w}" y="${y * h}" width="${w + 0.3}" height="${h + 0.3}" fill="rgb(${pixel.map(Math.round)})"/>`
    }),
  ),
)
const [width, height] = [list.length * wide * w, rows * h]
writeFileSync(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 ${width + 24} ${height + 24}" width="${width + 24}" height="${height + 24}"><rect x="-12" y="-12" width="${width + 24}" height="${height + 24}" rx="14" fill="#16141f"/>${body}</svg>`)
