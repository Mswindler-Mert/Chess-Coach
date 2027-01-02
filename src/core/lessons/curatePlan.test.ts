import { describe, expect, it } from 'vitest'
import { agreePlans, curatePlan, fitTexts } from './curatePlan'
import type { CurationEngine } from './draft'
import { readPlanDraft } from './schema'
import { isPlan, type LessonVideo } from './types'

const text = { tr: 'metin', en: 'text' }
const moves = (sans: string) => sans.split(' ').map((san) => ({ san, note: text }))
const line = (fromMove: number, sans: string) => ({ title: text, fromMove, moves: moves(sans) })
const sans = (list: readonly { san: string }[]) => list.map((m) => m.san).join(' ')

const SETUP = 'e4 e5 Nf3 Nc6 Bc4'
const MAIN = 'Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3'
const TWO_KNIGHTS = 'Nf6 d3 Be7 O-O O-O Re1 d6 c3'
/** What a model would answer about a quiet Italian Game. */
const answer = (over: Record<string, unknown> = {}) => ({
  kind: 'plan',
  title: text,
  opening: text,
  idea: text,
  takeaway: text,
  side: 'white',
  setup: moves(SETUP),
  attack: [],
  refute: [],
  lines: [line(3, MAIN), line(3, TWO_KNIGHTS)],
  next: [text],
  ...over,
})
const agreed = (a: unknown, b: unknown) => {
  const result = agreePlans(a, b)
  return result.ok ? result.value.lines.map((l) => sans(l.moves)) : result.errors.join()
}

describe('agreePlans (double reading)', () => {
  it('compares whole lines, wherever each reading ends the setup', () => {
    const longer = answer({
      setup: moves(`${SETUP} Bc5 c3`),
      lines: [line(3, TWO_KNIGHTS), line(4, 'Nf6 d3 d6 O-O O-O Re1 a6 Bb3')],
    })
    const both = [`${SETUP} ${MAIN}`, `${SETUP} ${TWO_KNIGHTS}`]
    expect(agreed(answer(), longer)).toEqual(both)
    expect(agreed(longer, answer())).toEqual([...both].reverse())
  })

  it('keeps only moves both saw, ending on a move of the side that learns', () => {
    const other = answer({ lines: [line(3, 'Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Nbd2')] })
    const result = agreePlans(answer(), other)
    expect(result.ok && result.value.lines.map((l) => sans(l.moves))).toEqual([
      `${SETUP} Bc5 c3 Nf6 d3 d6 O-O O-O Re1`,
    ])
    expect(result.ok && result.value.dropped.join()).toMatch(/line-2: .*agree on/)
  })

  it('refuses readings with another side, other moves or an impossible setup', () => {
    expect(agreed(answer(), answer({ side: 'black', setup: moves('e4 e5') }))).toMatch(
      /disagree on who plays/,
    )
    const short = answer({ lines: [line(3, 'Bc5 O-O Nf6 d3')] })
    expect(agreed(answer(), short)).toMatch(/share no whole line/)
    expect(agreed(answer({ setup: moves('e4 e5 Nf3 Nc6 Bd5') }), answer())).toMatch(
      /reading 1: setup: Bd5 is not legal/,
    )
  })

  it('uses a line up to its first impossible move', () => {
    const misread = answer({ lines: [line(3, 'Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Qxa1')] })
    expect(agreed(misread, answer())).toEqual([`${SETUP} ${MAIN}`])
  })
})

describe('fitTexts', () => {
  const both = (words: string) => ({ tr: words, en: words })
  const read = readPlanDraft(
    answer({
      idea: both('After 3... Nf6 play 4. d3.'),
      takeaway: both('Meet 3... h6 with 4. d4.'),
      next: [both('After 3...Be7 take space.'), both('Play 4.c3 and then d4.')],
    }),
  )
  if (!read.ok) throw new Error(read.errors.join())
  const plan = read.value

  it('takes the second reading’s words for moves of a line that was left out', () => {
    const fitted = fitTexts(plan, { idea: both('b'), takeaway: both('b'), next: [both('b')] })
    expect(fitted.idea).toEqual(plan.idea)
    expect(fitted.takeaway).toEqual(both('b'))
    expect(fitted.next).toEqual([plan.next[1]])
  })

  it('looks at both languages, and keeps the first words when none fit', () => {
    const stray = { tr: 'İyi.', en: 'Answer 3... Be7.' }
    const fitted = fitTexts({ ...plan, next: [stray] }, { ...plan, next: [plan.next[0]!] })
    expect(fitted.takeaway).toEqual(plan.takeaway)
    expect(fitted.next).toEqual([stray])
    expect(fitTexts({ ...plan, next: [stray] }, { ...plan, next: [both('b')] }).next).toEqual([
      both('b'),
    ])
  })
})

