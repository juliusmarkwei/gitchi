import { findRoot, readActivity } from './git.ts'
import type { Exec } from './git.ts'
import { summarize } from './pet.ts'
import type { Pet, Summary } from './pet.ts'

export const STALE_MS = 60_000

export interface Host {
  home: string
  now: number
  exec: Exec
  readSaved: () => Promise<string>
  save: (text: string) => Promise<unknown>
}

interface Saved {
  at: number
  summary: Summary | null
}

export async function loadSummary({ home, now, exec, readSaved, save }: Host, pet: Pet, force = false): Promise<Summary | null> {
  const saved: Saved = await readSaved().then(JSON.parse).catch(() => ({ at: 0, summary: null }))
  if (!force && now - saved.at < STALE_MS) return saved.summary

  await save(JSON.stringify({ ...saved, at: now }))
  const root = pet.root ?? (await findRoot(exec, home))
  if (!root) return null
  const summary = summarize(pet, await readActivity(exec, root, now), now)
  await save(JSON.stringify({ at: now, summary }))
  return summary
}
