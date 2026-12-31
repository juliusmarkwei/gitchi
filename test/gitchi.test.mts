import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { carryOn, frameAt, isBlinking, MOTIONS, obey, poseFor, rest, start, stroke } from '../src/behavior.ts'
import type { Clip } from '../src/behavior.ts'
import { parseCommand, parseOrder } from '../src/command.ts'
import { findRoot, readActivity } from '../src/git.ts'
import { changePet, describePet, parseOptions, streakDays, summarize } from '../src/pet.ts'
import type { Mood, Stage } from '../src/pet.ts'
import { drawPixels, toCells } from '../src/render.ts'
import { makeSound } from '../src/sound.ts'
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

test('acts by mood, rests in between, and obeys', () => {
  const idle = rest('lively', now, () => 0)
  assert.equal(carryOn(idle, 'grumpy', 'lively', now + 1000), idle)
  const act = carryOn(idle, 'grumpy', 'lively', idle.end, () => 0)
  assert.equal(act.clip, 'sit')
  assert.equal(carryOn(act, 'grumpy', 'lively', act.end, () => 0).clip, 'idle')
  assert.equal(carryOn(rest('calm', now), 'suspicious', 'calm', now + 80_000, () => 0).clip, 'sit')
  assert.equal(carryOn(rest('still', now), 'happy', 'still', now + 9 * HOUR).clip, 'idle')
  assert.ok(obey('sleep', 'lively', now).end > now + HOUR)
  assert.equal(obey('stand', 'lively', now).clip, 'idle')
})

test('stays in its place when stroked', () => {
  const sleeping = obey('sleep', 'lively', now)
  const once = stroke(sleeping, now + 1000)
  const twice = stroke(once, now + 2000)
  assert.equal(poseFor(twice.clip, 0, 'adult', 'happy').isSitting, true)
  assert.equal(carryOn(twice, 'happy', 'lively', twice.end), sleeping)
  assert.equal(stroke(rest('lively', now), now).clip, 'purr')
})

test('every clip has a pose for each frame it can show', () => {
  for (const clip of Object.keys(MOTIONS) as Clip[]) {
    const act = clip === 'idle' ? rest('calm', 0) : start(clip, 0)
    for (let time = 0; time < act.end; time += 77) {
      const frame = frameAt(act, time)
      assert.ok(frame >= 0 && frame < MOTIONS[clip].frames, `${clip} ${frame}`)
      assert.ok(Number.isFinite(poseFor(clip, frame, 'adult', 'happy').yaw))
    }
  }
})

test('blinks at uneven moments, whatever it is doing', () => {
  const starts = Array.from({ length: 6000 }, (_, i) => i * 50).filter(time => isBlinking(time) && !isBlinking(time - 50))
  const gaps = starts.slice(1).map((time, i) => time - (starts[i] ?? 0))
  assert.ok(starts.length > 80 && starts.length < 170, `${starts.length}`)
  assert.ok(new Set(gaps).size > 30)
  assert.ok(Math.max(...gaps) < 6500)
  for (const clip of ['idle', 'wave', 'walk', 'sit', 'jump', 'spin'] as Clip[]) {
    assert.deepEqual([false, true].map(isBlink => poseFor(clip, 0, 'adult', 'happy', isBlink).eyes), ['open', 'closed'])
  }
})

test('understands actions and settings, and ignores junk', () => {
  assert.deepEqual(parseCommand(' dance '), { action: 'dance' })
  assert.deepEqual(parseCommand('--behavior calm'), { options: { behavior: 'calm' } })
  assert.equal(parseCommand('explode'), null)
  assert.deepEqual(parseOrder('{"action":"sit","at":5}'), { action: 'sit', at: 5 })
  for (const bad of ['', 'null', '{"action":"explode","at":5}', '{"action":"sit"}']) assert.equal(parseOrder(bad), null)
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

test('makes short, varied sounds that never clip', () => {
  const sounds = Array.from({ length: 40 }, () => makeSound())
  for (const wav of sounds) {
    assert.equal(wav.toString('latin1', 0, 4), 'RIFF')
    assert.equal(wav.readUInt32LE(40), wav.length - 44)
    const seconds = (wav.length - 44) / 2 / 22_050
    assert.ok(seconds > 0.15 && seconds < 1, `${seconds}s`)
    const loudest = Math.max(...Array.from({ length: (wav.length - 44) / 2 }, (_, i) => Math.abs(wav.readInt16LE(44 + i * 2))))
    assert.ok(loudest > 2000 && loudest < 16_000, `${loudest}`)
  }
  assert.equal(new Set(sounds.map(wav => wav.toString('base64'))).size, 40)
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
  assert.throws(() => gitchi('explode'), /don't know/)
})
