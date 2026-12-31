import { execFile } from 'node:child_process'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { Exec } from './git.ts'
import { hatch, parsePet } from './pet.ts'
import type { Pet } from './pet.ts'

const run = promisify(execFile)
export const inHome = (name: string) => join(process.env.GITCHI_HOME ?? join(homedir(), '.config', 'gitchi'), name)

const file = inHome('pet.json')

export const exec: Exec = async ([command = '', ...args]) =>
  (await run(command, args, { maxBuffer: 64 * 1024 * 1024 })).stdout.trim()

export async function savePet(pet: Pet) {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(`${file}.tmp`, `${JSON.stringify(pet, null, 2)}\n`)
  await rename(`${file}.tmp`, file)
}

export async function loadPet(): Promise<Pet> {
  try {
    return parsePet(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    const pet = hatch(Date.now())
    await savePet(pet)
    return pet
  }
}
