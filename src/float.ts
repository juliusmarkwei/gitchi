import { spawn } from 'node:child_process'
import { rmSync, watch } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline'
import { carryOn, MOTIONS, obey, poseFor, rest, start, stroke } from './behavior.ts'
import type { Act, Clip } from './behavior.ts'
import { ACTION_FILE, buildMenu, parseCommand, parseOrder } from './command.ts'
import { FUR } from './model.ts'
import { changePet, describePet } from './pet.ts'
import type { Mood, Pet, Stage } from './pet.ts'
import { drawPixels } from './render.ts'
import { makeSound } from './sound.ts'
import { exec, inHome, loadPet, savePet } from './store.ts'
import { loadSummary } from './summary.ts'
import { HEARTBEAT_FILE, HEARTBEAT_MS, TERMINALS } from './terminals.ts'
import { purr } from './words.ts'

const WIDTH = 99
const HEIGHT = 90
const THINK_MS = 500
const HEIGHTS = { small: 72, medium: 110, large: 170 }

function drawClips(stage: Stage, mood: Mood) {
  const drawn = new Map<string, Buffer>()
  const draw = (clip: Clip, frame: number, isBlink: boolean) => {
    const pose = poseFor(clip, frame, stage, mood, isBlink)
    const key = JSON.stringify(pose)
    const bytes = drawn.get(key) ?? Buffer.alloc(WIDTH * HEIGHT * 4)
    if (!drawn.has(key)) {
      drawPixels(pose, WIDTH, HEIGHT, 2, 1).flat().forEach((pixel, i) => {
        if (pixel) bytes.set([...pixel.map(Math.round), 255], i * 4)
      })
      drawn.set(key, bytes)
    }
    return bytes
  }
  const drawAll = (isBlink: boolean) =>
    Object.fromEntries((Object.keys(MOTIONS) as Clip[]).map(clip => {
      const frames = Array.from({ length: MOTIONS[clip].frames }, (_, frame) => draw(clip, frame, isBlink))
      return [clip, Buffer.concat(frames).toString('base64')]
    }))
  return { width: WIDTH, height: HEIGHT, frames: drawAll(false), blinks: drawAll(true) }
}

export async function runFloat(binary: string) {
  const window = spawn(binary, { stdio: ['pipe', 'pipe', 'inherit'] })
  const heartbeat = inHome(HEARTBEAT_FILE)
  window.on('error', error => {
    console.error(`gitchi: ${error.message}`)
    process.exit(1)
  })
  window.on('exit', () => process.exit(1))
  window.stdin.on('error', () => process.exit(1))
  process.on('exit', () => rmSync(heartbeat, { force: true }))
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0))

  const send = (message: object) => window.stdin.write(`${JSON.stringify(message)}\n`)
  let pet: Pet = await loadPet()
  let mood: Mood = 'happy'
  let act: Act = rest('lively', Date.now())
  let drawn = ''
  let sent = ''
  let eaten = Infinity
  let lastOrder = Date.now()

  const play = (next: Act, isAsked: boolean) => {
    act = next
    const { fps, hop, travel } = MOTIONS[act.clip]
    const text = { purr: purr(mood), cuddle: purr(mood), nom: 'Nom!', sleep: 'Zzz' }[act.clip as string]
    send({ act: { clip: act.clip, seconds: (act.end - act.start) / 1000, fps, hop, travel, text, isAsked } })
  }

  const update = async () => {
    pet = await loadPet()
    const summary = await loadSummary({
      home: homedir(),
      now: Date.now(),
      exec,
      readSaved: () => readFile(inHome('summary.json'), 'utf8'),
      save: text => writeFile(inHome('summary.json'), text),
    }, pet)
    if (!summary) return
    const status = describePet(pet, summary, Date.now())
    mood = status.mood
    const look = {
      name: pet.name,
      mood,
      color: FUR[mood],
      position: pet.position ?? 'bottom-right',
      height: HEIGHTS[pet.size ?? 'medium'],
      terminals: TERMINALS,
      menu: buildMenu(pet),
    }
    const shape = `${status.stage} ${mood}`
    if (shape !== drawn) send({ clips: drawClips(status.stage, mood) })
    if (JSON.stringify(look) !== sent) send({ look })
    if (status.eaten > eaten) {
      play(start('nom', Date.now()), true)
      if (pet.sound !== 'off' && look.position !== 'off') send({ sound: makeSound().toString('base64') })
    }
    drawn = shape
    sent = JSON.stringify(look)
    eaten = status.eaten
  }

  let queue = Promise.resolve()
  const enqueue = (job: () => Promise<void>) => (queue = queue.then(job).catch(error => console.error(`gitchi: ${error.message}`)))

  const readOrder = async () => {
    const order = parseOrder(await readFile(inHome(ACTION_FILE), 'utf8').catch(() => ''))
    if (!order || order.at <= lastOrder) return
    lastOrder = order.at
    play(obey(order.action, pet.behavior ?? 'lively', Date.now()), true)
  }

  createInterface({ input: window.stdout }).on('line', line => {
    if (line === 'stroke') return play(stroke(act, Date.now()), true)
    const command = parseCommand(line)
    if (!command) return
    if ('action' in command) return play(obey(command.action, pet.behavior ?? 'lively', Date.now()), true)
    enqueue(async () => {
      await savePet(changePet(await loadPet(), command.options))
      await update()
    })
  })

  const think = () => {
    const next = carryOn(act, mood, pet.behavior ?? 'lively', Date.now())
    if (next !== act) play(next, next === act.then)
  }

  const beat = async () => {
    await enqueue(update)
    await writeFile(heartbeat, String(process.pid)).catch(error => console.error(`gitchi: ${error.message}`))
    setTimeout(beat, HEARTBEAT_MS)
  }

  await beat()
  watch(inHome('.'), (_, name) => {
    if (name === ACTION_FILE) enqueue(readOrder)
    if (name === 'pet.json') enqueue(update)
  })
  setInterval(think, THINK_MS)
}
