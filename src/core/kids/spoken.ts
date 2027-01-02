import type { KidLine } from './types'

/**
 * Which sentences are read aloud. Buttons, labels for screen readers, names on the map and the door
 * to the grown-up side stay silent; everything the fox says and every task is read.
 */
const SILENT = new Set<string>([
  ...['title', 'go', 'fox', 'close', 'listen', 'continue', 'hint', 'again', 'similar'],
  ...['oneMore', 'restart', 'watchAgain', 'bars', 'movesLeft', 'lynx', 'offer.start'],
  ...['offer.skip', 'end.tries', 'end.stars', 'end.tomorrow', 'end.next', 'hunt.flags'],
  ...['game.you', 'game.left', 'game.round2', 'setup.round', 'setup.check', 'setup.shelf'],
  ...['match.lantern', 'match.undo', 'match.accept', 'match.restart', 'match.sure'],
  ...['match.again', 'match.youTook', 'match.lynxTook', 'map.stop', 'map.game', 'map.stars'],
  ...['map.done', 'map.current', 'map.locked', 'map.play', 'map.resume', 'map.replay'],
  ...['map.star', 'map.back', 'map.prev', 'map.next', 'map.army', 'map.howMoves', 'map.review'],
  ...['arrive.stars', 'arrive.again', 'arrive.map', 'dare.flag', 'dare.drop'],
])
const SILENT_GROUP = /^(entry|exit|region|rescue\.button|sound)(\.|$)/

/** The id without the part that all kids texts share; also the name of the sound file. */
export const voiceName = (line: KidLine): string => line.slice('kids.'.length)

export function isSpoken(line: KidLine): boolean {
  const name = voiceName(line)
  return !SILENT.has(name) && !SILENT_GROUP.test(name)
}

/** The names in braces that are filled in on screen, such as "count". */
export const variablesIn = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)[^}]*\}/g)].map((found) => found[1]!)

/** What a screen shows right now. */
export interface Shown {
  title: KidLine
  /** Goes up with every new question, so that its task is read even when it has the same title. */
  turn: string
  /** What the fox says, sentence by sentence. */
  lines: readonly KidLine[]
}

/** Come after every move; read only when the child asks for it. */
const ROUTINE = new Set<KidLine>(['kids.game.lynx', 'kids.game.yours'])
/** The child looks at a piece of the lynx; afterwards the question stands there again. */
const LOOKING = new Set<KidLine>(['kids.ask.looks', 'kids.ask.sight'])

/** What has been read, and the sentences that stood there before the child looked at a piece. */
export interface Heard {
  shown: Shown
  covered: readonly KidLine[] | null
}

const same = (a: readonly KidLine[], b: readonly KidLine[]) => a.join() === b.join()

/**
 * What to read when the screen changes. An empty list means: nothing new, let the fox finish. A new
 * task is read with its title, after that only what the fox says.
 */
export function nextWords(
  heard: Heard | null,
  now: Shown,
): { words: readonly KidLine[]; heard: Heard } {
  const lines = now.lines.filter((line) => !ROUTINE.has(line))
  const before = heard?.shown
  if (!before || before.title !== now.title || before.turn !== now.turn) {
    return { words: [now.title, ...lines], heard: { shown: now, covered: null } }
  }
  if (same(before.lines, now.lines)) return { words: [], heard: heard! }
  const looking = now.lines.some((line) => LOOKING.has(line))
  const covered = looking ? (heard!.covered ?? before.lines) : null
  const known = heard!.covered !== null && same(heard!.covered, now.lines)
  return { words: known ? [] : lines, heard: { shown: now, covered } }
}

/** The list of recordings next to the sound files: name of the sentence, version, text that is read. */
export type VoiceIndex = Record<string, { v: string; text: string }>

const NAME = /^[\w.-]+$/

/**
 * Sound files by the text they read. A sentence that was changed after its recording has none, and
 * sentences with the same text share one. Anything odd in the file is left out.
 */
export function recordingsOf(index: unknown): ReadonlyMap<string, string> {
  const files = new Map<string, string>()
  if (typeof index !== 'object' || index === null) return files
  for (const [name, entry] of Object.entries(index)) {
    if (typeof entry !== 'object' || entry === null) continue
    const { v, text } = entry as Partial<Record<'v' | 'text', unknown>>
    if (typeof v !== 'string' || typeof text !== 'string') continue
    if (NAME.test(name) && NAME.test(v)) files.set(text, `${name}.mp3?v=${v}`)
  }
  return files
}
