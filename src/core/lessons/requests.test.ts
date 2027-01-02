import { describe, expect, it } from 'vitest'
import { explainRejection, readRequests } from './requests'
import { sharedVideoId } from './videos'

const issue = (n: number, videoId: string, over: Record<string, unknown> = {}) => ({
  title: `Video dersi: ${videoId}`,
  html_url: `https://github.com/Mswindler-Mert/Chess-Coach/issues/${n}`,
  created_at: '2027-01-02T00:00:00Z',
  state: 'open',
  state_reason: null,
  comments: 0,
  ...over,
})

describe('readRequests', () => {
  it('tells how each request went', () => {
    const list = [
      issue(5, 'aaaaaaaaaaa'),
      issue(4, 'bbbbbbbbbbb', { comments: 1 }),
      issue(3, 'ccccccccccc', { comments: 1, state: 'closed', state_reason: 'completed' }),
      issue(2, 'ddddddddddd', { comments: 1, state: 'closed', state_reason: 'not_planned' }),
      // An earlier try of the same video.
      issue(1, 'aaaaaaaaaaa', { state: 'closed', state_reason: 'not_planned' }),
    ]
    expect(readRequests(list).map((r) => [r.videoId[0], r.state])).toEqual([
      ['a', 'working'],
      ['b', 'waiting'],
      ['c', 'published'],
      ['d', 'rejected'],
    ])
  })

  it('leaves out other issues and anything odd', () => {
    const odd = [
      issue(1, 'not a video'),
      { ...issue(1, 'aaaaaaaaaaa'), title: 'A bug' },
      { ...issue(1, 'aaaaaaaaaaa'), html_url: 'https://evil.example/' },
      null,
      {},
    ]
    expect(readRequests(odd)).toEqual([])
    expect(readRequests({ message: 'rate limit' })).toEqual([])
  })
})

describe('explainRejection', () => {
  it('says the reason in plain words', () => {
    expect(explainRejection(['Gemini answered HTTP 429 for m'])).toMatch(/Yarın yeniden gönder/)
    expect(explainRejection(['reading 1: refute: must have 1–3 items'])).toMatch(/doğru cevabı/)
    expect(explainRejection(['the readings disagree on the setup: "e4" / "d4"'])).toMatch(
      /İki okuma/,
    )
    const plan = (error: string) => explainRejection([error])
    expect(plan('lines[0][3] Bd3: the plan has a better move here (loses 9%)')).toMatch(/iyi değil/)
    expect(plan('lines[0]: the plan ends badly (30%)')).toMatch(/kötü bir konumla/)
    expect(plan('lines[1][2] f6: the other side blunders here (loses 40%)')).toMatch(/plan ancak/)
    expect(plan('refute[0][1] f6: the other side blunders here (loses 40%)')).toMatch(/savunma/)
    expect(plan('the readings disagree on the lesson: trap / plan')).toMatch(/tuzak mı plan mı/)
    expect(plan('the readings share no whole line of the plan')).toMatch(/aynı hamlelerini/)
    expect(explainRejection([])).toBe('Video derse çevrilemedi.')
  })
})

describe('sharedVideoId', () => {
  it('finds the link wherever the sharing app puts it', () => {
    const id = 'abcdefghijk'
    for (const search of [
      `?text=https%3A%2F%2Fyoutu.be%2F${id}%3Fsi%3Dx`,
      `?title=Trap&text=A+trap+https%3A%2F%2Fyoutube.com%2Fshorts%2F${id}&url=`,
      `?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D${id}`,
    ]) {
      expect(sharedVideoId(search)).toBe(id)
    }
    // Any word of eleven letters looks like a bare id.
    for (const search of ['', '?text=refutations', '?text=https%3A%2F%2Fevil.example%2F']) {
      expect(sharedVideoId(search)).toBeNull()
    }
  })
})
