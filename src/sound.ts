const RATE = 22_050
const VOLUME = 0.35
const SCALE = [0, 2, 4, 7, 9, 12]

type Random = () => number

interface Note {
  from: number
  to: number
  seconds: number
  gap: number
  noise: number
}

const pick = <T>(items: readonly T[], random: Random) => items[Math.floor(random() * items.length)] as T
const between = (low: number, high: number, random: Random) => low + random() * (high - low)
const repeat = (count: number, make: (i: number) => Note) => Array.from({ length: count }, (_, i) => make(i))

const TUNES: ((random: Random) => Note[])[] = [
  function munch(random) {
    const pitch = between(140, 260, random)
    return repeat(3 + Math.floor(random() * 3), () => ({ from: pitch * between(1, 1.4, random), to: pitch * 0.6, seconds: 0.07, gap: 0.07, noise: 0.6 }))
  },
  function chirp(random) {
    const pitch = between(700, 1300, random)
    return repeat(2 + Math.floor(random() * 3), i => ({ from: pitch * (1 + i * 0.12), to: pitch * (1.5 + i * 0.12), seconds: 0.08, gap: 0.04, noise: 0 }))
  },
  function tune(random) {
    const root = between(420, 660, random)
    return repeat(3 + Math.floor(random() * 3), () => {
      const pitch = root * 2 ** (pick(SCALE, random) / 12)
      return { from: pitch, to: pitch, seconds: 0.09, gap: 0.02, noise: 0 }
    })
  },
  function burp(random) {
    const pitch = between(110, 170, random)
    return [
      { from: pitch * 3, to: pitch * 4, seconds: 0.08, gap: 0.12, noise: 0 },
      { from: pitch, to: pitch * 0.6, seconds: between(0.25, 0.4, random), gap: 0, noise: 0.25 },
    ]
  },
]

function playNote({ from, to, seconds, gap, noise }: Note, random: Random) {
  const length = Math.floor(seconds * RATE)
  let phase = 0
  const sound = Array.from({ length }, (_, i) => {
    const progress = i / length
    phase += (from + (to - from) * progress) / RATE
    const tone = Math.sin(phase * Math.PI * 2) + Math.sin(phase * Math.PI * 6) * 0.25
    const fade = Math.min(1, progress * 12) * (1 - progress)
    return ((tone / 1.25) * (1 - noise) + (random() * 2 - 1) * noise) * fade
  })
  return [...sound, ...Array<number>(Math.floor(gap * RATE)).fill(0)]
}

export function makeSound(random: Random = Math.random) {
  const samples = pick(TUNES, random)(random).flatMap(note => playNote(note, random))
  const wav = Buffer.alloc(44 + samples.length * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + samples.length * 2, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(RATE, 24)
  wav.writeUInt32LE(RATE * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((sample, i) => wav.writeInt16LE(Math.round(sample * VOLUME * 32_767), 44 + i * 2))
  return wav
}
