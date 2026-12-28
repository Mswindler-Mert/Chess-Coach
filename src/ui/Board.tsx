import { useEffect, useState } from 'react'
import { Chessboard, type ChessboardOptions } from 'react-chessboard'
import { createDragGuard } from './dragGuard'

/** A finger moves a few pixels during a tap; Android also treats less than 8 as a tap. */
const DRAG_DISTANCE_PX = 8

/**
 * The board every page uses instead of `Chessboard`. It frees a piece that got stuck in a drag
 * (see `dragGuard.ts`) by mounting the board again; the position and selection live in the page.
 */
export function Board({ options }: { options: ChessboardOptions }) {
  const [boardKey, setBoardKey] = useState(0)
  const [guard] = useState(() => createDragGuard(() => setBoardKey((key) => key + 1)))

  useEffect(() => {
    // Capture phase: these run even if something on the page stops the event.
    const listeners = [
      ['pointerdown', guard.press],
      ['pointerup', guard.release],
      ['pointercancel', guard.release],
    ] as const
    for (const [type, listener] of listeners) window.addEventListener(type, listener, true)
    return () => {
      for (const [type, listener] of listeners) window.removeEventListener(type, listener, true)
      guard.dispose()
    }
  }, [guard])

  return (
    <Chessboard
      key={boardKey}
      options={{
        dragActivationDistance: DRAG_DISTANCE_PX,
        ...options,
        onPieceDrag: (args) => {
          guard.start()
          options.onPieceDrag?.(args)
        },
        onPieceDragCancel: () => {
          guard.finish()
          options.onPieceDragCancel?.()
        },
        onPieceDrop: (args) => {
          guard.finish()
          return options.onPieceDrop?.(args) ?? false
        },
      }}
    />
  )
}
