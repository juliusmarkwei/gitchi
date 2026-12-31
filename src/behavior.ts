import { EYES } from './model.ts'
import type { Pose } from './model.ts'
import type { Behavior, Mood, Stage } from './pet.ts'

export const ACTIONS = ['wave', 'jump', 'dance', 'spin', 'walk', 'sit', 'sleep', 'stand'] as const
export type Action = (typeof ACTIONS)[number]
export type Clip = Exclude<Action, 'stand'> | 'idle' | 'purr' | 'cuddle' | 'nom'

export interface Act {
  clip: Clip
  start: number
  end: number
  then?: Act
}

interface Motion {
  frames: number
  fps: number
  ms: number
  hop: number
  travel: number
}

export const GAZES = 9
const WALK_FRAMES = 8
const HOLD_MS = 8 * 3_600_000

export const MOTIONS: Record<Clip, Motion> = {
  idle: { frames: GAZES, fps: 0, ms: 0, hop: 0, travel: 0 },
  wave: { frames: 6, fps: 10, ms: 2400, hop: 0, travel: 0 },
  jump: { frames: 6, fps: 10, ms: 1800, hop: 0.28, travel: 0 },
  dance: { frames: 8, fps: 10, ms: 4800, hop: 0.06, travel: 0 },
  spin: { frames: 16, fps: 12, ms: 2667, hop: 0, travel: 0 },
  walk: { frames: WALK_FRAMES * 2, fps: 10, ms: 6400, hop: 0.03, travel: 1.4 },
  sit: { frames: 1, fps: 1, ms: 14_000, hop: 0, travel: 0 },
  sleep: { frames: 1, fps: 1, ms: 40_000, hop: 0, travel: 0 },
  purr: { frames: 6, fps: 10, ms: 2400, hop: 0, travel: 0 },
  cuddle: { frames: 6, fps: 10, ms: 2400, hop: 0, travel: 0 },
  nom: { frames: 4, fps: 6, ms: 3000, hop: 0, travel: 0 },
}

const HABITS: Record<Mood, Clip[]> = {
  ecstatic: ['dance', 'jump', 'wave', 'walk', 'spin'],
  happy: ['wave', 'walk', 'walk', 'jump', 'sit'],
  suspicious: ['walk', 'walk', 'sit', 'wave'],
  peckish: ['sit', 'walk', 'wave', 'sleep'],
  grumpy: ['sit', 'sleep', 'walk'],
  feral: ['walk', 'spin', 'jump', 'walk'],
}

const PAUSES: Record<Behavior, [number, number]> = { lively: [6000, 14_000], calm: [30_000, 70_000], still: [HOLD_MS, HOLD_MS] }

export const isAction = (value: string): value is Action => ACTIONS.includes(value as Action)

export const start = (clip: Clip, now: number, ms = MOTIONS[clip].ms): Act => ({ clip, start: now, end: now + ms })

export function rest(behavior: Behavior, now: number, random = Math.random): Act {
  const [least, most] = PAUSES[behavior]
  return start('idle', now, least + random() * (most - least))
}

export function obey(action: Action, behavior: Behavior, now: number): Act {
  if (action === 'stand') return rest(behavior, now)
  return start(action, now, action === 'sit' || action === 'sleep' ? HOLD_MS : undefined)
}

export function stroke(act: Act, now: number): Act {
  if (act.clip === 'cuddle') return { ...start('cuddle', now), then: act.then }
  return act.clip === 'sit' || act.clip === 'sleep' ? { ...start('cuddle', now), then: act } : start('purr', now)
}

export function carryOn(act: Act, mood: Mood, behavior: Behavior, now: number, random = Math.random): Act {
  if (now < act.end) return act
  if (act.then && now < act.then.end) return act.then
  if (act.clip !== 'idle' || behavior === 'still') return rest(behavior, now, random)
  const hour = new Date(now).getHours()
  const habits = HABITS[mood].filter(clip => behavior === 'lively' || clip !== 'walk')
  const choices: Clip[] = hour >= 23 || hour < 6 ? [...habits, 'sleep', 'sleep', 'sleep'] : habits
  return start(choices[Math.floor(random() * choices.length)] ?? 'wave', now)
}

const GLANCES = [4, 4, 4, 5, 6, 6, 4, 4, 3, 2, 2, 4, 4]

export function frameAt({ clip, start: from, end }: Act, now: number) {
  const elapsed = now - from
  if (clip === 'idle') {
    return GLANCES[Math.floor(elapsed / 900) % GLANCES.length] ?? 4
  }
  const { frames, fps } = MOTIONS[clip]
  const frame = Math.floor((elapsed / 1000) * fps)
  if (clip === 'walk') return (frame % WALK_FRAMES) + (elapsed < (end - from) / 2 ? 0 : WALK_FRAMES)
  return frame % frames
}

const BLINK_SLOT_MS = 3000
const BLINK_MS = 250

function scatter(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43_758.5453
  return value - Math.floor(value)
}

export function isBlinking(now: number) {
  const slot = Math.floor(now / BLINK_SLOT_MS)
  const since = now - slot * BLINK_SLOT_MS - scatter(slot) * (BLINK_SLOT_MS - BLINK_MS * 3)
  const isDouble = scatter(slot + 0.5) > 0.75
  return (since >= 0 && since < BLINK_MS) || (isDouble && since >= BLINK_MS * 2 && since < BLINK_MS * 3)
}

export function poseFor(clip: Clip, frame: number, stage: Stage, mood: Mood, isBlink = false): Pose {
  const wave = Math.sin((frame / MOTIONS[clip].frames) * Math.PI * 2)
  const base: Pose = { stage, mood, yaw: 0, eyes: isBlink ? 'closed' : EYES[mood], mouthOpen: false }
  switch (clip) {
    case 'idle':
      return { ...base, yaw: (frame - (GAZES - 1) / 2) * 0.22 }
    case 'wave':
      return { ...base, yaw: -0.15, arms: [0.1, 2.35 + wave * 0.4] }
    case 'jump':
      return { ...base, arms: [1.9 + wave * 0.5, 1.9 + wave * 0.5], mouthOpen: true }
    case 'dance':
      return { ...base, yaw: wave * 0.45, eyes: 'smile', arms: [1.4 + wave, 1.4 - wave], legSwing: wave * 0.4 }
    case 'spin':
      return { ...base, yaw: (frame / MOTIONS.spin.frames) * Math.PI * 2, arms: [1.2, 1.2] }
    case 'walk': {
      const stride = Math.sin((frame / WALK_FRAMES) * Math.PI * 2)
      return { ...base, yaw: frame < WALK_FRAMES ? -1.05 : 1.05, armSwing: -stride * 0.6, legSwing: stride * 0.6 }
    }
    case 'sit':
      return { ...base, yaw: -0.3, isSitting: true }
    case 'sleep':
      return { ...base, yaw: -0.3, isSitting: true, eyes: 'closed' }
    case 'purr':
      return { ...base, mood: 'ecstatic', yaw: wave * 0.3, eyes: 'smile', arms: [0.35, 0.35] }
    case 'cuddle':
      return { ...base, mood: 'ecstatic', yaw: -0.3 + wave * 0.2, eyes: 'smile', arms: [0.35, 0.35], isSitting: true }
    case 'nom':
      return { ...base, mood: 'ecstatic', eyes: 'smile', arms: [0.6, 0.6], mouthOpen: frame % 2 === 0 }
  }
}
