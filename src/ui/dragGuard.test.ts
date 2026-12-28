import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDragGuard, DRAG_SETTLE_MS } from './dragGuard'

describe('createDragGuard', () => {
  const onStuck = vi.fn<() => void>()

  beforeEach(() => {
    vi.useFakeTimers()
    onStuck.mockClear()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports a drag that never ended after the finger was lifted', () => {
    const guard = createDragGuard(onStuck)
    guard.press()
    guard.start()
    guard.release()
    expect(onStuck).not.toHaveBeenCalled()
    vi.advanceTimersByTime(DRAG_SETTLE_MS)
    expect(onStuck).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when the drop is reported before or just after the release', () => {
    const guard = createDragGuard(onStuck)
    guard.press()
    guard.start()
    guard.finish()
    guard.release()
    guard.press()
    guard.start()
    guard.release()
    guard.finish()
    vi.runAllTimers()
    expect(onStuck).not.toHaveBeenCalled()
  })

  it('stays quiet for plain taps and keyboard drags', () => {
    const guard = createDragGuard(onStuck)
    guard.press()
    guard.release()
    guard.start()
    guard.release()
    vi.runAllTimers()
    expect(onStuck).not.toHaveBeenCalled()
  })

  it('waits for the next release when the board is touched again', () => {
    const guard = createDragGuard(onStuck)
    guard.press()
    guard.start()
    guard.release()
    guard.press()
    vi.runAllTimers()
    expect(onStuck).not.toHaveBeenCalled()
    guard.release()
    vi.runAllTimers()
    expect(onStuck).toHaveBeenCalledTimes(1)
  })

  it('does nothing after it is disposed', () => {
    const guard = createDragGuard(onStuck)
    guard.press()
    guard.start()
    guard.release()
    guard.dispose()
    vi.runAllTimers()
    expect(onStuck).not.toHaveBeenCalled()
  })
})
