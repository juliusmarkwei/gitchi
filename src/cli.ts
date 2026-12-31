#!/usr/bin/env node
import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { runFloat } from './float.ts'
import { findRoot, readActivity } from './git.ts'
import { floatBinary, install, uninstall } from './install.ts'
import { runLive } from './live.ts'
import { changePet, describePet, describeSettings, POSITIONS, SIZES, summarize } from './pet.ts'
import { exec, loadPet, savePet } from './store.ts'
import { drawLine, drawPet, drawStats } from './view.ts'
import { quip } from './words.ts'

const HELP = `gitchi                      watch your pet
gitchi status               one line about your pet
gitchi install              float it over every terminal window (macOS)
gitchi uninstall            stop floating it over terminals
gitchi --name <name>        rename it
gitchi --root <folder>      set the folder that holds your repos
gitchi --position <corner>  move it: ${POSITIONS.join(', ')}
gitchi --size <size>        resize it: ${SIZES.join(', ')}`

const COMMANDS = ['status', 'install', 'uninstall', 'float']

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      name: { type: 'string' },
      root: { type: 'string' },
      position: { type: 'string' },
      size: { type: 'string' },
    },
  })
  const [command, ...extra] = positionals
  if (values.help || command === 'help') return console.log(HELP)
  if (extra.length || (command && !COMMANDS.includes(command))) throw new Error(`I don't know "${positionals.join(' ')}"\n\n${HELP}`)

  const pet = await loadPet()
  if (Object.keys(values).length) {
    const root = values.root === undefined ? undefined : resolve(values.root)
    if (root && !(await stat(root).catch(() => null))?.isDirectory()) throw new Error(`${root} is not a folder`)
    const next = changePet(pet, { ...values, root })
    await savePet(next)
    return console.log(describeSettings(next))
  }

  if (command === 'install') {
    await install()
    return console.log(`${pet.name} now floats over every terminal window, and comes back when you log in.`)
  }
  if (command === 'uninstall') {
    await uninstall()
    return console.log(`${pet.name} no longer floats over your terminals. Your pet is safe.`)
  }
  if (command === 'float') return runFloat(floatBinary)

  const root = pet.root ?? (await findRoot(exec, homedir()))
  if (!root) throw new Error('I cannot find your code folder. Run: gitchi --root <folder>')
  const readStatus = async () => {
    const now = Date.now()
    return describePet(pet, summarize(pet, await readActivity(exec, root, now), now), now)
  }
  if (command === 'status') return console.log(drawLine(await readStatus()))
  if (process.stdin.isTTY && process.stdout.isTTY) return runLive(readStatus)
  const status = await readStatus()
  console.log([...drawPet(status, 10), `"${quip(status.mood)}"`, '', ...drawStats(status)].join('\n'))
}

main().catch(error => {
  console.error(`gitchi: ${error.message}`)
  process.exitCode = 1
})
