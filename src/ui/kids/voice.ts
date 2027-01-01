import type { KidLine } from '../../core/kids/types'

/**
 * Recordings of the fox's sentences, by sentence id. Empty for now: no recording may be shipped
 * yet. To add one, import the sound file and list it here; the listen buttons then appear.
 */
const RECORDINGS: Partial<Record<KidLine, string>> = {}

export const hasVoice = (line: KidLine): boolean => RECORDINGS[line] !== undefined

let playing: HTMLAudioElement | null = null

export function speak(line: KidLine): void {
  playing?.pause()
  const source = RECORDINGS[line]
  if (!source) return
  playing = new Audio(source)
  // Browsers refuse sound before the first tap; the text is on screen anyway.
  void playing.play().catch(() => undefined)
}
