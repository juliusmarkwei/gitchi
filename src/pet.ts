import type { Activity, Commit } from './git.ts'

export type Stage = 'hatchling' | 'kid' | 'adult' | 'elder'
export type Mood = 'ecstatic' | 'happy' | 'suspicious' | 'peckish' | 'grumpy' | 'feral'

export const POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'off'] as const
export type Position = (typeof POSITIONS)[number]

export interface Pet {
  name: string
  hatchedAt: number
  root?: string
  position?: Position
}

export interface Summary {
  lastMeal: { time: number; repo: string } | null
  eaten: number
  streak: number
  unpushed: number
}

export type Status = ReturnType<typeof describePet>

const HOUR = 3_600_000
const STARVING_HOURS = 96
const HATCHLING: { name: Stage; at: number } = { name: 'hatchling', at: 0 }
const STAGES = [
  HATCHLING,
  { name: 'kid', at: 10 },
  { name: 'adult', at: 50 },
  { name: 'elder', at: 200 },
] satisfies { name: Stage; at: number }[]

export const hatch = (now: number): Pet => ({ name: 'Gitchi', hatchedAt: now })

export const isPosition = (value: unknown): value is Position => POSITIONS.includes(value as Position)

export function parsePet(raw: string): Pet {
  const pet = JSON.parse(raw)
  if (typeof pet?.name !== 'string' || !Number.isFinite(pet.hatchedAt)) throw new Error('pet.json is not a valid pet file')
  return pet
}

export type Options = Partial<Record<'name' | 'root' | 'position', string>>

export function parseOption(text: string): Options | null {
  const [, flag, value] = /^--(name|root|position)(?:\s+|=)(\S.*)$/.exec(text.trim()) ?? []
  return flag && value ? { [flag]: value } : null
}

export function changePet(pet: Pet, { name, root, position }: Options): Pet {
  const next = { ...pet }
  if (name !== undefined) {
    next.name = name.replace(/\p{Cc}/gu, '').trim()
    if (!next.name || next.name.length > 16) throw new Error('Give me a name between 1 and 16 characters')
  }
  if (root !== undefined) next.root = root
  if (position !== undefined) {
    if (!isPosition(position)) throw new Error(`Position must be one of: ${POSITIONS.join(', ')}`)
    next.position = position
  }
  return next
}

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`

export function streakDays(commits: Commit[], now: number) {
  const days = new Set(commits.map(commit => dayKey(new Date(commit.time))))
  const cursor = new Date(now)
  cursor.setHours(12, 0, 0, 0)
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (days.has(dayKey(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

export function summarize(pet: Pet, { commits, unpushed }: Pick<Activity, 'commits' | 'unpushed'>, now: number): Summary {
  const last = commits.at(0)
  return {
    lastMeal: last ? { time: last.time, repo: last.repo } : null,
    eaten: commits.filter(commit => commit.time >= pet.hatchedAt).length,
    streak: streakDays(commits, now),
    unpushed: unpushed.length,
  }
}

function moodFor(hours: number, unpushed: number): Mood {
  if (hours >= STARVING_HOURS) return 'feral'
  if (hours >= 48) return 'grumpy'
  if (hours >= 24) return 'peckish'
  if (unpushed > 0) return 'suspicious'
  return hours < 4 ? 'ecstatic' : 'happy'
}

export function describePet(pet: Pet, summary: Summary, now: number) {
  const hours = summary.lastMeal ? Math.max(0, (now - summary.lastMeal.time) / HOUR) : Infinity
  const stage = STAGES.findLastIndex(({ at }) => summary.eaten >= at)
  return {
    ...summary,
    name: pet.name,
    stage: (STAGES[stage] ?? HATCHLING).name,
    nextStage: STAGES.at(stage + 1) ?? null,
    mood: moodFor(hours, summary.unpushed),
    fullness: Math.max(0, 1 - hours / STARVING_HOURS),
    hoursSinceMeal: hours,
  }
}
