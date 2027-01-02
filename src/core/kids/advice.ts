import type { KidLine } from './types'
import type { StopReport } from './signals'
import type { WrongTry } from './visits'

/**
 * For a place where the child got stuck: what it may not see yet. Only slow wrong answers count, as
 * a fast one says nothing about what the child knows, and one of a kind is no pattern. It stays a
 * guess and is always worded as one.
 */
export type Slip =
  | 'takenBack'
  | 'lost'
  | 'guard'
  | 'king'
  | 'notCheck'
  | 'wayOut'
  | 'stalemate'
  | 'way'
  | 'better'
  | 'castle'
  | 'setup'

/** This many of the same kind before anything is said. */
const PATTERN = 2

const LINES: Readonly<Record<string, Slip>> = {
  'kids.wrong.better': 'better',
  'kids.wrong.betterWay': 'better',
  'kids.wrong.noTake': 'better',
  'kids.wrong.twoMoves': 'better',
  'kids.wrong.guarded': 'guard',
  'kids.wrong.stillCheck': 'king',
  'kids.wrong.exposed': 'king',
  'kids.wrong.notCheck': 'notCheck',
  'kids.wrong.takeNoCheck': 'notCheck',
  'kids.wrong.kingRuns': 'wayOut',
  'kids.wrong.stepsBetween': 'wayOut',
  'kids.rescue.notMate': 'wayOut',
  'kids.rescue.cannotHelp': 'wayOut',
  'kids.rescue.cannotMove': 'stalemate',
  'kids.rescue.notStalemate': 'stalemate',
  'kids.wrong.stalemate': 'stalemate',
  'kids.wrong.limit': 'way',
  'kids.wrong.colour': 'way',
  'kids.wrong.pawnBlocked': 'way',
  'kids.wrong.pawnMoved': 'way',
  'kids.wrong.cannotReach': 'way',
} satisfies Partial<Record<KidLine, Slip>>

const GROUPS: Readonly<Record<string, Slip>> = {
  back: 'takenBack',
  lose: 'lost',
  looks: 'king',
  guards: 'king',
  no: 'way',
  castle: 'castle',
}

/** The kind of mistake behind what the fox said about it. */
export const slipOf = (say: string): Slip | null =>
  LINES[say] ?? GROUPS[/^kids\.(\w+)\./.exec(say)?.[1] ?? ''] ?? null

export interface Advice {
  slip: Slip
  /** A position to set up on a real board, and the question it belongs to. */
  example: { task: string; tried: WrongTry } | null
}

const pieces = ({ board }: WrongTry) => board.replace(/[^a-z]/gi, '').length

/** What may be behind the trouble at a stop marked as stuck; null when nothing stands out. */
export function adviceFor({ mark, questions }: StopReport): Advice | null {
  if (mark !== 'stuck') return null
  const found = new Map<Slip, { count: number; examples: { task: string; tried: WrongTry }[] }>()
  const entry = (slip: Slip) => {
    const known = found.get(slip) ?? { count: 0, examples: [] }
    found.set(slip, known)
    return known
  }
  for (const { id, tries, slowWrongs } of questions) {
    if (id.startsWith('setup-') && slowWrongs > 0) entry('setup').count += slowWrongs
    for (const tried of tries) {
      const slip = tried.fast || !tried.say ? null : slipOf(tried.say)
      if (!slip) continue
      const kind = entry(slip)
      kind.count++
      kind.examples.push({ task: id, tried })
    }
  }
  const [most] = [...found].toSorted(([, a], [, b]) => b.count - a.count)
  if (!most || most[1].count < PATTERN) return null
  const [slip, { examples }] = most
  // The fewer pieces, the sooner it stands on the table.
  const [example] = examples.toSorted((a, b) => pieces(a.tried) - pieces(b.tried))
  return { slip, example: example ?? null }
}
