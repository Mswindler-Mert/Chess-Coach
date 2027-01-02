import { describe, expect, it } from 'vitest'
import config from '../../../config/video-lessons.json'
import { agree, curateLesson } from './curate'
import type { CurationEngine } from './draft'
import { readDraft } from './schema'
import type { LessonVideo } from './types'
import {
  branchFor,
  idsInBranches,
  parseFeed,
  plainTitle,
  readCurationConfig,
  selectVideos,
  videoIdFromLink,
} from './videos'

const text = { tr: 'metin', en: 'text' }
const moves = (sans: string) => sans.split(' ').map((san) => ({ san, note: text }))
/** What a model would answer about the Blackburne Shilling trap. */
const answer = (over: Record<string, unknown> = {}) => ({
  kind: 'trap',
  title: text,
  opening: text,
  idea: text,
  takeaway: text,
  side: 'black',
  setup: moves('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5'),
  attack: [{ title: text, moves: moves('Nxf7 Qxg2 Rf1 Qxe4+') }],
  refute: [
    { title: text, fromMove: 4, moves: moves('Nxd4 exd4 O-O') },
    { title: text, fromMove: 5, moves: moves('Bxf7+ Kd8 O-O') },
  ],
  ...over,
})
const problems = (a: unknown, b: unknown) => {
  const result = agree(a, b)
  return result.ok ? [] : result.errors
}

describe('readDraft', () => {
  it('tidies what models get wrong in notation', () => {
    const setup = moves('1.e4 e5 2.Nf3 Nc6 3.Bc4 3...Nd4 4.Nxe5?? Qg5!')
    const read = readDraft(
      answer({ setup, refute: [{ title: text, fromMove: 5, moves: moves('0-0') }] }),
    )
    expect(read.ok && read.value.setup.map((m) => m.san).join(' ')).toBe(
      'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5',
    )
    expect(read.ok && read.value.refute[0]!.moves[0]!.san).toBe('O-O')
  })

  it('turns the move number into the place in the setup', () => {
    const read = readDraft(answer())
    expect(read.ok && read.value.refute.map((b) => b.fromPly)).toEqual([6, undefined])
  })

  it('shortens long texts but refuses links and markup', () => {
    const long = { tr: 'kelime '.repeat(200), en: 'word '.repeat(200) }
    const read = readDraft(answer({ idea: long }))
    expect(read.ok && read.value.idea.en.length).toBeLessThanOrEqual(500)
    for (const bad of ['see https://evil.example', '<img src=x onerror=1>']) {
      expect(readDraft(answer({ idea: { tr: bad, en: bad } })).ok).toBe(false)
    }
  })

  it('refuses "no trap", junk and extra instructions', () => {
    for (const bad of [{ kind: 'none' }, null, 'text', [], answer({ setup: [] })]) {
      expect(readDraft(bad).ok).toBe(false)
    }
    const read = readDraft(answer({ soundness: 'sound', verification: { depth: 99 } }))
    expect(read.ok && Object.keys(read.value)).not.toContain('soundness')
  })
})

