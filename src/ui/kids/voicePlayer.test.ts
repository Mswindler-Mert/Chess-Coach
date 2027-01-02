import { beforeEach, describe, expect, it } from 'vitest'
import type { KidLine } from '../../core/kids/types'
import { VoicePlayer, type Speaker } from './voicePlayer'

const A = 'kids.task.takeFree'
const B = 'kids.ask.take'
const C = 'kids.again'

/** An audio element that plays until the test ends it. */
class FakeSpeaker implements Speaker {
  src = ''
  onended: Speaker['onended'] = null
  onerror: unknown = null
  allowed = true
  playing = false
  readonly heard: string[] = []
  play = async () => {
    if (!this.allowed) throw new DOMException('no tap yet', 'NotAllowedError')
    this.playing = true
    this.heard.push(this.src.startsWith('data:') ? 'silence' : this.src)
  }
  pause = () => {
    this.playing = false
  }
  end() {
    this.playing = false
    this.onended?.(new Event('ended'))
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('the voice of the fox', () => {
  let speaker: FakeSpeaker
  let player: VoicePlayer
  const missing = new Set<KidLine>()
  let speaking: boolean[]

  beforeEach(() => {
    missing.clear()
    speaking = []
    speaker = new FakeSpeaker()
    player = new VoicePlayer(
      speaker,
      async (line) => (missing.has(line) ? null : line),
      (now) => speaking.push(now),
    )
  })

  it('tells when it speaks and when it is done', async () => {
    player.say([A])
    await settle()
    expect(speaking.at(-1)).toBe(true)
    speaker.end()
    await settle()
    expect(speaking.at(-1)).toBe(false)
  })

  it('is no longer speaking when it is cut short', async () => {
    player.say([A, B])
    await settle()
    player.stop()
    await settle()
    expect(speaking.at(-1)).toBe(false)
  })

  it('reads one sentence after the other', async () => {
    player.say([A, B])
    await settle()
    expect(speaker.heard).toEqual([A])
    speaker.end()
    await settle()
    expect(speaker.heard).toEqual([A, B])
  })

  it('stops at once for something new', async () => {
    player.say([A, B])
    await settle()
    player.say([C])
    expect(speaker.playing).toBe(false)
    await settle()
    speaker.end()
    await settle()
    expect(speaker.heard).toEqual([A, C])
  })

  it('reads only the last of several quick changes', async () => {
    player.say([A])
    player.say([B])
    player.say([C])
    await settle()
    expect(speaker.heard).toEqual([C])
  })

  it('passes over sentences without a recording', async () => {
    missing.add(A)
    player.say([A, B])
    await settle()
    expect(speaker.heard).toEqual([B])
    missing.add(B)
    player.say([A, B])
    await player.quiet()
    expect(speaker.heard).toEqual([B])
  })

  it('waits for the first tap where the browser wants one', async () => {
    speaker.allowed = false
    player.say([A, B])
    await settle()
    player.tapped()
    await settle()
    expect(speaker.heard).toEqual([])
    speaker.allowed = true
    player.tapped()
    await settle()
    expect(speaker.heard).toEqual(['silence', A])
    player.tapped()
    expect(speaker.playing).toBe(true)
  })

  it('does not push a sentence out that is just beginning', async () => {
    // The browser has not yet said that it plays.
    speaker.play = () => new Promise<void>(() => undefined)
    player.say([A])
    await settle()
    player.tapped()
    expect(speaker.src).toBe(A)
  })

  it('forgets what was waiting once the screen has moved on', async () => {
    speaker.allowed = false
    player.say([A])
    await settle()
    player.stop()
    speaker.allowed = true
    player.tapped()
    await settle()
    expect(speaker.heard).toEqual(['silence'])
  })

  it('tells when it is quiet again', async () => {
    let quiet = false
    player.say([A])
    void player.quiet().then(() => (quiet = true))
    await settle()
    expect(quiet).toBe(false)
    speaker.end()
    await settle()
    expect(quiet).toBe(true)
  })
})
