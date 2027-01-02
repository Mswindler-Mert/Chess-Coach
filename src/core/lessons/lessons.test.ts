import { describe, expect, it } from 'vitest'
import { INDEX_FILE, LESSONS_DIR, readLessonFiles } from '../../../scripts/lib/lessonFiles'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildOpeningSteps } from '../openings/guides'
import { compileVideoLesson, lessonProgressId } from './compile'
import { buildLessonIndex, expandLesson, lessonContentHash } from './expand'
import { readLesson, readLessonIndex } from './schema'
import { checkNotes, plainNote } from './textCheck'
import { checkLessonFile } from './verify'
import type { VideoLesson } from './types'

const files = await readLessonFiles()
const byId = (id: string): VideoLesson => {
  const read = readLesson(files.find((f) => f.file === `${id}.json`)?.json)
  if (!read.ok) throw new Error(read.errors.join('; '))
  return read.value
}
const shilling = () => byId('club-blackburne-shilling')

/** Errors of a lesson after `change`, with a fresh hash so only the change itself is judged. */
function errorsAfter(change: (lesson: VideoLesson) => void): string {
  const lesson = structuredClone(shilling())
  change(lesson)
  lesson.verification.contentHash = lessonContentHash(lesson)
  return checkLessonFile(lesson).errors.join('\n')
}

describe('published lessons (public/lessons)', () => {
  it.each(files.map((f) => [f.file, f.json] as const))(
    '%s has legal moves, true notes and an up-to-date engine stamp',
    (file, json) => {
      const { lesson, errors } = checkLessonFile(json)
      expect(errors).toEqual([])
      expect(`${lesson?.id}.json`).toBe(file)
    },
  )

  it('lists exactly these lessons in index.json', async () => {
    const index: unknown = JSON.parse(await readFile(join(LESSONS_DIR, INDEX_FILE), 'utf8'))
    const read = readLessonIndex(index)
    expect(read.ok && read.value).toEqual(
      buildLessonIndex(files.map((f) => checkLessonFile(f.json).lesson!)),
    )
  })

  it('has at least one risky trap that teaches the refutation', () => {
    expect(shilling().soundness).toBe('risky')
    expect(shilling().refute.length).toBeGreaterThan(1)
  })
})

describe('checkLessonFile rejects broken lessons', () => {
  it('accepts the unchanged lesson', () => {
    expect(errorsAfter(() => {})).toBe('')
  })

  it.each<[string, (lesson: VideoLesson) => void, string]>([
    ['an illegal setup move', (l) => (l.setup[2]!.san = 'Nf6'), 'Nf6 is not legal'],
    ['an illegal move in a branch', (l) => (l.attack[0]!.moves[1]!.san = 'Qxh2'), 'not legal'],
    ['a missing mate sign', (l) => (l.attack[0]!.moves[5]!.san = 'Nf3'), 'write Nf3#'],
    ['an illegal alternative', (l) => (l.refute[0]!.moves[0]!.acceptAlso = ['Qh5']), 'Qh5'],
    ['a move with markup in it', (l) => (l.setup[0]!.san = '<b>e4'), 'invalid value'],
    ['a note with HTML', (l) => (l.setup[0]!.note.tr = '<img src=x>'), 'plain text'],
    ['a note with a link', (l) => (l.setup[0]!.note.en = 'see https://x.test'), 'plain text'],
    ['a missing translation', (l) => (l.idea.en = ''), 'must not be empty'],
    ['an endless note', (l) => (l.setup[0]!.note.en = 'a'.repeat(400)), 'longer than'],
    ['no refutation', (l) => (l.refute = []), 'refute: must have'],
    ['the wrong trap side', (l) => (l.trapSide = 'white'), 'must end with a move'],
    [
      'an attack that starts early',
      (l) => (l.attack[0]!.fromPly = 6),
      'starts at the key position',
    ],
    ['a refutation on the wrong turn', (l) => (l.refute[0]!.fromPly = 5), 'defending side'],
    ['two branches with one first move', (l) => (l.refute[1]!.moves = l.attack[0]!.moves), 'same'],
    [
      'an id that does not match the video',
      (l) => (l.video = { id: 'abcdefghijk', title: 'T', channel: 'C', publishedAt: '2026-01-01' }),
      'must match the source video',
    ],
    [
      'a bad video id',
      (l) => (l.video = { id: '../../etc', title: 'T', channel: 'C', publishedAt: '2026-01-01' }),
      'video.id',
    ],
  ])('%s', (_name, change, message) => {
    expect(errorsAfter(change)).toContain(message)
  })

  it('an edit after the engine check', () => {
    const lesson = structuredClone(shilling())
    lesson.setup[0]!.note.en = 'Edited later.'
    expect(checkLessonFile(lesson).errors.join()).toContain('changed after its engine check')
  })

  it('junk input', () => {
    for (const junk of [null, 5, 'x', [], {}, { schemaVersion: 2 }]) {
      expect(checkLessonFile(junk).lesson).toBeNull()
    }
  })

  it('unknown fields never reach the app', () => {
    const read = readLesson({ ...shilling(), onload: 'alert(1)' })
    expect(read.ok && 'onload' in read.value).toBe(false)
  })
})