describe('agree (double reading)', () => {
  it('accepts two equal readings and writes moves the standard way', () => {
    const unmarked = answer({ attack: [{ title: text, moves: moves('Nxf7 Qxg2 Rf1 Qxe4') }] })
    const result = agree(answer(), unmarked)
    expect(result.ok && result.value.draft.attack[0]!.moves.at(-1)!.san).toBe('Qxe4+')
  })

  it('rejects a different setup, side or trap', () => {
    expect(
      problems(answer(), answer({ setup: moves('e4 e5 Nf3 Nc6 Bc4 Nd4 c3 Nxf3+') })).join(),
    ).toMatch(/disagree on the setup/)
    expect(
      problems(answer(), answer({ attack: [{ title: text, moves: moves('Ng4 d5') }] })).join(),
    ).toMatch(/disagree on the trap/)
    const elsewhere = answer({ refute: [{ title: text, fromMove: 4, moves: moves('O-O') }] })
    expect(problems(answer(), elsewhere).join()).toMatch(/no correct answer/)
  })

  it('lines up two readings that start the same trap at different moves', () => {
    // The same moves as `answer()`, with the trap starting one move of each side earlier or later.
    const earlier = answer({
      setup: moves('e4 e5 Nf3 Nc6 Bc4 Nd4'),
      attack: [{ title: text, moves: moves('Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+') }],
      refute: [{ title: text, fromMove: 4, moves: moves('Nxd4 exd4 O-O') }],
    })
    const lines = (result: ReturnType<typeof agree>) =>
      result.ok
        ? [
            result.value.draft.setup.length,
            ...[...result.value.draft.attack, ...result.value.draft.refute].map(
              (b) => `${b.fromPly ?? '-'} ${b.moves.map((m) => m.san).join(' ')}`,
            ),
          ]
        : result.errors
    for (const [a, b] of [
      [answer(), earlier],
      [earlier, answer()],
    ]) {
      expect(lines(agree(a, b, 'early'))).toEqual([
        6,
        '- Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+',
        '- Nxd4 exd4 O-O',
      ])
      expect(lines(agree(a, b, 'late'))).toEqual([8, '- Nxf7 Qxg2 Rf1 Qxe4+', '6 Nxd4 exd4 O-O'])
    }
    const result = agree(answer(), earlier)
    expect(result.ok && result.value.dropped.join()).toMatch(/after 8 \/ 6 half-moves/)
  })

  it('does not line up readings that saw a different move or another side to move', () => {
    const other = answer({
      setup: moves('e4 e5 Nf3 Nc6 Bc4 Nd4'),
      attack: [{ title: text, moves: moves('Nxe5 Qe7 Nxf7 Qxe4+') }],
    })
    const oddPly = answer({
      setup: moves('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5'),
      attack: [{ title: text, moves: moves('Qg5 Nxf7 Qxg2') }],
    })
    for (const cut of ['early', 'late'] as const) {
      for (const bad of [other, oddPly]) {
        expect(agree(answer(), bad, cut).ok).toBe(false)
        expect(agree(bad, answer(), cut).ok).toBe(false)
      }
    }
  })

  it('rejects impossible moves on the way to the trap', () => {
    const illegal = answer({ setup: moves('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qh3') })
    expect(problems(illegal, answer()).join()).toMatch(/reading 1: setup: Qh3 is not legal/)
  })

  it('keeps only moves both saw, ending on a move the user plays', () => {
    const other = answer({
      attack: [{ title: text, moves: moves('Nxf7 Qxg2 Rf1 Qxf2+') }],
      refute: [
        { title: text, fromMove: 4, moves: moves('Nxd4 exd4 d3') },
        { title: text, fromMove: 5, moves: moves('Bxf7+ Kd8 O-O') },
      ],
    })
    const result = agree(answer(), other)
    expect(result.ok && result.value.draft.attack[0]!.moves.map((m) => m.san)).toEqual([
      'Nxf7',
      'Qxg2',
    ])
    expect(result.ok && result.value.draft.refute.map((b) => b.moves.length)).toEqual([1, 3])
  })

  it('keeps the first of two lines that start with the same move, whatever their order', () => {
    const main = { title: text, moves: moves('Nxf7 Qxg2 Rf1 Qxe4+') }
    const later = { title: text, moves: moves('Nxf7 Qxg2 Nxh8 Qxh1+') }
    const result = agree(answer({ attack: [main, later] }), answer({ attack: [later, main] }))
    const attack = result.ok ? result.value.draft.attack : []
    expect(attack.map((b) => b.moves.map((m) => m.san).join(' '))).toEqual(['Nxf7 Qxg2 Rf1 Qxe4+'])
    expect(result.ok && result.value.dropped).toEqual([
      'attack-2: starts with the same move as attack-1',
    ])
  })

  it('drops a side branch with an impossible move and says so', () => {
    const misread = answer()
    misread.refute[1] = { title: text, fromMove: 5, moves: moves('Bxf7+ Kf8 O-O Nxc2 Nxd8') }
    const result = agree(misread, answer())
    expect(result.ok && result.value.draft.refute).toHaveLength(1)
    expect(result.ok && result.value.dropped.join()).toMatch(/refute-2: .*not legal/)
  })
})

