import { ACTIONS, isAction } from './behavior.ts'
import type { Action } from './behavior.ts'
import { BEHAVIORS, parseOptions, POSITIONS, SIZES, SOUNDS } from './pet.ts'
import type { Options, Pet } from './pet.ts'

export const ACTION_FILE = 'action.json'

export type Order = { action: Action; at: number }

export type Command = { action: Action } | { options: Options }

export function parseCommand(text: string): Command | null {
  const word = text.trim()
  if (isAction(word)) return { action: word }
  const options = parseOptions(word)
  return options && { options }
}

export function parseOrder(raw: string): Order | null {
  try {
    const order = JSON.parse(raw)
    return isAction(order.action) && Number.isFinite(order.at) ? { action: order.action, at: order.at } : null
  } catch {
    return null
  }
}

const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).replace('-', ' ')

export function buildMenu({ size = 'medium', behavior = 'lively', position = 'bottom-right', sound = 'on' }: Pet) {
  const choices = (flag: string, values: readonly string[], current: string) =>
    values.map(value => ({ title: title(value), command: `--${flag} ${value}`, isOn: value === current }))
  return [
    ...ACTIONS.map(action => ({ title: title(action), command: action })),
    { title: 'Behavior', items: choices('behavior', BEHAVIORS, behavior) },
    { title: 'Size', items: choices('size', SIZES, size) },
    { title: 'Position', items: choices('position', POSITIONS, position) },
    { title: 'Sound', items: choices('sound', SOUNDS, sound) },
  ]
}
