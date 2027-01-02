import type { ShelfPiece } from '../../core/kids/army'
import { cardOf } from '../../core/kids/cards'
import { nodeOf } from '../../core/kids/path'
import { navigate } from '../router'
import { PlaySceneContext } from './art'
import { WatchPhase } from './WatchPhase'

/** A piece was tapped on the table: the fox shows once more how it moves. Nothing is recorded. */
export function PieceCard({ piece }: { piece: ShelfPiece }) {
  const { stopId, steps } = cardOf(piece)
  return (
    <PlaySceneContext value="task">
      <WatchPhase
        title={nodeOf(stopId)!.name}
        steps={steps}
        canSkip
        onDone={() => navigate({ name: 'kids', view: 'map' })}
      />
    </PlaySceneContext>
  )
}