describe('curatePlan', () => {
  const source: LessonVideo = { id: 'a'.repeat(11), title: 't', channel: 'c', publishedAt: null }
  const options = { promptVersion: 1, today: '2027-01-02' }
  /** An engine that calls every position equal, except right after these lines (for the mover). */
  const engineWith = (known: Record<string, number> = {}): CurationEngine => ({
    name: 'fake',
    depth: 1,
    candidates: async () => [],
    evaluate: async ({ moves: played }) => {
      const cp = known[played.join(' ')]
      return { score: { type: 'cp', value: cp === undefined ? 0 : -cp } }
    },
  })
  const curate = async (reads: [unknown, unknown], engine: CurationEngine) => {
    const result = await curatePlan(source, reads, engine, options)
    if (!result.ok) return result.errors.join()
    const { lesson, dropped } = result.value
    if (!isPlan(lesson)) throw new Error('not a plan')
    return {
      setup: sans(lesson.setup),
      lines: lesson.lines.map((l) => `${l.fromPly ?? '-'} ${sans(l.moves)}`),
      soundness: lesson.soundness,
      dropped: dropped.join(),
    }
  }
  const UCI = 'e2e4 e7e5 g1f3 b8c6 f1c4'

  it('makes a lesson of two equal readings', async () => {
    expect(await curate([answer(), answer()], engineWith())).toEqual({
      setup: SETUP,
      lines: [`- ${MAIN}`, `- ${TWO_KNIGHTS}`],
      soundness: 'sound',
      dropped: '',
    })
  })

  it('moves the end of the setup to where the lines part', async () => {
    const read = answer({
      lines: [line(3, MAIN), line(3, 'Bc5 c3 d6 d3 Nf6 O-O a6 Re1')],
    })
    expect(await curate([read, read], engineWith())).toMatchObject({
      setup: `${SETUP} Bc5 c3`,
      lines: ['- Nf6 d3 d6 O-O O-O Re1 a6 Bb3', '- d6 d3 Nf6 O-O a6 Re1'],
    })
    const sicilian = answer({
      lines: [line(3, MAIN), line(1, 'c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3')],
    })
    expect(await curate([sicilian, sicilian], engineWith())).toMatchObject({
      setup: SETUP,
      lines: [`- ${MAIN}`, '1 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3'],
    })
  })

  it('refuses a line where the learner plays two ways in one position', async () => {
    const read = answer({
      lines: [line(3, MAIN), line(3, TWO_KNIGHTS), line(3, 'Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6')],
    })
    // Lines with one first move may appear in a reading, but only the first can be taught.
    expect(await curate([read, read], engineWith())).toMatchObject({
      lines: [`- ${MAIN}`, `- ${TWO_KNIGHTS}`],
      dropped: expect.stringMatching(/line-3: starts with the same move as line-2/),
    })
    const first = answer({ lines: [read.lines[1], read.lines[2]] })
    expect(await curate([first, first], engineWith())).toMatchObject({
      dropped: expect.stringMatching(/line-2: plays another move than line-1/),
    })
  })

  it('cuts a line before a move the engine dislikes, and drops it when too little is left', async () => {
    const main = `${UCI} f8c5 c2c3 g8f6 d2d3 d7d6 e1g1 e8g8 f1e1 a7a6 c4b3`
    const late = engineWith({ [main]: -150 })
    expect(await curate([answer(), answer()], late)).toMatchObject({
      lines: ['- Bc5 c3 Nf6 d3 d6 O-O O-O Re1', `- ${TWO_KNIGHTS}`],
      dropped: expect.stringMatching(/line-1: .*Bb3: the plan has a better.*only the moves before/),
    })
    const early = engineWith({ [`${UCI} f8c5 c2c3`]: -150 })
    expect(await curate([answer(), answer()], early)).toMatchObject({
      lines: [`- ${TWO_KNIGHTS}`],
      dropped: expect.stringMatching(
        /line-1: .*c3: the plan has a better move here \(loses 1\d%\)$/,
      ),
    })
  })

  it('does not let a weak move hide in the setup', async () => {
    // Both lines share 4. c3, so the finished setup holds it; it still must be a good move.
    const read = answer({
      lines: [line(3, MAIN), line(3, 'Bc5 c3 d6 d3 Nf6 O-O a6 Re1')],
    })
    const weak = engineWith({ [`${UCI} f8c5 c2c3`]: -150 })
    expect(await curate([read, read], weak)).toMatch(/c3: the plan has a better move/)
    // In the opening moves the video itself calls the setup, it makes the plan a gamble.
    const gamble = engineWith({ [UCI]: -150 })
    expect(await curate([read, read], gamble)).toMatchObject({ soundness: 'risky' })
    const rotten = engineWith({ [UCI]: -400 })
    expect(await curate([read, read], rotten)).toMatch(/^setup\[4\] Bc4/)
  })
})