describe('curateLesson', () => {
  it('wants both readings to see the same kind of lesson', async () => {
    const engine = {} as CurationEngine
    const errors = async (...reads: unknown[]) => {
      const result = await curateLesson(source, reads, engine, options)
      return result.ok ? '' : result.errors.join()
    }
    expect(await errors(answer(), { kind: 'plan' })).toMatch(/disagree on the lesson: trap \/ plan/)
    expect(await errors(answer(), { kind: 'none' })).toMatch(/^reading 2: .*clear trap or plan/)
    expect(await errors(answer())).toMatch(/two readings/)
  })

  const source: LessonVideo = { id: 'a'.repeat(11), title: 't', channel: 'c', publishedAt: null }
  const options = { promptVersion: 1, today: '2027-01-02' }
  /** An engine that calls every position equal, except after these moves (for the side to move). */
  const engineWith = (known: [lastMove: string, cp: number][]): CurationEngine => ({
    name: 'fake',
    depth: 1,
    candidates: async () => [],
    evaluate: async ({ moves: played }) => {
      // The latest move that is listed decides; the sign follows the side to move.
      for (let i = played.length - 1; i >= 0; i--) {
        const cp = known.find(([move]) => move === played[i])?.[1]
        if (cp === undefined) continue
        return { score: { type: 'cp', value: (played.length - 1 - i) % 2 === 0 ? cp : -cp } }
      }
      return { score: { type: 'cp', value: 0 } }
    },
  })
  const answerLine = { title: text, fromMove: 4, moves: moves('Nxd4 exd4 O-O') }
  const sans = (list: { san: string }[]) => list.map((m) => m.san).join(' ')

  it('keeps the sound start of an answer whose later move is not good enough', async () => {
    const read = answer({ refute: [answerLine] })
    // 5... Nxf7 falls into the trap; castling in the answer throws away the advantage.
    const engine = engineWith([
      ['e5f7', 600],
      ['e1g1', 200],
    ])
    const result = await curateLesson(source, [read, read], engine, options)
    expect(result.ok && result.value.lesson.refute.map((b) => sans(b.moves))).toEqual(['Nxd4'])
    expect(result.ok && result.value.dropped.join()).toMatch(/O-O.*only the moves before this/)
    // When its very first move is wrong nothing is left to teach.
    const bad = engineWith([
      ['e5f7', 600],
      ['f3d4', 200],
    ])
    expect((await curateLesson(source, [read, read], bad, options)).ok).toBe(false)
  })

  it('lets the engine choose between two starts of the same trap', async () => {
    const earlier = answer({
      setup: moves('e4 e5 Nf3 Nc6 Bc4 Nd4'),
      attack: [{ title: text, moves: moves('Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+') }],
      refute: [answerLine],
    })
    const reads = [earlier, answer({ refute: [answerLine] })]
    const setupLength = async (engine: CurationEngine) => {
      const result = await curateLesson(source, reads, engine, options)
      return result.ok ? result.value.lesson.setup.length : result.errors.join()
    }
    expect(await setupLength(engineWith([['f3e5', 600]]))).toBe(6)
    expect(await setupLength(engineWith([['e5f7', 600]]))).toBe(8)
    expect(await setupLength(engineWith([]))).toMatch(/Nxe5: the bait.*Nxf7: the bait/)
  })
})

const NOW = Date.parse('2026-12-24T00:00:00Z')
const video = (id: string, title: string, publishedAt = '2026-12-20'): LessonVideo => ({
  id: id.padEnd(11, '_'),
  title,
  channel: 'c',
  publishedAt,
})