describe('checkNotes', () => {
  const problemsFor = (tr: string, en: string) => {
    const lesson = structuredClone(shilling())
    lesson.setup[7]!.note = { tr, en } // 4…Qg5, hitting e5 and g2
    const expanded = expandLesson(lesson)
    if (!expanded.ok) throw new Error('unexpected')
    return checkNotes(expanded.value).map((p) => p.message)
  }

  it('accepts pieces, squares and threats that are on the board', () => {
    expect(
      problemsFor(
        "Vezir e5'teki ata ve g2’deki piyona saldırır, Qxg2 tehdidi var.",
        'It hits the knight on e5 and the g2 pawn; Qxg2 is the threat.',
      ),
    ).toEqual([])
  })

  it('finds a piece that is not there, in either language', () => {
    expect(problemsFor("e5'teki file saldırır.", 'It hits e5.')).toHaveLength(1)
    expect(problemsFor('e5’e saldırır.', 'It hits the rook on e5.')).toHaveLength(1)
    expect(problemsFor('Saldırır.', 'It hits the h5 bishop.')).toHaveLength(1)
  })

  it('finds a move that is impossible here', () => {
    expect(problemsFor('Sıradaki tehdit Rxa7.', 'Next.')).toEqual([
      'tr: names Rxa7, not possible here',
    ])
  })

  describe('pins', () => {
    /** Problems of a note on the last of `sans`, played from the start. */
    const problemsAfter = (sans: string, tr: string, en = 'Fine.') => {
      const moves = sans.split(' ').map((san) => ({ san, note: { tr: '-', en: '-' } }))
      moves.at(-1)!.note = { tr, en }
      const trapSide = moves.length % 2 === 1 ? 'white' : 'black'
      const expanded = expandLesson({
        ...shilling(),
        trapSide,
        setup: moves,
        attack: [],
        refute: [],
      })
      if (!expanded.ok) throw new Error(expanded.errors.join('; '))
      return checkNotes(expanded.value).map((p) => p.message)
    }
    const falsePin = (language: string) => `${language}: tells of a pin that is not there`

    it('finds a pin that the opponent’s own pawn rules out', () => {
      // Read from a real video: the pawn is still on d7, between the knight and the king.
      const line = 'e4 c5 Nc3 g6 f4 Bg7 Nf3 Nc6 Bb5'
      const tr = 'Fili aktif b5 karesine getirir ve c6 atını şaha açmazlar.'
      const en = 'Develop the bishop to b5 pinning the c6 knight.'
      expect(problemsAfter(line, tr, en)).toEqual([falsePin('tr'), falsePin('en')])
      // With the d-pawn gone the same words are true.
      expect(problemsAfter('e4 c5 Nc3 d6 f4 Nc6 Nf3 Nf6 Bb5', tr, en)).toEqual([])
    })

    it('accepts pins against the king or queen, and words about ending or preventing one', () => {
      const pinned = 'e4 e5 Nf3 d6 Bc4 Bg4'
      expect(problemsAfter(pinned, 'Fil atı vezire açmaza alır.', 'Pins the knight.')).toEqual([])
      expect(problemsAfter(`${pinned} h3`, 'At hâlâ açmazda.', 'It is still pinned.')).toEqual([])
      expect(
        problemsAfter('e4 e5 Nf3 d6 h3', 'Atın açmaza alınmasını önler.', 'Stops Bg4 pinning.'),
      ).toEqual([])
    })

    it('asks the moved piece itself for the pin it is said to make', () => {
      const line = 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 Nc6 Bb3'
      expect(problemsAfter(line, 'Fil atı açmaza alır.')).toEqual([falsePin('tr')])
      expect(problemsAfter(line, 'f3 atı açmazda.')).toEqual([])
    })
  })

  it('has a neutral fallback note for every move', () => {
    const expanded = expandLesson(shilling())
    if (!expanded.ok) throw new Error('unexpected')
    const { attack, refute } = expanded.value
    expect(plainNote(attack[0]!.steps.at(-1)!).tr).toBe('At → f3: şah mat.')
    expect(plainNote(attack[0]!.steps[1]!).en).toBe('Queen captures on g2 (Qxg2).')
    expect(plainNote(refute[0]!.steps[2]!).tr).toBe('Rok yapılır (O-O).')
  })
})

