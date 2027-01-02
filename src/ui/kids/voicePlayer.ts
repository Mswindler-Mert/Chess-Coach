import type { KidLine } from '../../core/kids/types'

/** The parts of an audio element that are used here. */
export interface Speaker {
  src: string
  onended: ((event: Event) => void) | null
  onerror: unknown
  play: () => Promise<void>
  pause: () => void
}

type Ending = 'over' | 'cut' | 'blocked'

/** Nothing to hear, but enough to make a browser trust the element. */
function silence(): string {
  const samples = 800
  const bytes = new Uint8Array(44 + samples).fill(128)
  const view = new DataView(bytes.buffer)
  const text = (at: number, value: string) =>
    [...value].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 8000, true)
  view.setUint32(28, 8000, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  text(36, 'data')
  view.setUint32(40, samples, true)
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`
}

/**
 * Reads sentences one after the other; new ones cut off the old ones. A sentence without a recording
 * is passed over. Everything goes through one element, because Safari lets an element speak by
 * itself only after it has played once during a tap.
 */
export class VoicePlayer {
  private readonly speaker: Speaker
  private readonly load: (line: KidLine) => Promise<string | null>
  /** Goes up with every `stop`, so that an old reading notices that it is over. */
  private turn = 0
  private finish: ((ending: Ending) => void) | null = null
  private reading: Promise<void> = Promise.resolve()
  /** Refused by the browser before the first tap. */
  private waiting: readonly KidLine[] | null = null
  private trusted = false
  private readonly onSpeaking: (speaking: boolean) => void

  constructor(
    speaker: Speaker,
    load: (line: KidLine) => Promise<string | null>,
    /** Called when a sentence begins to sound and when it ends. */
    onSpeaking: (speaking: boolean) => void = () => undefined,
  ) {
    this.speaker = speaker
    this.load = load
    this.onSpeaking = onSpeaking
  }

  stop(): void {
    this.turn++
    this.waiting = null
    this.speaker.pause()
    this.finish?.('cut')
  }

  say(lines: readonly KidLine[]): void {
    this.stop()
    this.reading = this.read(lines, this.turn)
  }

  /** Done when nothing is being read any more. */
  async quiet(): Promise<void> {
    let reading
    do {
      reading = this.reading
      await reading
    } while (reading !== this.reading)
  }

  /** To be called inside a tap or key press. */
  tapped(): void {
    // While a sentence is on its way the element is taken; the silence would push it out.
    if (this.trusted || this.finish) return
    this.speaker.src = silence()
    void this.speaker.play().then(
      () => {
        this.trusted = true
        if (this.waiting) this.say(this.waiting)
      },
      () => undefined,
    )
  }

  private async read(lines: readonly KidLine[], turn: number): Promise<void> {
    for (const [i, line] of lines.entries()) {
      const source = await this.load(line).catch(() => null)
      if (turn !== this.turn) return
      if (!source) continue
      const ending = await this.play(source)
      if (ending === 'cut') return
      if (ending === 'blocked') {
        this.waiting = lines.slice(i)
        return
      }
    }
  }

  private play(source: string): Promise<Ending> {
    return new Promise((resolve) => {
      const done = (ending: Ending) => {
        this.finish = null
        this.speaker.onended = null
        this.speaker.onerror = null
        this.onSpeaking(false)
        resolve(ending)
      }
      this.finish = done
      this.speaker.onended = () => done('over')
      // A damaged file is the same as none.
      this.speaker.onerror = () => done('over')
      this.speaker.src = source
      this.speaker.play().then(
        () => {
          this.trusted = true
          if (this.finish === done) this.onSpeaking(true)
        },
        (error: unknown) => {
          if (this.finish !== done) return
          const blocked = error instanceof Error && error.name === 'NotAllowedError'
          done(blocked ? 'blocked' : 'over')
        },
      )
    })
  }
}
