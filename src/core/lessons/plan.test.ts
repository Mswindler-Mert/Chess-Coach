import { describe, expect, it } from 'vitest'
import { readLessonFiles } from '../../../scripts/lib/lessonFiles'
import { buildOpeningSteps } from '../openings/guides'
import { compilePlan, partColor } from './compile'
import { buildLessonIndex, lessonContentHash, planEntryOf } from './expand'
import { partsOf, suggestLesson } from './progress'
import { readLesson, readLessonIndex, readPlan } from './schema'
import { isPlan, type PlanLesson } from './types'
import { checkLessonFile } from './verify'

const files = await readLessonFiles()
const scotch = (): PlanLesson => {
  const read = readPlan(files.find((f) => f.file === 'club-scotch-plan.json')?.json)
  if (!read.ok) throw new Error(read.errors.join('; '))
  return read.value
}

/** Errors of the plan after `change`, with a fresh hash so only the change itself is judged. */
function errorsAfter(change: (plan: PlanLesson) => void): string {
  const plan = scotch()
  change(plan)
  plan.verification.contentHash = lessonContentHash(plan)
  return checkLessonFile(plan).errors.join('\n')
}

describe('plan lessons', () => {
  it('accepts the published plan', () => {
    expect(errorsAfter(() => {})).toBe('')
  })

  it.each<[string, (plan: PlanLesson) => void, string]>([
    ['an unknown kind', (p) => ((p as { kind: string }).kind = 'story'), 'kind: must be one of'],
    ['no lines', (p) => (p.lines = []), 'lines: must have'],
    ['nothing to do afterwards', (p) => (p.next = []), 'next: must have'],
    ['a link in the advice', (p) => (p.next[0]!.en = 'see www.x.test'), 'plain text'],
    ['a rotten plan', (p) => (p.soundness = 'unsound'), 'soundness: must be one of sound, risky'],
    ['two lines with one id', (p) => (p.lines[1]!.id = p.lines[0]!.id), 'unique'],
    ['an illegal move', (p) => (p.lines[0]!.moves[3]!.san = 'Nxb6'), 'Nxb6 is not legal'],
    ['the wrong side', (p) => (p.side = 'black'), 'must end with a move of the side that learns'],
    ['a line on the wrong turn', (p) => (p.lines[0]!.fromPly = 6), 'a move of the opponent'],
    ['two lines with one reply', (p) => (p.lines[1]!.moves = p.lines[0]!.moves), 'same move'],
    ['a line that is too short', (p) => p.lines[0]!.moves.splice(3), 'between moves 6 and 10'],
    [
      'a note about a piece that is not there',
      (p) => (p.lines[0]!.moves[0]!.note.en = 'It hits the queen on e4.'),
      'says queen on e4',
    ],
  ])('rejects %s', (_name, change, message) => {
    expect(errorsAfter(change)).toContain(message)
  })

  it('is not mistaken for a trap, nor a trap for a plan', () => {
    expect(readLesson(scotch()).ok).toBe(false)
    const trap = files.find((f) => f.file === 'club-legal-mate.json')!.json
    expect(readPlan(trap).ok).toBe(false)
    const { lesson } = checkLessonFile(trap)
    expect(lesson && isPlan(lesson)).toBe(false)
  })

  it('becomes a guide whose lines all start at move 1', () => {
    const plan = scotch()
    const guide = compilePlan(plan)
    expect(guide).toMatchObject({ id: 'club-scotch-plan:plan', color: 'white', next: plan.next })
    expect(guide.lines.map((l) => l.when.en)).toEqual([
      'If the opponent plays 4…Nf6',
      'If the opponent plays 4…Bc5',
      'If the opponent plays 4…Nxd4',
    ])
    for (const [i, line] of guide.lines.entries()) {
      const steps = buildOpeningSteps(guide, line.id)
      expect(steps).toHaveLength(plan.setup.length + plan.lines[i]!.moves.length)
      expect(steps[0]).toMatchObject({ san: 'e4', isUserMove: true })
    }
  })

  it('may leave the setup early', () => {
    const plan = scotch()
    // 2…d6 instead of 2…Nc6.
    const moves = 'd6 d4 exd4 Nxd4 Nf6 Nc3 Be7 Be2 O-O O-O'
      .split(' ')
      .map((san) => ({ san, note: { tr: '-', en: '-' } }))
    plan.lines = [{ ...plan.lines[0]!, fromPly: 3, moves }]
    const [line] = compilePlan(plan).lines
    expect(line!.when.en).toBe('If the opponent plays 2…d6')
    expect(line!.moves.slice(0, 4).map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'd6'])
  })

  it('has its own line in the index and one part to review', () => {
    const entry = planEntryOf(scotch())
    const index = buildLessonIndex([scotch()])
    expect(readLessonIndex(JSON.parse(JSON.stringify(index)))).toEqual({ ok: true, value: index })
    expect(partsOf(entry)).toEqual(['plan'])
    expect(partColor(entry, 'plan')).toBe('white')
    const now = Date.parse('2027-01-03T12:00:00Z')
    expect(suggestLesson([entry], new Set(), new Map(), now)).toEqual({
      kind: 'new',
      lesson: entry,
      part: 'plan',
    })
  })
})