describe('choosing videos', () => {
  const real = readCurationConfig(config)

  it('has four real channels switched on, and no made-up ids', () => {
    const on = real.channels.filter((c) => c.enabled)
    expect(on.map((c) => c.name)).toEqual([
      'Sabo Satranç',
      'GothamChess',
      'Anna Cramling',
      'ChesswithAkeem',
    ])
    expect(new Set(on.map((c) => c.channelId)).size).toBe(4)
    for (const c of real.channels.filter((x) => !x.enabled)) expect(c.channelId).toBe('TODO')
    const broken = { ...config, channels: [{ name: 'X', channelId: 'TODO', enabled: true }] }
    expect(() => readCurationConfig(broken)).toThrow(/X has no real channel id/)
  })

  it('takes new videos about the openings, traps first, newest next', () => {
    const videos = [
      video('newer', 'How to play the Caro-Kann', '2026-12-23'),
      video('trap', 'İTALYAN açılışında tuzak', '2026-12-15'),
      video('old', 'Caro-Kann trap', '2026-11-01'),
      video('known', 'Caro-Kann trap'),
      video('topic', 'I went to a tournament'),
      video('trap', 'İTALYAN açılışında tuzak', '2026-12-15'),
    ]
    const known = new Set(['known______'])
    expect(selectVideos(videos, real, known, NOW).map((v) => v.id)).toEqual([
      'trap_______',
      'newer______',
    ])
  })

  it('finds any opening, but not games and tournaments that mention one', () => {
    // Titles the four channels really published.
    const lessons = [
      'Use The Grand Prix Attack to fight The Sicilian Defense',
      'The Pirc Defense Is an Absolute Cheat Code',
      'New INCREDIBLE Chess Opening: The Unicorn Attack!!!!',
      'How to DESTROY the Italian Game With Black',
      'İskoç Açılışı Nasıl Oynanır?',
    ]
    const others = [
      'Magnus Carlsen, HIZLI ŞAMPİYONADA b3 OYNAYINCA Oyun Sabo Açılışına Çok Benzedi',
      "My GM Mom Reacts To Gukesh's INCREDIBLE Attack!!!!! (Game 10 World Chess Championship)",
      'CHESS SPEEDRUN FROM 100 to 2000 (Episode 1)',
      'I Lost To My Boyfriend in Chess...',
    ]
    const videos = [...lessons, ...others].map((title, i) => video(`v${i}`, title))
    const picked = selectVideos(videos, { ...real, maxVideosPerDay: 10 }, new Set(), NOW)
    expect(picked.map((v) => v.title).sort()).toEqual(lessons.sort())
  })

  it('never takes more than the limit', () => {
    const many = Array.from({ length: 9 }, (_, i) => video(`v${i}`, 'Caro-Kann trap'))
    expect(selectVideos(many, real, new Set(), NOW)).toHaveLength(real.maxVideosPerDay)
  })

  it('reads feeds defensively', () => {
    const entry = (id: string, title: string) =>
      `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><published>2026-12-20T10:00:00+00:00</published></entry>`
    const xml =
      entry('abcdefghijk', 'A &amp; B &lt;b&gt; https://x.example') + entry('../evil', 'x')
    expect(parseFeed(xml, 'Kanal')).toEqual([
      { id: 'abcdefghijk', title: 'A & B b', channel: 'Kanal', publishedAt: '2026-12-20' },
    ])
    expect(parseFeed('not xml', 'Kanal')).toEqual([])
    expect(plainTitle('a\u202E\nb')).toBe('a b')
  })

  it('reads ids only from YouTube links', () => {
    for (const link of [
      'https://www.youtube.com/watch?v=abcdefghijk&t=5s',
      ' https://youtu.be/abcdefghijk?si=x ',
      'https://m.youtube.com/watch?v=abcdefghijk',
      'https://youtube.com/live/abcdefghijk',
      'abcdefghijk',
    ]) {
      expect(videoIdFromLink(link)).toBe('abcdefghijk')
    }
    for (const link of [
      'https://youtube.com.evil.example/watch?v=abcdefghijk',
      'http://youtube.com/watch?v=abcdefghijk',
      'https://youtu.be/abc; rm -rf',
      'https://youtube.com/watch?v=$(whoami)',
      '',
    ]) {
      expect(videoIdFromLink(link)).toBeNull()
    }
  })

  it('remembers videos that wait in a pull request, by branch name', () => {
    const ids = ['ab-_efghijk', '-_345678901']
    const refs = `0a1b\trefs/heads/${branchFor(ids, '123')}\n9f\trefs/heads/main`
    expect([...idsInBranches(refs)]).toEqual(ids)
  })
})
