import { emitKeypressEvents } from 'node:readline'
import { carryOn, obey, rest, start, stroke } from './behavior.ts'
import type { Act, Action } from './behavior.ts'
import type { Status } from './pet.ts'
import { dim, drawPet, drawStats } from './view.ts'
import { plural, purr, quip } from './words.ts'

const FRAME_MS = 100
const REFRESH_MS = 5000
const KEYS: Record<string, Action> = { w: 'wave', j: 'jump', d: 'dance', r: 'spin', g: 'walk', s: 'sit', z: 'sleep', space: 'stand' }

export async function runLive(readStatus: () => Promise<Status>) {
  let status = await readStatus()
  let tick = 0
  let act: Act = rest('lively', Date.now())
  let speech = ''
  let warning = ''

  const react = (next: Act, text: string) => {
    act = next
    speech = text
  }

  const draw = () => {
    const now = Date.now()
    act = carryOn(act, status.mood, 'lively', now)
    const stats = drawStats(status)
    const rows = Math.max(7, Math.min(18, (process.stdout.rows ?? 24) - stats.length - 6))
    const lines = [
      '',
      `  "${['purr', 'cuddle', 'nom'].includes(act.clip) ? speech : act.clip === 'sleep' ? 'Zzz' : quip(status.mood, Math.floor(tick / 90))}"`,
      ...drawPet(status, rows, act, now).map(line => `  ${line}`),
      '',
      ...stats.map(line => `  ${line}`),
      '',
      dim('  p pet  w wave  j jump  d dance  r spin  g walk  s sit  z sleep  space stand  q quit'),
      ...(warning ? [`  ${warning}`] : []),
    ]
    process.stdout.write(`\x1b[H${lines.map(line => `${line}\x1b[K`).join('\n')}\x1b[J`)
    tick++
  }

  const refresh = async () => {
    try {
      const next = await readStatus()
      const meals = next.eaten - status.eaten
      if (meals > 0 && next.stage !== status.stage) react(start('nom', Date.now(), 6000), `I evolved! I am a ${next.stage} now.`)
      else if (meals > 0) react(start('nom', Date.now(), 4000), `Nom! ${plural(meals, 'fresh commit')}.`)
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
    if (key.name === 'p') react(stroke(act, Date.now()), purr(status.mood))
    const action = KEYS[key.name ?? '']
    if (action) act = obey(action, 'lively', Date.now())
  })

  draw()
  setInterval(draw, FRAME_MS)
  setTimeout(refresh, REFRESH_MS)
}
