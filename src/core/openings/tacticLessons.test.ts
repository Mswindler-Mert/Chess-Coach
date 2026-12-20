import { describe, expect, it } from 'vitest'
import { TACTIC_LINES_TOTAL } from './counts'
import { buildOpeningSteps, buildWhatIfSteps, openingLineKey, whatIfStartFen } from './guides'
import { TACTIC_LESSONS } from './tacticLessons'

describe('TACTIC_LESSONS', () => {
  it('contains the 4 required middlegame tactical lessons with legal moves and bilingual copy', () => {
    expect(TACTIC_LESSONS.map((l) => l.id)).toEqual([
      'fork-escape',
      'back-rank-mate',
      'attacking-pinned',
      'checks-captures-threats',
    ])

    for (const lesson of TACTIC_LESSONS) {
      expect(lesson.name.tr.trim()).not.toBe('')
      expect(lesson.name.en.trim()).not.toBe('')
      expect(lesson.idea.tr.trim()).not.toBe('')
      expect(lesson.idea.en.trim()).not.toBe('')
      expect(lesson.lines.length).toBeGreaterThanOrEqual(2)

      const lineIds = new Set<string>()
      for (const line of lesson.lines) {
        expect(lineIds.has(line.id)).toBe(false)
        lineIds.add(line.id)
        expect(line.startFen).toBeTruthy()
        const steps = buildOpeningSteps(lesson, line.id)
        expect(steps.length).toBe(line.moves.length)
        expect(steps.some((s) => s.isUserMove)).toBe(true)
        expect(steps[0]?.fenBefore).toBe(line.startFen)

        steps.forEach((step, idx) => {
          expect(step.note.tr.trim()).not.toBe('')
          expect(step.note.en.trim()).not.toBe('')
          expect(step.uci.length).toBeGreaterThanOrEqual(4)
          for (const scenario of step.whatIfs ?? []) {
            expect(scenario.prompt.tr.trim()).not.toBe('')
            expect(scenario.prompt.en.trim()).not.toBe('')
            expect(scenario.takeaway.tr.trim()).not.toBe('')
            expect(scenario.takeaway.en.trim()).not.toBe('')
            const startFen = whatIfStartFen(steps, idx, scenario)
            const wiSteps = buildWhatIfSteps(startFen, scenario)
            expect(wiSteps.length).toBe(scenario.moves.length)
            expect(wiSteps.length).toBeGreaterThan(0)
          }
        })
      }
    }

    expect(openingLineKey('fork-escape', 'guard-fork-square')).toBe('fork-escape:guard-fork-square')
  })

  it('keeps TACTIC_LINES_TOTAL in sync with TACTIC_LESSONS', () => {
    expect(TACTIC_LINES_TOTAL).toBe(TACTIC_LESSONS.reduce((sum, g) => sum + g.lines.length, 0))
  })
})
