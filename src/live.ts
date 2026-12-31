import { emitKeypressEvents } from 'node:readline'
import type { Status } from './pet.ts'
import { turn } from './render.ts'
import { dim, drawPet, drawStats } from './view.ts'
import type { Reaction } from './view.ts'
import { plural, purr, quip } from './words.ts'

const FRAME_MS = 100
const REFRESH_MS = 5000
const STEPS = 90

export async function runLive(readStatus: () => Promise<Status>) {
  let status = await readStatus()
  let tick = 0
  let reaction: Reaction = null
  let reactionEnds = 0
  let speech = ''
  let warning = ''

  const react = (name: Reaction, text: string, ms: number) => {
    reaction = name
    speech = text
    reactionEnds = Date.now() + ms
  }

  const draw = () => {
    if (reaction && Date.now() > reactionEnds) reaction = null
    const stats = drawStats(status)
    const rows = Math.max(7, Math.min(18, (process.stdout.rows ?? 24) - stats.length - 6))
    const yaw = reaction ? Math.sin(tick / 2) * 0.4 : turn(tick % STEPS, STEPS)
    const lines = [
      '',
      `  "${reaction ? speech : quip(status.mood, Math.floor(tick / 90))}"`,
      ...drawPet(status, rows, { yaw, reaction, tick }).map(line => `  ${line}`),
      '',
      ...stats.map(line => `  ${line}`),
      '',
      dim('  p pet   q quit'),
      ...(warning ? [`  ${warning}`] : []),
    ]
    process.stdout.write(`\x1b[H${lines.map(line => `${line}\x1b[K`).join('\n')}\x1b[J`)
    tick++
  }

  const refresh = async () => {
    try {
      const next = await readStatus()
      const meals = next.eaten - status.eaten
      if (meals > 0 && next.stage !== status.stage) react('nom', `I evolved! I am a ${next.stage} now.`, 6000)
      else if (meals > 0) react('nom', `Nom! ${plural(meals, 'fresh commit')}.`, 4000)
      status = next
      warning = ''
    } catch (error) {
      warning = `Could not check for commits: ${error instanceof Error ? error.message : error}`
    }
    setTimeout(refresh, REFRESH_MS)
  }

  process.stdout.write('\x1b[?1049h\x1b[?25l')
  process.on('exit', () => process.stdout.write('\x1b[?25h\x1b[?1049l'))
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0))

  emitKeypressEvents(process.stdin)
  process.stdin.setRawMode(true)
  process.stdin.on('keypress', (_, key: { name?: string; ctrl?: boolean }) => {
    if (key.name === 'q' || (key.ctrl && key.name === 'c')) process.exit(0)
    if (key.name === 'p') react('purr', purr(status.mood), 2500)
  })

  draw()
  setInterval(draw, FRAME_MS)
  setTimeout(refresh, REFRESH_MS)
}
