import type { ClientModule } from 'claude-code'

import { EYES, FUR } from '../src/model.ts'
import type { Rgb } from '../src/model.ts'
import type { Mood, Size, Stage } from '../src/pet.ts'
import { drawPixels, toCells, turn } from '../src/render.ts'
import type { Cell } from '../src/render.ts'
import { purr } from '../src/words.ts'
import { measure } from './size.ts'

const FRAME_MS = 250
const STEPS = 32
const REACTION_FRAMES = 12

type Props = { name: string; stage: Stage; mood: Mood; eaten: number; size: Size }
type State = { tick: number; eaten: number; reaction: 'purr' | 'nom' | null; until: number; isHovered: boolean }

const frames = new Map<string, Cell[][]>()

function frame(size: Size, stage: Stage, mood: Mood, step: number, reaction: State['reaction']) {
  const key = [size, stage, mood, step, reaction].join()
  const saved = frames.get(key)
  if (saved) return saved
  const isBlinking = !reaction && step % 16 === 5
  const pose = {
    stage,
    mood: reaction ? 'ecstatic' : mood,
    yaw: reaction ? Math.sin(step) * 0.35 : turn(step, STEPS),
    eyes: reaction ? 'smile' : isBlinking ? 'closed' : EYES[mood],
    mouthOpen: reaction === 'nom' && step % 2 === 0,
  } as const
  const { columns, modelRows } = measure(size)
  const cells = toCells(drawPixels(pose, columns * 2, modelRows * 2, 1))
  if (frames.size > 300) frames.clear()
  frames.set(key, cells)
  return cells
}

const hex = (color?: Rgb) => color && (`#${color.map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('')}` as const)

const Pet: ClientModule<Props, State> = ({ name, stage, mood, eaten, size }, surface) => {
  const { columns } = measure(size)
  const { Box, Text } = surface.elements
  const state = surface.state ?? { tick: 0, eaten, reaction: null, until: 0, isHovered: false }
  const patch = (change: Partial<State>) => surface.setState({ ...(surface.state ?? state), ...change })

  if (!surface.state) {
    surface.setState(state)
    surface.every(FRAME_MS, () => {
      const { tick, reaction, until } = surface.state ?? state
      if (!surface.isWindowFocused || (surface.isMotionReduced && !reaction)) return
      patch({ tick: tick + 1, reaction: tick < until ? reaction : null })
    })
    surface.onPointer(({ type }) => {
      const { tick } = surface.state ?? state
      if (type === 'down') patch({ reaction: 'purr', until: tick + REACTION_FRAMES })
      if (type === 'enter' || type === 'leave') patch({ isHovered: type === 'enter' })
    })
  }
  if (eaten !== state.eaten) {
    patch(eaten > state.eaten ? { eaten, reaction: 'nom', until: state.tick + REACTION_FRAMES } : { eaten })
  }

  const label = state.reaction === 'nom' ? 'Nom!' : state.reaction === 'purr' ? purr(mood) : state.isHovered ? mood : name
  return (
    <Box flexDirection="column" width={columns}>
      {frame(size, stage, mood, state.tick % STEPS, state.reaction).map(row => (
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
