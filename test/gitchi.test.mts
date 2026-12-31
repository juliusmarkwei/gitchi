import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { findRoot, readActivity } from '../src/git.ts'
import { changePet, describePet, parseOptions, streakDays, summarize } from '../src/pet.ts'
import type { Mood, Stage } from '../src/pet.ts'
import { drawPixels, toCells } from '../src/render.ts'
import { exec } from '../src/store.ts'
import { loadSummary } from '../src/summary.ts'

const HOUR = 3_600_000
const now = new Date(2026, 11, 31, 15).getTime()
const commit = (hoursAgo: number) => ({ hash: String(hoursAgo), time: now - hoursAgo * HOUR, repo: '/x' })
const pet = { name: 'T', hatchedAt: now - 1000 * HOUR }
const status = (commits: ReturnType<typeof commit>[], unpushed: typeof commits = [], owner = pet) =>
  describePet(owner, summarize(owner, { commits, unpushed }, now), now)

function tempFolder(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'gitchi-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

test('mood decays with time since the last commit', () => {
  assert.deepEqual([1, 10, 30, 60, 100].map(h => status([commit(h)]).mood), ['ecstatic', 'happy', 'peckish', 'grumpy', 'feral'])
  assert.equal(status([commit(1)], [commit(1)]).mood, 'suspicious')
  assert.equal(status([]).mood, 'feral')
})

test('only commits since hatching count towards growth', () => {
  const commits = Array.from({ length: 12 }, (_, i) => commit(i))
  assert.equal(status(commits).stage, 'kid')
  assert.equal(status(commits, [], { ...pet, hatchedAt: now - 2.5 * HOUR }).eaten, 3)
  const elder = status(Array.from({ length: 250 }, (_, i) => commit(i)))
  assert.deepEqual([elder.stage, elder.nextStage], ['elder', null])
})

test('streak survives until the end of the next day', () => {
  assert.equal(streakDays([commit(1), commit(25), commit(49), commit(100)], now), 3)
  assert.equal(streakDays([commit(25), commit(49)], now), 2)
  assert.equal(streakDays([commit(49)], now), 0)
})

test('reads the flags typed after /gitchi', () => {
  assert.deepEqual(parseOptions('--position top-left'), { position: 'top-left' })
  assert.deepEqual(parseOptions(' --root=/my code --size large '), { root: '/my code', size: 'large' })
  for (const bad of ['top-left', '--position', '--color red', '--size large --color red']) assert.equal(parseOptions(bad), null)
  assert.throws(() => changePet(pet, { position: 'middle' }), /Position must be/)
  assert.throws(() => changePet(pet, { size: 'huge' }), /Size must be/)
  assert.throws(() => changePet(pet, { name: ' ' }), /between 1 and 16/)
})

test('draws every stage and mood from all sides without breaking the grid', () => {
  for (const stage of ['hatchling', 'kid', 'adult', 'elder'] as Stage[]) {
    for (const mood of ['happy', 'feral'] as Mood[]) {
      const views = [0, Math.PI].map(yaw => toCells(drawPixels({ stage, mood, yaw, eyes: 'open', mouthOpen: false }, 32, 14)))
      for (const view of views) {
        assert.equal(view.length, 7)
        assert.ok(view.every(row => row.length === 16 && row.every(({ glyph }) => glyph.length === 1)))
        assert.ok(view.flat().filter(({ glyph }) => glyph !== ' ').length > 35)
      }
      assert.notDeepEqual(views[0], views[1])
    }
  }
})

test('reads own commits only, and finds unpushed ones', async t => {
  const root = tempFolder(t)
  const repo = join(root, 'group', 'my repo')
  mkdirSync(repo, { recursive: true })
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', repo, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { stdio: 'pipe' })
  git('init')
  git('config', 'user.email', 'me@example.com')
  git('config', 'user.name', 'Me')
  git('commit', '--allow-empty', '-m', 'mine')
  git('commit', '--allow-empty', '-m', 'theirs', '--author=Other <other@example.com>')
  const read = () => readActivity(exec, root, Date.now())
  assert.deepEqual([(await read()).commits.length, (await read()).unpushed.length], [1, 0])
  git('init', '--bare', join(root, 'remote.git'))
  git('remote', 'add', 'origin', join(root, 'remote.git'))
  assert.equal((await read()).unpushed.length, 1)
  git('push', 'origin', 'HEAD')
  assert.equal((await read()).unpushed.length, 0)
})

test('shares one repo scan until it is stale or forced', async t => {
  const home = tempFolder(t)
  mkdirSync(join(home, 'code'))
  let saved = ''
  let scans = 0
  const load = (time: number, force = false) =>
    loadSummary({
      home,
      now: time,
      exec: argv => {
        if (argv.includes('-maxdepth') || argv.some(part => part.includes('-maxdepth'))) scans++
        return exec(argv)
      },
      readSaved: async () => saved,
      save: async text => (saved = text),
    }, pet, force)
  assert.equal((await load(now))?.eaten, 0)
  await load(now + 30_000)
  assert.equal(scans, 1)
  await load(now + 30_000, true)
  await load(now + 100_000)
  assert.equal(scans, 3)
})

test('finds the code folder, or says there is none', async t => {
  const home = tempFolder(t)
  assert.equal(await findRoot(exec, home), null)
  mkdirSync(join(home, 'code'))
  assert.match((await findRoot(exec, home)) ?? '', /\/code$/i)
})

test('the command saves flags and rejects bad ones', t => {
  const home = tempFolder(t)
  const gitchi = (...args: string[]) =>
    execFileSync(process.execPath, ['dist/cli.js', ...args], { env: { ...process.env, GITCHI_HOME: home }, encoding: 'utf8', stdio: 'pipe' })
  gitchi('--position', 'top-left', '--size', 'small', '--name', 'Biscuit', '--root', home)
  const saved = JSON.parse(readFileSync(join(home, 'pet.json'), 'utf8'))
  assert.deepEqual([saved.position, saved.size, saved.name, saved.root], ['top-left', 'small', 'Biscuit', home])
  assert.throws(() => gitchi('--position', 'middle'), /Position must be one of/)
  assert.throws(() => gitchi('--root', join(home, 'nope')), /is not a folder/)
  assert.throws(() => gitchi('dance'), /don't know/)
})
