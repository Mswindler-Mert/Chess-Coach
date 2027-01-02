import type { Square } from 'chess.js'
import { useEffect, useState } from 'react'
import { checkArrows } from '../../core/kids/attack'
import { play, toFen, type Placement } from '../../core/kids/board'
import type { KidLine, WatchStep } from '../../core/kids/types'
import { t } from '../../i18n'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame } from './parts'
import { whenQuiet } from './voice'

/** Time to read the sentence before the piece moves. */
const READ_MS = 900
/** A sentence that takes longer than this is cut off. */
const LONGEST_MS = 8000

interface Frame {
  /** Goes up when the pieces are set up anew instead of moving. */
  scene: number
  say: KidLine
  board: Placement
  from?: Square
  to?: Square
  marks?: readonly Square[]
  ms: number
}

/** Two pictures per step: the position with its sentence, then the move. */
function framesOf(steps: readonly WatchStep[]): Frame[] {
  let board: Placement = {}
  let scene = 0
  return steps.flatMap(({ say, board: own, move, marks, ms }) => {
    if (own && toFen(own) !== toFen(board)) scene++
    board = own ?? board
    if (!move) return [{ scene, say, board, marks, ms }]
    const [from, to] = move
    const before: Frame = { scene, say, board, from, ms: READ_MS }
    board = play(board, { from, to })
    return [before, { scene, say, board, to, marks, ms: Math.max(600, ms - READ_MS) }]
  })
}

/** "See it": the pieces move by themselves while the fox explains. */
export function WatchPhase({
  title,
  steps,
  values,
  canSkip,
  onDone,
}: {
  title: KidLine
  steps: readonly WatchStep[]
  /** The pieces show what they are worth. */
  values?: boolean
  /** The child has seen this before. */
  canSkip: boolean
  onDone: () => void
}) {
  const [frames] = useState(() => framesOf(steps))
  const [at, setAt] = useState(0)
  const [run, setRun] = useState(0)
  const frame = frames[at]!
  const over = at === frames.length - 1
  const next = frames[at + 1]?.say

  useEffect(() => {
    if (over) return
    let current = true
    const timer = window.setTimeout(() => {
      // The piece may move while the fox speaks, but the next sentence waits for this one.
      if (next === frame.say) setAt(at + 1)
      else void whenQuiet(LONGEST_MS).then(() => current && setAt(at + 1))
    }, frame.ms)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [at, over, frame.ms, frame.say, next])

  return (
    <PlayFrame
      title={title}
      turn={run}
      says={[frame.say]}
      pose="show"
      board={
        <KidBoard
          key={`${run}:${frame.scene}`}
          id="kid-watch"
          board={frame.board}
          selected={frame.from ?? frame.to}
          bad={frame.marks}
          threats={checkArrows(frame.board)}
          values={values}
        />
      }
      foot={
        <>
          {over && (
            <KidButton
              small
              onClick={() => {
                setAt(0)
                setRun(run + 1)
              }}
            >
              {t('kids.watchAgain')}
            </KidButton>
          )}
          {(over || canSkip) && (
            <KidButton main onClick={onDone}>
              {t('kids.continue')}
            </KidButton>
          )}
        </>
      }
    >
      <p>{t(frame.say)}</p>
    </PlayFrame>
  )
}
