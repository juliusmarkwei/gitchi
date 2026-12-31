import type { ClientModule } from 'claude-code'

import { carryOn, frameAt, isBlinking, obey, poseFor, rest, start, stroke } from '../src/behavior.ts'
import type { Act } from '../src/behavior.ts'
import type { Order } from '../src/command.ts'
import { FUR } from '../src/model.ts'
import type { Rgb } from '../src/model.ts'
import type { Behavior, Mood, Size, Stage } from '../src/pet.ts'
import { drawPixels, toCells } from '../src/render.ts'
import type { Cell } from '../src/render.ts'
import { purr } from '../src/words.ts'
import { measure } from './size.ts'

const FRAME_MS = 250

type Props = { name: string; stage: Stage; mood: Mood; eaten: number; size: Size; behavior: Behavior; order: Order | null }
type State = { now: number; act: Act; eaten: number; orderedAt: number; isHovered: boolean }

const frames = new Map<string, Cell[][]>()

function frame(size: Size, stage: Stage, mood: Mood, { act, now }: State) {
  const pose = poseFor(act.clip, frameAt(act, now), stage, mood, isBlinking(now))
  const key = size + JSON.stringify(pose)
  const saved = frames.get(key)
  if (saved) return saved
  const { columns, modelRows } = measure(size)
  const cells = toCells(drawPixels(pose, columns * 2, modelRows * 2, 1))
  if (frames.size > 300) frames.clear()
  frames.set(key, cells)
  return cells
}

const hex = (color?: Rgb) => color && (`#${color.map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('')}` as const)

const Pet: ClientModule<Props, State> = ({ name, stage, mood, eaten, size, behavior, order }, surface) => {
  const { columns } = measure(size)
  const { Box, Text } = surface.elements
  const now = Date.now()
  const state = surface.state ?? { now, act: rest(behavior, now), eaten, orderedAt: order?.at ?? 0, isHovered: false }
  const patch = (change: Partial<State>) => surface.setState({ ...(surface.state ?? state), ...change })

  if (!surface.state) {
    surface.setState(state)
    surface.every(FRAME_MS, () => {
      const { act } = surface.state ?? state
      if (surface.isWindowFocused && (!surface.isMotionReduced || act.clip !== 'idle')) patch({ now: Date.now() })
    })
    surface.onPointer(({ type }) => {
      if (type === 'down') patch({ now: Date.now(), act: stroke((surface.state ?? state).act, Date.now()) })
      if (type === 'enter' || type === 'leave') patch({ isHovered: type === 'enter' })
    })
  }

  const next = carryOn(state.act, mood, surface.isMotionReduced ? 'still' : behavior, state.now)
  if (order && order.at > state.orderedAt) patch({ now, orderedAt: order.at, act: obey(order.action, behavior, now) })
  else if (eaten !== state.eaten) patch({ now, eaten, act: eaten > state.eaten ? start('nom', now) : state.act })
  else if (next !== state.act) patch({ act: next })

  const words = { nom: 'Nom!', purr: purr(mood), cuddle: purr(mood), sleep: 'Zzz' }[state.act.clip as string]
  const label = words ?? (state.isHovered ? mood : name)
  return (
    <Box flexDirection="column" width={columns}>
      {frame(size, stage, mood, state).map(row => (
        <Box>
          {row.map(({ glyph, front, back }) => (
            <Text color={hex(front)} backgroundColor={hex(back)}>
              {glyph}
            </Text>
          ))}
        </Box>
      ))}
      <Box justifyContent="center" width={columns}>
        <Text color={hex(FUR[mood])}>{label.slice(0, columns)}</Text>
      </Box>
    </Box>
  )
}

export default Pet