describe('compileVideoLesson', () => {
  const guides = compileVideoLesson(shilling())

  it('gives each role its own colour and lines', () => {
    expect(guides.attack.color).toBe('black')
    expect(guides.refute.color).toBe('white')
    expect(guides.attack.lines).toHaveLength(1)
    expect(guides.refute.lines).toHaveLength(2)
    expect(lessonProgressId('club-x', 'refute')).toBe('video:club-x:refute')
  })

  it('does not give a refutation away in its cue', () => {
    for (const line of guides.refute.lines) {
      expect(line.when.tr + line.when.en).not.toContain(line.moves[0]!.san)
      expect(line.when.tr).toMatch(/Karar senin: [45]\. hamle/)
    }
    expect(guides.attack.lines[0]!.when.tr).toBe('Rakip 5.Nxf7 oynarsa')
  })

  it('plays the attack from move one to mate', () => {
    const steps = buildOpeningSteps(guides.attack, 'main')
    expect(steps[0]!.san).toBe('e4')
    expect(steps.at(-1)!.san).toBe('Nf3#')
    expect(steps.at(-1)!.isUserMove).toBe(true)
  })

  it('can start where the trap is already on the board', () => {
    const own = compileVideoLesson(shilling(), { fromEntry: true })
    expect(buildOpeningSteps(own.refute, 'take-knight').map((s) => s.san)[0]).toBe('Nxd4')
    const attack = buildOpeningSteps(own.attack, 'main')
    expect(attack.slice(0, 3).map((s) => [s.san, s.isUserMove])).toEqual([
      ['Nxe5', false],
      ['Qg5', true],
      ['Nxf7', false],
    ])
  })

  it('never makes the defender practise the mistake', () => {
    const early = buildOpeningSteps(guides.refute, 'take-knight')
    expect(early.map((s) => s.san)).not.toContain('Nxe5')
    expect(early[6]).toMatchObject({ san: 'Nxd4', isUserMove: true, acceptAlso: ['O-O'] })
    const late = buildOpeningSteps(guides.refute, 'already-took')
    expect(late[0]).toMatchObject({ san: 'Bxf7+', isUserMove: true })
  })
})
