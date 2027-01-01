import { Chess } from 'chess.js'
import type { PositionRequest } from '../analysis/analyzeGame'
import type { BilingualText } from '../openings/guides'
import { ACCEPT_MARGIN } from '../training/puzzles'
import { winPercent } from '../analysis/winPercent'
import { checkWithEngine, type CheckedMove, type LessonEvaluator } from './engineCheck'
import { canonicalSan, expandLesson, lessonContentHash, type LessonStep } from './expand'
import { readDraft } from './schema'
import { checkNotes, plainNote } from './textCheck'
import {
  LESSON_SCHEMA_VERSION,
  otherColor,
  type LessonBranch,
  type LessonDraft,
  type LessonMove,
  type LessonVideo,
  type VideoLesson,
} from './types'
import { checkLessonFile } from './verify'

export interface DraftResult {
  draft: LessonDraft
  /** What was left out on the way, for the person who approves the lesson. */
  dropped: string[]
}
type Outcome<T> = { ok: true; value: T } | { ok: false; errors: string[] }

/**
 * Writes every move the standard way. An impossible move in the setup fails the draft; a branch
 * with one is dropped, since the board was clearly misread there.
 */
function canonicalise(draft: LessonDraft): Outcome<DraftResult> {
  const play = (startFen: string, moves: readonly LessonMove[]): LessonMove[] | string => {
    const chess = new Chess(startFen)
    const played: LessonMove[] = []
    for (const move of moves) {
      const fen = chess.fen()
      const san = canonicalSan(fen, move.san)
      if (!san) return `${move.san} is not legal in ${fen}`
      chess.move(san)
      played.push({ ...move, san })
    }
    return played
  }

  const chess = new Chess()
  const fens = [chess.fen()]
  const setup = play(chess.fen(), draft.setup)
  if (typeof setup === 'string') return { ok: false, errors: [`setup: ${setup}`] }
  for (const move of setup) {
    chess.move(move.san)
    fens.push(chess.fen())
  }
  const dropped: string[] = []
  const branches = (list: readonly LessonBranch[]) =>
    list.flatMap((branch): LessonBranch[] => {
      const fen = fens[branch.fromPly ?? setup.length]
      const moves = fen ? play(fen, branch.moves) : 'starts after the setup'
      if (typeof moves !== 'string') return [{ ...branch, moves }]
      dropped.push(`${branch.id}: ${moves}`)
      return []
    })
  const value = {
    ...draft,
    setup,
    attack: branches(draft.attack),
    refute: branches(draft.refute),
  }
  return { ok: true, value: { draft: value, dropped } }
}

const sansOf = (moves: readonly LessonMove[]) => moves.map((m) => m.san)

const startsLike = (a: LessonBranch) => (b: LessonBranch) =>
  a.fromPly === b.fromPly && a.moves[0]?.san === b.moves[0]?.san

/** How many moves two lines share from the start. */
function sharedLength(a: readonly LessonMove[], b: readonly LessonMove[]): number {
  let length = 0
  while (length < Math.min(a.length, b.length) && a[length]!.san === b[length]!.san) length++
  return length
}

/** Which of two places the trap starts from, when the readings chose different ones. */
export type Cut = 'early' | 'late'

/** The same reading with the start of the trap moved back: the end of its setup joins the attack. */
function cutEarlier(draft: LessonDraft, length: number): LessonDraft {
  const tail = draft.setup.slice(length)
  return {
    ...draft,
    setup: draft.setup.slice(0, length),
    attack: draft.attack.map((b) => ({ ...b, moves: [...tail, ...b.moves] })),
    // An answer to a later moment does not answer this one.
    refute: draft.refute.flatMap(({ fromPly = draft.setup.length, ...b }) =>
      fromPly > length ? [] : [fromPly === length ? b : { ...b, fromPly }],
    ),
  }
}

