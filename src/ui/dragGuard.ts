/**
 * Notices a drag that the board library never finished.
 *
 * react-chessboard ignores the end of a drag that starts and ends before React renders in between
 * (a finger that slides a few pixels while tapping). The piece then stays half transparent and
 * every later tap is swallowed. The guard compares what the board reported with the real pointer.
 */

/** Long enough for the board to report a drop that did finish, too short to be noticed. */
export const DRAG_SETTLE_MS = 60

export interface DragGuard {
  /** A finger or mouse button went down anywhere on the page. */
  press(): void
  /** The board reported that a piece is being dragged. */
  start(): void
  /** The board reported a drop or a cancelled drag. */
  finish(): void
  /** The finger or mouse button was lifted, or the browser took the touch away. */
  release(): void
  /** Forget everything; a pending check no longer fires. */
  dispose(): void
}

export function createDragGuard(onStuck: () => void): DragGuard {
  let pressed = false
  let dragging = false
  let timer: ReturnType<typeof setTimeout> | undefined

  return {
    press() {
      pressed = true
      // Never reset the board under a finger; the next release checks again.
      clearTimeout(timer)
    },
    start() {
      // A drag started from the keyboard has no release to wait for.
      if (pressed) dragging = true
    },
    finish() {
      dragging = false
    },
    release() {
      pressed = false
      clearTimeout(timer)
      if (!dragging) return
      timer = setTimeout(() => {
        if (!dragging) return
        dragging = false
        onStuck()
      }, DRAG_SETTLE_MS)
    },
    dispose() {
      clearTimeout(timer)
      pressed = false
      dragging = false
    },
  }
}
