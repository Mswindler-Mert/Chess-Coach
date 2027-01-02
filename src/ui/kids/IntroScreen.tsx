import type { Square } from 'chess.js'
import { useState } from 'react'
import { colorAt, place, play, type KidMove } from '../../core/kids/board'
import type { KidLine } from '../../core/kids/types'
import { t } from '../../i18n'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame } from './parts'
import { playKid } from './sounds'

const START = place('Kg1 Re1', 'Kg8 Pf7 Pg7 Ph7')
const WIN: KidMove = { from: 'e1', to: 'e8' }

/** The very first move: one rook, one arrow, one win. Shows what the game is about. */
export function IntroScreen({ onDone }: { onDone: () => void }) {
  const [board, setBoard] = useState(START)
  const [selected, setSelected] = useState<Square | null>(null)
  const [say, setSay] = useState<KidLine>('kids.intro.say')
  const won = say === 'kids.intro.win'

  const move = ({ from, to }: KidMove): boolean => {
    setSelected(null)
    if (from !== WIN.from || to !== WIN.to) {
      setSay('kids.intro.off')
      return false
    }
    setBoard(play(board, WIN))
    setSay('kids.intro.win')
    playKid('finish', 0.15)
    return true
  }

  return (
    <PlayFrame
      title="kids.intro.title"
      says={[say]}
      pose={won ? 'jump' : 'show'}
      board={
        <KidBoard
          id="kid-intro"
          board={board}
          active={!won}
          selected={selected}
          arrow={won ? null : WIN}
          threats={won ? [{ from: 'e8', to: 'g8' }] : []}
          good={won ? ['e8'] : []}
          hop={won ? 'e8' : null}
          onSquare={(square) => {
            if (colorAt(board, square) === 'w') setSelected(square === selected ? null : square)
            else if (selected) move({ from: selected, to: square })
          }}
          onDrop={move}
          onLift={setSelected}
        />
      }
      foot={
        won && (
          <KidButton main onClick={onDone}>
            {t('kids.continue')}
          </KidButton>
        )
      }
    >
      <p className={won ? 'kid-good' : undefined}>{t(say)}</p>
    </PlayFrame>
  )
}