/** The same reading with the start of the trap moved on along its own main line. */
function cutLater(draft: LessonDraft, length: number): LessonDraft {
  const skipped = length - draft.setup.length
  const tail = draft.attack[0]!.moves.slice(0, skipped)
  return {
    ...draft,
    setup: [...draft.setup, ...tail],
    attack: draft.attack
      .filter((b) => b.moves.length > skipped && sharedLength(b.moves, tail) === skipped)
      .map((b) => ({ ...b, moves: b.moves.slice(skipped) })),
    refute: draft.refute.map((b) => ({ ...b, fromPly: b.fromPly ?? draft.setup.length })),
  }
}

/**
 * Models often read the same moves but disagree on which of them is the bait. When one setup simply
 * runs on along the other reading's main line, both are cut at the same place. Any different move
 * leaves them as they are, and `agree` refuses them.
 */
function sameCut(one: LessonDraft, two: LessonDraft, cut: Cut): [LessonDraft, LessonDraft] {
  const [short, long] = one.setup.length <= two.setup.length ? [one, two] : [two, one]
  const skipped = long.setup.length - short.setup.length
  const line = [...short.setup, ...(short.attack[0]?.moves ?? [])]
  // The trap starts with the same side to move, and something must be left of the line after it.
  if (skipped === 0 || skipped % 2 !== 0 || line.length <= long.setup.length) return [one, two]
  if (sharedLength(line, long.setup) < long.setup.length) return [one, two]
  const at = cut === 'early' ? short.setup.length : long.setup.length
  const move = (draft: LessonDraft) =>
    draft.setup.length > at
      ? cutEarlier(draft, at)
      : draft.setup.length < at
        ? cutLater(draft, at)
        : draft
  return [move(one), move(two)]
}

/**
 * Combines two independent readings of the same video. The way into the trap must be identical,
 * apart from where it ends (`sameCut`); each branch keeps only the moves both readings saw. Texts
 * come from the first reading. Of the lines that start with the same move only the first stays,
 * since `expandLesson` refuses such pairs.
 */
export function agree(first: unknown, second: unknown, cut: Cut = 'early'): Outcome<DraftResult> {
  const reads = [first, second].map((input, i): Outcome<DraftResult> => {
    const read = readDraft(input)
    const result = read.ok ? canonicalise(read.value) : read
    return result.ok
      ? result
      : { ok: false, errors: result.errors.map((e) => `reading ${i + 1}: ${e}`) }
  })
  const errors = reads.flatMap((r) => (r.ok ? [] : r.errors))
  const [a, b] = reads
  if (!a?.ok || !b?.ok) return { ok: false, errors }

  const [one, two] = sameCut(a.value.draft, b.value.draft, cut)
  if (one.trapSide !== two.trapSide) errors.push('the readings disagree on who sets the trap')
  if (sansOf(one.setup).join(' ') !== sansOf(two.setup).join(' ')) {
    errors.push(
      `the readings disagree on the setup: "${sansOf(one.setup).join(' ')}" / "${sansOf(two.setup).join(' ')}"`,
    )
  }
  if (errors.length > 0) return { ok: false, errors }

  const dropped = a.value.dropped
  const starts = [a, b].map((r) => r.value.draft.setup.length)
  if (starts[0] !== starts[1]) {
    dropped.push(`the readings start the trap after ${starts.join(' / ')} half-moves`)
  }
  const common = (name: 'attack' | 'refute', learner: 'white' | 'black') => {
    const kept: LessonBranch[] = []
    for (const branch of one[name]) {
      const earlier = kept.find(startsLike(branch))
      if (earlier) {
        dropped.push(`${branch.id}: starts with the same move as ${earlier.id}`)
        continue
      }
      const twins = two[name].filter(startsLike(branch))
      if (twins.length === 0) {
        dropped.push(`${branch.id}: only one reading has it`)
        continue
      }
      let length = Math.max(...twins.map((twin) => sharedLength(branch.moves, twin.moves)))
      // The defender starts both kinds of branch; end on a move the user gets to play.
      const learnerStarts = learner !== one.trapSide
      if (length % 2 !== (learnerStarts ? 1 : 0)) length--
      if (length < (learnerStarts ? 1 : 2)) {
        dropped.push(`${branch.id}: the readings agree on too few moves`)
        continue
      }
      kept.push({ ...branch, moves: branch.moves.slice(0, length) })
    }
    return kept
  }
  const attack = common('attack', one.trapSide)
  const refute = common('refute', otherColor(one.trapSide))
  if (attack[0]?.id !== 'attack-1') errors.push('the readings disagree on the trap itself')
  if (refute.length === 0) errors.push('the readings share no correct answer to the trap')
  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, value: { draft: { ...one, attack, refute }, dropped } }
}

