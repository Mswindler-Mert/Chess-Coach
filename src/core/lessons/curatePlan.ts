import { Chess } from 'chess.js'
import type { Color } from '../games/model'
import type { BilingualText } from '../openings/guides'
import {
  addAlternatives,
  fixNotes,
  playLegal,
  rememberAnswers,
  sharedLength,
  signLesson,
  stampOf,
  type CuratedLesson,
  type CurationEngine,
  type CurationOptions,
  type Outcome,
} from './draft'
import { checkPlanWithEngine, engineErrors } from './engineCheck'
import { expandPlan, PLAN_PLIES } from './expand'
import { LIMITS, readPlanDraft } from './schema'
import { LESSON_SCHEMA_VERSION, type LessonMove, type LessonVideo, type PlanDraft } from './types'

/** One line of a plan, written out from move 1. */
export interface FullLine {
  id: string
  title: BilingualText
  moves: LessonMove[]
}

type PlanTexts = Pick<PlanDraft, 'idea' | 'takeaway' | 'next'>

export interface PlanAgreement {
  draft: PlanDraft
  /** The second reading's words, for when the first ones do not fit the finished lesson. */
  spare: PlanTexts
  lines: FullLine[]
  dropped: string[]
}

/** Shortens a line by a move if needed, so that it ends with a move of `side`. */
function endOnOwnMove(moves: readonly LessonMove[], side: Color): LessonMove[] {
  const ownEnd = moves.length % 2 === (side === 'white' ? 1 : 0)
  return moves.slice(0, ownEnd ? moves.length : Math.max(0, moves.length - 1))
}

/** A reading with its lines written out. A line stops before the first impossible move. */
function readLines(input: unknown): Outcome<PlanAgreement> {
  const read = readPlanDraft(input)
  if (!read.ok) return read
  const draft = read.value
  const start = new Chess().fen()
  const setup = playLegal(start, draft.setup)
  if (setup.problem) return { ok: false, errors: [`setup: ${setup.problem}`] }
  const dropped: string[] = []
  const lines = draft.lines.flatMap(({ id, title, moves, fromPly }): FullLine[] => {
    const from = fromPly ?? setup.played.length
    if (from > setup.played.length) {
      dropped.push(`${id}: starts after the setup`)
      return []
    }
    const { played, problem } = playLegal(start, [...setup.played.slice(0, from), ...moves])
    if (problem) dropped.push(`${id}: ${problem} (only the moves before this count)`)
    return [{ id, title, moves: played }]
  })
  return {
    ok: true,
    value: { draft: { ...draft, setup: setup.played }, spare: draft, lines, dropped },
  }
}

/**
 * Combines two independent readings of a plan. Lines are compared from move 1, so it does not
 * matter where each reading ends the setup; of each line only the moves both readings saw stay.
 * Texts come from the first reading (see `fitTexts`).
 */
export function agreePlans(first: unknown, second: unknown): Outcome<PlanAgreement> {
  const reads = [first, second].map((input, i): Outcome<PlanAgreement> => {
    const read = readLines(input)
    return read.ok ? read : { ok: false, errors: read.errors.map((e) => `reading ${i + 1}: ${e}`) }
  })
  const [a, b] = reads
  if (!a?.ok || !b?.ok) return { ok: false, errors: reads.flatMap((r) => (r.ok ? [] : r.errors)) }
  const { draft, lines, dropped } = a.value
  const { side } = draft
  if (side !== b.value.draft.side) {
    return { ok: false, errors: ['the readings disagree on who plays the plan'] }
  }
  const shared = lines.flatMap((line): FullLine[] => {
    const seen = Math.max(0, ...b.value.lines.map((twin) => sharedLength(line.moves, twin.moves)))
    const moves = endOnOwnMove(line.moves.slice(0, Math.min(seen, PLAN_PLIES.max)), side)
    if (moves.length >= PLAN_PLIES.min) return [{ ...line, moves }]
    dropped.push(`${line.id}: the readings agree on ${moves.length} half-moves only`)
    return []
  })
  return shared.length > 0
    ? { ok: true, value: { draft, spare: b.value.draft, lines: shared, dropped } }
    : { ok: false, errors: ['the readings share no whole line of the plan', ...dropped] }
}

/**
 * Puts full lines into a plan's shape. The first line is the main one; the setup runs along it up
 * to the opponent's last choice the plan knows, and the other lines leave it where they differ.
 */
export function buildPlan(
  draft: PlanDraft,
  [main, ...others]: readonly [FullLine, ...FullLine[]],
): { plan: PlanDraft; dropped: string[] } {
  const { side } = draft
  const dropped: string[] = []
  const branches: { line: FullLine; at: number }[] = []
  for (const line of others) {
    const at = sharedLength(main.moves, line.moves)
    const opponentChooses = at % 2 === (side === 'white' ? 1 : 0)
    const twin = branches.find((b) => b.at === at && b.line.moves[at]!.san === line.moves[at]?.san)
    const problem =
      at === Math.min(main.moves.length, line.moves.length)
        ? `has the same moves as ${main.id}`
        : !opponentChooses
          ? `plays another move than ${main.id} in the same position`
          : at === 0
            ? 'answers another first move'
            : twin && `starts with the same move as ${twin.line.id}`
    if (problem) dropped.push(`${line.id}: ${problem}`)
    else branches.push({ line, at })
  }
  const shortest = side === 'white' ? 3 : 2
  const drafted = endOnOwnMove(main.moves.slice(0, sharedLength(main.moves, draft.setup)), side)
  const length = Math.max(
    shortest,
    Math.min(drafted.length, main.moves.length - 2),
    ...branches.map((b) => b.at),
  )
  const plan: PlanDraft = {
    ...draft,
    setup: main.moves.slice(0, length),
    lines: [{ line: main, at: length }, ...branches].map(({ line, at }) => ({
      id: line.id,
      title: line.title,
      moves: line.moves.slice(at, at + LIMITS.branchPlies),
      ...(at === length ? {} : { fromPly: at }),
    })),
  }
  return { plan, dropped }
}

