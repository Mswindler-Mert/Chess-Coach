import type { Square } from 'chess.js'
import { useState } from 'react'
import { colorAt, movesFrom, play, type KidMove } from '../../core/kids/board'
import { illegalLine } from '../../core/kids/question'
import type { KidLine, KidStop } from '../../core/kids/types'
import { t } from '../../i18n'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame } from './parts'
import { playAnswer } from './sounds'

/** "Try it out": move the pieces as you like and collect the lights. Nothing counts as wrong. */
export function ExplorePhase({
  title,
  explore,
  onDone,
}: {
  title: KidLine
  explore: NonNullable<KidStop['explore']>
  onDone: () => void
}) {
  const [board, setBoard] = useState(explore.board)
  const [lights, setLights] = useState(explore.lights)
  const [selected, setSelected] = useState<Square | null>(null)
  const [say, setSay] = useState<KidLine>('kids.explore.say')
  const [hop, setHop] = useState<Square | null>(null)
  const [run, setRun] = useState(0)
  const done = lights.length === 0
  // Once every light was collected the child may go on, also in the middle of another try.
  const [finished, setFinished] = useState(false)

  const move = ({ from, to }: KidMove): boolean => {
    if (!movesFrom(board, from).includes(to)) {
      if (colorAt(board, to) !== 'w') setSay(illegalLine(board, { from, to }))
      return false
    }
    const left = lights.filter((light) => light !== to)
    setBoard(play(board, { from, to }))
    setLights(left)
    if (left.length === 0) {
      playAnswer(true)
      setFinished(true)
    }
    setHop(left.length < lights.length ? to : null)
    setSay(left.length === 0 ? 'kids.explore.done' : 'kids.explore.say')
    setSelected(left.length === 0 ? null : to)
    return true
  }

  const tap = (square: Square) => {
    if (colorAt(board, square) === 'w') {
      setSelected(square === selected ? null : square)
      setHop(null)
    } else if (selected) move({ from: selected, to: square })
  }

  // A stuck piece keeps its collected lights; after the last one all lights come back.
  const restart = () => {
    setBoard(explore.board)
    if (done) setLights(explore.lights)
    setRun(run + 1)
    setSelected(null)
    setHop(null)
    setSay('kids.explore.say')
  }

  return (
    <PlayFrame
      title={title}
      says={[say]}
      pose={done ? 'jump' : 'stand'}
      board={
        <KidBoard
          key={run}
          id="kid-explore"
          board={board}
          active
          selected={selected}
          dots={selected ? movesFrom(board, selected) : []}
          lights={lights}
          hop={hop}
          onSquare={tap}
          onDrop={move}
          onLift={(square) => {
            setSelected(square)
            setHop(null)
          }}
        />
      }
      foot={
        <>
          <KidButton small={finished} onClick={restart}>
            {t('kids.restart')}
          </KidButton>
          {finished && (
            <KidButton main onClick={onDone}>
              {t('kids.continue')}
            </KidButton>
          )}
        </>
      }
    >
      <p className={done ? 'kid-good' : undefined}>{t(say)}</p>
    </PlayFrame>
  )
}
