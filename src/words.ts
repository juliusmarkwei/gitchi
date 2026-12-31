import type { Mood, Status } from './pet.ts'

const LINES: Record<Mood, string[]> = {
  ecstatic: ['That commit was delicious.', 'I can feel myself refactoring.', 'We are so back.'],
  happy: ['Nice day for a small diff.', 'I believe in you and your tests.', 'Got any snacks? A typo fix counts.'],
  suspicious: ['Those commits are only on this laptop.', 'It works on your machine. Push it.', 'I smell unpushed commits.'],
  peckish: ['A whole day. Not even a README tweak?', 'My tummy is an empty diff.', 'Just one commit. A wafer-thin one.'],
  grumpy: ['Oh, look who remembered the terminal.', 'I have been eating .DS_Store files.', 'Planning is not shipping.'],
  feral: ['I ate the linter. I regret nothing.', 'git log? More like git fog.', 'I no longer remember the taste of main.'],
}

export const quip = (mood: Mood, tick = 0) => LINES[mood][tick % LINES[mood].length] ?? ''

export const purr = (mood: Mood) => (mood === 'feral' ? 'Grr. ...fine.' : 'Purrrr. <3')

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

export function ago(hours: number) {
  if (hours === Infinity) return 'never'
  if (hours < 1) return `${Math.floor(hours * 60)}m ago`
  return hours < 48 ? `${Math.floor(hours)}h ago` : `${Math.floor(hours / 24)}d ago`
}

export function facts(status: Status) {
  const growth = status.nextStage ? `${plural(status.nextStage.at - status.eaten, 'commit')} until ${status.nextStage.name}` : 'fully grown'
  const repo = status.lastMeal?.repo.split('/').pop()
  const rows: [string, string][] = [
    ['last meal', repo ? `${ago(status.hoursSinceMeal)} in ${repo}` : 'never'],
    ['streak', plural(status.streak, 'day')],
    ['eaten', `${plural(status.eaten, 'commit')} (${growth})`],
  ]
  if (status.unpushed) rows.push(['unpushed', `${plural(status.unpushed, 'commit')} from the last 14 days`])
  return rows
}