const NUMBERED_MOVE =
  /(\d{1,2})\s?(\.{3}|…|\.)\s?(O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)(?![\p{L}\d])/gu

/**
 * A reading describes every line of the video, also those that did not get into the lesson. Words
 * that name a numbered move ("4. Ng5") no line here plays are about such a line, and nobody checked
 * it: they give way to the second reading's. Without those either, the first ones stay.
 */
export function fitTexts(plan: PlanDraft, spare: PlanTexts): PlanDraft {
  const bare = (moves: readonly LessonMove[]) => moves.map((m) => m.san.replace(/[+#]$/, ''))
  const setup = bare(plan.setup)
  const lines = plan.lines.map((l) => [...setup.slice(0, l.fromPly), ...bare(l.moves)])
  const fits = ({ tr, en }: BilingualText) =>
    [...`${tr}\n${en}`.matchAll(NUMBERED_MOVE)].every(([, number, dots, san]) => {
      const ply = Number(number) * 2 - (dots === '.' ? 2 : 1)
      return lines.some((line) => line[ply] === san)
    })
  const pick = (name: 'idea' | 'takeaway') => [plan[name], spare[name]].find(fits) ?? plan[name]
  const next = [plan.next, spare.next].map((steps) => steps.filter(fits))
  return {
    ...plan,
    idea: pick('idea'),
    takeaway: pick('takeaway'),
    next: next.find((steps) => steps.length > 0) ?? plan.next,
  }
}

/** The plan as a lesson would show it, next to what the engine says about it. */
async function checkLines(
  draft: PlanDraft,
  lines: readonly [FullLine, ...FullLine[]],
  engine: CurationEngine,
) {
  const built = buildPlan(draft, lines)
  const expanded = expandPlan(built.plan)
  if (!expanded.ok) return expanded
  const check = await checkPlanWithEngine(expanded.value, draft.side, engine.evaluate)
  return { ok: true as const, value: { ...built, check } }
}

/**
 * The part of a line the engine agrees with. A line that goes wrong late is still right up to
 * there, so it is cut before its first problem and looked at again. Each line is judged on its own,
 * so that a weak move cannot hide in the setup of the finished plan.
 */
async function soundPart(
  draft: PlanDraft,
  line: FullLine,
  engine: CurationEngine,
): Promise<Outcome<{ line: FullLine | null; problems: string[] }>> {
  const problems: string[] = []
  let { moves } = line
  for (;;) {
    const checked = await checkLines(draft, [{ ...line, moves }], engine)
    if (!checked.ok) return checked
    const { plan, check } = checked.value
    if (check.setupErrors.length > 0) return { ok: false, errors: check.setupErrors }
    const { errors, failedAt } = check.branches[0]!
    if (errors.length === 0) {
      // A very long line is shown, and was judged, only up to here.
      const judged = moves.slice(0, plan.setup.length + plan.lines[0]!.moves.length)
      return { ok: true, value: { line: { ...line, moves: judged }, problems } }
    }
    problems.push(...errors)
    const end = failedAt === null ? 0 : plan.setup.length + failedAt
    moves = endOnOwnMove(moves.slice(0, end), draft.side)
    if (moves.length < PLAN_PLIES.min) return { ok: true, value: { line: null, problems } }
  }
}

/** Turns two readings of a plan into a lesson, or explains why it cannot be one. */
export async function curatePlan(
  video: LessonVideo,
  reads: readonly unknown[],
  engine: CurationEngine,
  options: CurationOptions,
): Promise<Outcome<CuratedLesson>> {
  const agreed = agreePlans(reads[0], reads[1])
  if (!agreed.ok) return agreed
  const { draft, spare, lines, dropped } = agreed.value
  const memory = rememberAnswers(engine)

  const sound: FullLine[] = []
  const failures: string[] = []
  for (const line of lines) {
    const part = await soundPart(draft, line, memory)
    if (!part.ok) return part
    const { line: kept, problems } = part.value
    if (kept) sound.push(kept)
    if (problems.length === 0) continue
    failures.push(...problems)
    const note = kept ? ' (only the moves before this stay)' : ''
    dropped.push(`${line.id}: ${problems.join('; ')}${note}`)
  }
  const [main, ...others] = sound
  if (!main) return { ok: false, errors: failures }

  const checked = await checkLines(draft, [main, ...others], memory)
  if (!checked.ok) return checked
  const { check } = checked.value
  const errors = engineErrors(check)
  if (errors.length > 0) return { ok: false, errors }
  const noted = fixNotes(fitTexts(checked.value.plan, spare))
  if (!noted.ok) return noted
  const { draft: plan, replaced } = noted.value
  await addAlternatives(plan, memory)

  const lesson = signLesson({
    schemaVersion: LESSON_SCHEMA_VERSION,
    id: `yt-${video.id}`,
    addedAt: options.today,
    video,
    ...plan,
    soundness: check.soundness,
    verification: stampOf(engine, options),
  })
  if (!lesson.ok) return lesson
  dropped.push(...checked.value.dropped)
  const leftOut = draft.lines
    .filter(({ id }) => !plan.lines.some((line) => line.id === id))
    .map(({ title }) => title.tr)
  return {
    ok: true,
    value: { lesson: lesson.value, dropped, leftOut, replaced, moves: check.moves },
  }
}
