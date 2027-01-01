import type { Square } from 'chess.js'
import { useEffect, useState } from 'react'
import { checkArrows } from '../../core/kids/attack'
import { play, type Placement } from '../../core/kids/board'
import type { KidLine, WatchStep } from '../../core/kids/types'
import { t } from '../../i18n'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame } from './parts'

/** Time to read the sentence before the piece moves. */
const READ_MS = 900

interface Frame {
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
  return steps.flatMap(({ say, board: own, move, marks, ms }) => {
    board = own ?? board
    if (!move) return [{ say, board, marks, ms }]
    const [from, to] = move
    const before: Frame = { say, board, from, ms: READ_MS }
    board = play(board, { from, to })
    return [before, { say, board, to, marks, ms: Math.max(600, ms - READ_MS) }]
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
  const frame = frames[at]!
  const over = at === frames.length - 1

  useEffect(() => {
    if (over) return
    const timer = window.setTimeout(() => setAt(at + 1), frame.ms)
    return () => window.clearTimeout(timer)
  }, [at, over, frame.ms])

  return (
    <PlayFrame
      title={title}
      pose="show"
      board={
        <KidBoard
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
            <KidButton small onClick={() => setAt(0)}>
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
