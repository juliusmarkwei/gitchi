import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { EYES, FUR } from './model.ts'
import type { Pose } from './model.ts'
import { describePet } from './pet.ts'
import type { Mood, Stage } from './pet.ts'
import { drawPixels, turn } from './render.ts'
import { exec, inHome, loadPet } from './store.ts'
import { loadSummary } from './summary.ts'
import { HEARTBEAT_FILE, HEARTBEAT_MS, TERMINALS } from './terminals.ts'
import { purr } from './words.ts'

const WIDTH = 99
const HEIGHT = 90
const TURN_FRAMES = 48
const REACTION_FRAMES = 8
const BLINKS = [5, 43]
const HEIGHTS = { small: 72, medium: 110, large: 170 }

function toBase64(poses: Pose[]) {
  const bytes = Buffer.alloc(poses.length * WIDTH * HEIGHT * 4)
  poses.forEach((pose, index) =>
    drawPixels(pose, WIDTH, HEIGHT, 2, 1).flat().forEach((pixel, i) => {
      if (pixel) bytes.set([...pixel.map(Math.round), 255], (index * WIDTH * HEIGHT + i) * 4)
    }))
  return bytes.toString('base64')
}

function drawFrames(stage: Stage, mood: Mood) {
  const pose = { stage, mood, mouthOpen: false }
  const reaction = (mouthOpen: (i: number) => boolean) =>
    Array.from({ length: REACTION_FRAMES }, (_, i): Pose => ({
      stage,
      mood: 'ecstatic',
      yaw: Math.sin((i / REACTION_FRAMES) * Math.PI * 2) * 0.35,
      eyes: 'smile',
      mouthOpen: mouthOpen(i),
    }))
  return {
    width: WIDTH,
    height: HEIGHT,
    turn: toBase64(Array.from({ length: TURN_FRAMES }, (_, i) => ({
      ...pose,
      yaw: turn(i, TURN_FRAMES),
      eyes: BLINKS.includes(i) ? 'closed' as const : EYES[mood],
    }))),
    purr: toBase64(reaction(() => false)),
    nom: toBase64(reaction(i => i % 4 < 2)),
  }
}

export async function runFloat(binary: string) {
  const window = spawn(binary, { stdio: ['pipe', 'ignore', 'inherit'] })
  const heartbeat = inHome(HEARTBEAT_FILE)
  window.on('error', error => {
    console.error(`gitchi: ${error.message}`)
    process.exit(1)
  })
  window.on('exit', () => process.exit(1))
  window.stdin.on('error', () => process.exit(1))
  process.on('exit', () => rmSync(heartbeat, { force: true }))
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0))

  let drawn = ''
  let sent = ''
  let eaten = Infinity

  const update = async () => {
    const pet = await loadPet()
    const summary = await loadSummary({
      home: homedir(),
      now: Date.now(),
      exec,
      readSaved: () => readFile(inHome('summary.json'), 'utf8'),
      save: text => writeFile(inHome('summary.json'), text),
    }, pet)
    if (!summary) return
    const { name, stage, mood, eaten: meals } = describePet(pet, summary, Date.now())
    const look = `${stage} ${mood}`
    const state = {
      name,
      mood,
      purr: purr(mood),
      color: FUR[mood],
      position: pet.position ?? 'bottom-right',
      height: HEIGHTS[pet.size ?? 'medium'],
      terminals: TERMINALS,
    }
    const isFed = meals > eaten
    eaten = meals
    if (!isFed && look === drawn && JSON.stringify(state) === sent) return
    window.stdin.write(`${JSON.stringify({ ...state, isFed, frames: look === drawn ? undefined : drawFrames(stage, mood) })}\n`)
    drawn = look
    sent = JSON.stringify(state)
  }

  const beat = async () => {
    await update().catch(error => console.error(`gitchi: ${error.message}`))
    await writeFile(heartbeat, String(process.pid))
    setTimeout(beat, HEARTBEAT_MS)
  }
  await beat()
}
