import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { ACTIONS } from '../src/behavior.ts'
import { ACTION_FILE, parseCommand, parseOrder } from '../src/command.ts'
import { BEHAVIORS, changePet, describePet, describeSettings, hatch, parsePet, POSITIONS, SIZES } from '../src/pet.ts'
import type { Options, Pet } from '../src/pet.ts'
import { loadSummary, STALE_MS } from '../src/summary.ts'
import { HEARTBEAT_FILE, isAlive, TERMINALS } from '../src/terminals.ts'
import { facts, quip } from '../src/words.ts'
import { measure } from './size.ts'
import type { Scene } from '../types'

const POLL_MS = 3000
const PROMPT_ROWS = 5
const FRONT_ROWS = 8
const NO_FOLDER = 'I cannot find your code folder. Type /gitchi --root <folder>'

const scene = atom({ plugin: 'gitchi', key: 'scene' } as const, null, { shape: 'scene-3' })

async function folder($: EngineInterface) {
  return (await $.env.get('GITCHI_HOME')) ?? `${await $.env.get('HOME')}/.config/gitchi`
}

async function loadPet($: EngineInterface): Promise<Pet> {
  const file = `${await folder($)}/pet.json`
  if (await $.fs.exists(file)) return parsePet(await $.fs.read(file))
  const pet = hatch(await $.clock.now())
  await $.fs.write(file, `${JSON.stringify(pet, null, 2)}\n`)
  return pet
}

async function loadHostSummary($: EngineInterface, pet: Pet, force: boolean) {
  const file = `${await folder($)}/summary.json`
  return loadSummary({
    home: (await $.env.get('HOME')) ?? '',
    now: await $.clock.now(),
    exec: async argv => {
      const { exitCode, stdout, stderr } = await $.process.run(argv)
      if (exitCode !== 0) throw new Error(stderr || `${argv[0]} failed`)
      return stdout.trim()
    },
    readSaved: () => $.fs.read(file),
    save: text => $.fs.write(file, text),
  }, pet, force)
}

async function isOnTerminalWindow($: EngineInterface) {
  if (!TERMINALS.includes((await $.env.get('__CFBundleIdentifier')) ?? '')) return false
  const beat = await $.fs.stat(`${await folder($)}/${HEARTBEAT_FILE}`).catch(() => null)
  return beat !== null && isAlive(beat.mtimeMs, await $.clock.now())
}

function look({ pet, summary, now, order }: Scene) {
  const { name, stage, mood, eaten } = describePet(pet, summary, now)
  return { name, stage, mood, eaten, size: pet.size ?? 'medium', behavior: pet.behavior ?? 'lively', order }
}

function place({ pet: { position = 'bottom-right', size }, isElsewhere }: Scene) {
  const { rows, columns } = measure(size)
  const layer = position === 'off' || isElsewhere ? null : position === 'bottom-right' && rows <= FRONT_ROWS ? 'front' : 'back'
  return { position, rows, columns, layer }
}

const isSame = (a: Scene | null, b: Scene) =>
  a !== null && JSON.stringify({ ...a, now: 0 }) === JSON.stringify({ ...b, now: 0 }) && b.now - a.now < STALE_MS

async function save($: EngineInterface, { root, ...options }: Options) {
  const path = root?.replace(/^~(?=\/|$)/, (await $.env.get('HOME')) ?? '~')
  if (path && !(path.startsWith('/') && (await $.fs.stat(path).catch(() => null))?.kind === 'dir')) {
    throw new Error(`${path} is not a folder. Give me its full path`)
  }
  const pet = changePet(await loadPet($), { ...options, root: path })
  await $.fs.write(`${await folder($)}/pet.json`, `${JSON.stringify(pet, null, 2)}\n`)
  return pet
}

async function refresh($: EngineInterface, force = false) {
  const pet = await loadPet($)
  const summary = await loadHostSummary($, pet, force)
  if (!summary) return
  const order = await $.fs.read(`${await folder($)}/${ACTION_FILE}`).then(parseOrder).catch(() => null)
  const next = { pet, summary, now: await $.clock.now(), isElsewhere: await isOnTerminalWindow($), order }
  if (!isSame(await read($, scene), next)) await update($, scene, () => next)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'gitchi',
      description: 'See how your pet is doing, or tell it what to do',
      argumentHint: `[${ACTIONS.join('|')}] [--position ${POSITIONS.join('|')}] [--size ${SIZES.join('|')}] [--behavior ${BEHAVIORS.join('|')}] [--sound on|off] [--root folder] [--name name]`,
      immediate: true,
    })
    const tick = () => refresh($).catch(error => $.ui.log(`gitchi: ${error.message}`))
    void tick().then(async () => {
      if (!(await read($, scene))) $.ui.toast(NO_FOLDER)
    })
    $.clock.every(POLL_MS, tick)
    return next(e)
  })

  on('command.run', { command: 'gitchi' }, async ($, e) => {
    if (e.args.trim()) {
      const command = parseCommand(e.args)
      if (!command) return { text: `Use /gitchi ${ACTIONS.join('|')}, --position ${POSITIONS.join('|')}, --size ${SIZES.join('|')}, --behavior ${BEHAVIORS.join('|')}, --sound on|off, --root <folder> or --name <name>` }
      try {
        if ('action' in command) {
          const order = { action: command.action, at: await $.clock.now() }
          await $.fs.write(`${await folder($)}/${ACTION_FILE}`, JSON.stringify(order))
          await refresh($)
          return { text: `${(await loadPet($)).name}: ${command.action}!` }
        }
        const pet = await save($, command.options)
        await refresh($, command.options.root !== undefined)
        return { text: describeSettings(pet) }
      } catch (error) {
        return { text: error instanceof Error ? error.message : String(error) }
      }
    }
    await refresh($, true)
    const current = await read($, scene)
    if (!current) return { text: NO_FOLDER }
    const status = describePet(current.pet, current.summary, current.now)
    return {
      text: [
        `${status.name} the ${status.stage}, ${status.mood}: "${quip(status.mood)}"`,
        ...facts(status).map(([label, value]) => `${label}: ${value}`),
      ].join('\n'),
    }
  })

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const result = await next(e)
    if (/\bgit\b[^|;&]*\b(commit|push)\b/.test(e.command)) void refresh($, true).catch(() => {})
    return result
  })

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const current = await read($, scene)
    if (e.surface !== 'terminal' || !current) return next(e)
    const { rows, columns, layer } = place(current)
    if (layer !== 'front' || e.props.floatRows < rows || e.props.floatColumns < columns) return next(e)

    const { Box, Client } = $.ui.resolve(e)
    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" right={0} width={columns} height={rows}>
          <Client key="pet" module="./pet.tsx" width={columns} height={rows} props={look(current)} />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Underlay' }, async ($, e, next) => {
    const current = await read($, scene)
    if (e.surface !== 'terminal' || !current) return next(e)
    const { position, rows, columns, layer } = place(current)
    if (layer !== 'back' || e.props.rows < rows + PROMPT_ROWS || e.props.columns < columns + 2) return next(e)

    const { Box, Client } = $.ui.resolve(e)
    const vertical = position.startsWith('bottom') ? { bottom: PROMPT_ROWS } : { top: 1 }
    const horizontal = position.endsWith('right') ? { right: 2 } : { left: 2 }
    return (
      <Box position="absolute" {...vertical} {...horizontal} width={columns} height={rows}>
        <Client key="pet" module="./pet.tsx" width={columns} height={rows} props={look(current)} />
      </Box>
    )
  })
}