/** Replaces notes that say something the board does not show with a plain true one. */
function fixNotes(draft: LessonDraft): Outcome<{ draft: LessonDraft; replaced: string[] }> {
  const fixed = structuredClone(draft)
  const expanded = expandLesson(fixed)
  if (!expanded.ok) return expanded
  const notes = new Map<string, { move: LessonMove; step: LessonStep }>()
  const add = (path: string, moves: LessonMove[], steps: readonly LessonStep[]) =>
    steps.forEach((step, i) => notes.set(`${path}[${i}].note`, { move: moves[i]!, step }))
  add('setup', fixed.setup, expanded.value.setup)
  for (const name of ['attack', 'refute'] as const) {
    fixed[name].forEach((branch, b) =>
      add(`${name}[${b}].moves`, branch.moves, expanded.value[name][b]!.steps),
    )
  }
  const replaced: string[] = []
  for (const problem of checkNotes(expanded.value)) {
    const target = notes.get(problem.path)
    if (!target) continue
    const text: BilingualText = plainNote(target.step)
    if (target.move.note.tr !== text.tr) replaced.push(`${problem.path}: ${problem.message}`)
    target.move.note = text
  }
  return { ok: true, value: { draft: fixed, replaced } }
}

export interface CurationEngine {
  name: string
  depth: number
  evaluate: LessonEvaluator
  /** The engine's few best moves, in UCI notation. */
  candidates: (request: PositionRequest) => Promise<string[]>
}

/** Lets the user play other moves the engine rates as good, so practice never calls them wrong. */
async function addAlternatives(draft: LessonDraft, engine: CurationEngine): Promise<void> {
  const expanded = expandLesson(draft)
  if (!expanded.ok) return
  const { setup, startFen } = expanded.value
  for (const name of ['attack', 'refute'] as const) {
    const learner = name === 'attack' ? draft.trapSide : otherColor(draft.trapSide)
    for (const [b, item] of expanded.value[name].entries()) {
      const played = setup.slice(0, item.fromPly).map((s) => s.uci)
      // The setup's own move here is the one this branch improves on.
      const avoided = setup[item.fromPly]?.san
      for (const [i, step] of item.steps.entries()) {
        const request = { startFen, moves: [...played], fen: step.fenBefore }
        played.push(step.uci)
        if (step.side !== learner || step.mate) continue
        const best = winPercent((await engine.evaluate(request)).score)
        const good: string[] = []
        for (const uci of await engine.candidates(request)) {
          const chess = new Chess(step.fenBefore)
          const move = chess.move(uci)
          if (move.san === step.san || (i === 0 && move.san === avoided)) continue
          if (chess.isGameOver() && !chess.isCheckmate()) continue
          const after = chess.isCheckmate()
            ? 100
            : 100 -
              winPercent(
                (
                  await engine.evaluate({
                    startFen,
                    moves: [...request.moves, move.lan],
                    fen: chess.fen(),
                  })
                ).score,
              )
          if (best - after <= ACCEPT_MARGIN) good.push(move.san)
        }
        if (good.length > 0) draft[name][b]!.moves[i]!.acceptAlso = good
      }
    }
  }
}

export interface CuratedLesson {
  lesson: VideoLesson
  dropped: string[]
  /** Notes that did not match the board and were replaced. */
  replaced: string[]
  moves: CheckedMove[]
}

