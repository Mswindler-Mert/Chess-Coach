import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readLessonFiles } from '../../../scripts/lib/lessonFiles'
import { startNodeEngine } from '../../../scripts/lib/nodeEngine'
import type { UciEngine } from '../../engine/engine'
import { isTooRosy } from './engineCheck'
import { readAnyLesson } from './schema'
import { isPlan, type LessonMove, type PlanLesson, type VideoLesson } from './types'
import { checkLessonWithEngine } from './verify'

// Shallower than the publishing check (16) to keep the suite quick; the thresholds have room.
const DEPTH = 12
const lessons = (await readLessonFiles()).map((f) => {
  const read = readAnyLesson(f.json)
  if (!read.ok) throw new Error(`${f.file}: ${read.errors.join('; ')}`)
  return read.value
})
// Hand-written lessons only: video lessons were checked by the job that made them (see the stamp).
const club = lessons.filter((l) => l.video === null)

const line = (sans: string): LessonMove[] =>
  sans.split(' ').map((san) => ({ san, note: { tr: '-', en: '-' } }))
const branch = (sans: string, fromPly?: number) => ({
  id: 'main',
  title: { tr: '-', en: '-' },
  moves: line(sans),
  ...(fromPly ? { fromPly } : {}),
})

describe('engine lock with Stockfish', { timeout: 60_000 }, () => {
  let engine: UciEngine
  beforeAll(async () => {
    engine = await startNodeEngine()
  })
  afterAll(() => engine.terminate())

  const check = async (lesson: Parameters<typeof checkLessonWithEngine>[0]) => {
    await engine.newGame()
    return checkLessonWithEngine(lesson, (request) => engine.evaluate(request, { depth: DEPTH }))
  }

  it.each(club.map((l) => [l.id, l] as const))('%s passes', async (_id, lesson) => {
    expect(await check(lesson)).toEqual([])
  })

  const caro = (): VideoLesson =>
    structuredClone(club.find((l): l is VideoLesson => l.id.includes('caro'))!)
  const scotch = (): PlanLesson => structuredClone(club.find(isPlan)!)

  it('rejects a bait that is not a mistake', async () => {
    const lesson = { ...caro(), attack: [branch('e6 Nf3 Ngf6 Nxf6+ Nxf6')] }
    expect((await check(lesson)).join('\n')).toContain('the bait is not a real mistake')
  })

  it('rejects a punishment that misses the win', async () => {
    const lesson = { ...caro(), attack: [branch('Ngf6 Nxf6+')] }
    const errors = (await check(lesson)).join('\n')
    expect(errors).toContain('the punishment is not the best move')
    expect(errors).toContain('without a real gain')
  })

  it('rejects a refutation that still loses', async () => {
    const lesson = { ...caro(), refute: [branch('g6')] }
    expect((await check(lesson)).join('\n')).toContain('the answer is not the best move')
  })

  it('rejects calling a good move wrong, or a bad one equally good', async () => {
    const lesson = caro()
    lesson.refute[0]!.moves[0]!.acceptAlso = ['b6']
    lesson.refute[0]!.moves[3]!.wrongMoves = { c3: { tr: '-', en: '-' } }
    const errors = (await check(lesson)).join('\n')
    expect(errors).toContain('b6 is not as good')
    expect(errors).toContain('c3 is called wrong')
  })

  it('rejects a plan with a weak move, a helpful opponent or a bad end', async () => {
    const weak = { ...scotch(), lines: [branch('Nf6 Nc3 Bb4 Bd3 Nxd4')] }
    const errors = (await check(weak)).join('\n')
    expect(errors).toContain('lines[0][3] Bd3: the plan has a better move here')
    expect(errors).toContain('the plan ends badly')
    const gift = { ...scotch(), lines: [branch('Qg5 Bxg5 h6 Bd2 Nf6')] }
    expect((await check(gift)).join('\n')).toContain('Qg5: the other side blunders here')
  })

  it('lets a plan give something away in the setup only, and says so', async () => {
    const gambit = {
      ...scotch(),
      setup: line('e4 e5 f4'),
      lines: [branch('exf4 Nf3 d6 d4 g5 h4 g4 Ng1 Bh6')],
    }
    expect(await check({ ...gambit, soundness: 'risky' })).toEqual([])
    expect((await check(gambit)).join('\n')).toContain('but the engine finds "risky"')
    const rotten = {
      ...scotch(),
      setup: line('e4 e5 Qh5 Nc6 Qxf7+'),
      lines: [branch('Kxf7 Nf3 Nf6 Nc3 Bc5 d3 h6')],
    }
    expect((await check(rotten)).join('\n')).toContain('setup[4] Qxf7+: the plan has a better move')
  })

  it('does not let a risky trap be sold as sound', async () => {
    const lesson = structuredClone(club.find((l) => l.soundness === 'risky')!)
    lesson.soundness = 'sound'
    expect((await check(lesson)).join('\n')).toContain('soundness')
    expect(isTooRosy('unsound', 'risky')).toBe(false)
  })
})