/**
 * Turns two readings of a video into a lesson, or explains why it cannot be one. If the readings
 * start the trap at different moves, the engine decides which of the two is a real mistake.
 */
export async function curateLesson(
  video: LessonVideo,
  reads: readonly unknown[],
  engine: CurationEngine,
  options: { promptVersion: number; today: string },
): Promise<Outcome<CuratedLesson>> {
  if (reads.length !== 2) return { ok: false, errors: ['two readings are needed'] }
  const early = agree(reads[0], reads[1], 'early')
  const first = early.ok ? await checkDraft(video, early.value, engine, options) : early
  if (first.ok) return first
  const late = agree(reads[0], reads[1], 'late')
  if (!late.ok || (early.ok && early.value.draft.setup.length === late.value.draft.setup.length)) {
    return first
  }
  const second = await checkDraft(video, late.value, engine, options)
  return second.ok ? second : { ok: false, errors: [...first.errors, ...second.errors] }
}

/** Runs one agreed draft through the notes check and the engine lock. */
async function checkDraft(
  video: LessonVideo,
  agreed: DraftResult,
  engine: CurationEngine,
  { promptVersion, today }: { promptVersion: number; today: string },
): Promise<Outcome<CuratedLesson>> {
  const noted = fixNotes(agreed.draft)
  if (!noted.ok) return noted
  const { draft, replaced } = noted.value
  const { dropped } = agreed

  // The same question must get the same answer in both engine passes.
  const answers = new Map<string, ReturnType<LessonEvaluator>>()
  const evaluate: LessonEvaluator = (request) => {
    const key = `${request.fen}|${request.moves.join(' ')}`
    let answer = answers.get(key)
    if (!answer) answers.set(key, (answer = engine.evaluate(request)))
    return answer
  }
  await addAlternatives(draft, { ...engine, evaluate })
  const expanded = expandLesson(draft)
  if (!expanded.ok) return expanded
  const check = await checkWithEngine(expanded.value, draft.trapSide, evaluate)
  if (check.setupErrors.length > 0) return { ok: false, errors: check.setupErrors }
  const failed = new Map(check.branches.filter((b) => b.errors.length > 0).map((b) => [b.id, b]))
  const main = failed.get(draft.attack[0]!.id)
  if (main) return { ok: false, errors: main.errors }
  const keep = (branches: LessonBranch[]) => branches.filter((b) => !failed.has(b.id))
  // An answer that goes wrong late is still right up to there. Its start passed every check, so
  // only the moves from the first problem on are lost. It must end on a move of the learner.
  const refute = draft.refute.flatMap((branch): LessonBranch[] => {
    const at = failed.get(branch.id)?.failedAt
    if (!failed.has(branch.id)) return [branch]
    if (!at) return []
    return [{ ...branch, moves: branch.moves.slice(0, at % 2 === 1 ? at : at - 1) }]
  })
  if (refute.length === 0)
    return { ok: false, errors: [...failed.values()].flatMap((b) => b.errors) }
  const shortened = new Set(refute.map((b) => b.id))
  for (const branch of failed.values()) {
    const note = shortened.has(branch.id) ? ' (only the moves before this stay)' : ''
    dropped.push(`${branch.id}: ${branch.errors.join('; ')}${note}`)
  }

  const lesson: VideoLesson = {
    schemaVersion: LESSON_SCHEMA_VERSION,
    id: `yt-${video.id}`,
    addedAt: today,
    video,
    ...draft,
    attack: keep(draft.attack),
    refute,
    soundness: check.soundness,
    verification: {
      engine: engine.name,
      depth: engine.depth,
      promptVersion,
      checkedAt: today,
      contentHash: '',
    },
  }
  lesson.verification.contentHash = lessonContentHash(lesson)
  // The same gate the app's own tests use, on the finished file.
  const { errors } = checkLessonFile(lesson)
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, value: { lesson, dropped, replaced, moves: check.moves } }
}
