import { describe, expect, it, vi } from 'vitest'
import { forEachChunked, isAbortError, yieldToMain } from './chunked'

describe('forEachChunked', () => {
  it('processes items in order and passes item + index', async () => {
    const visited: Array<[string, number]> = []
    await forEachChunked(['a', 'b', 'c'], (item, index) => {
      visited.push([item, index])
    })
    expect(visited).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 2],
    ])
  })

  it('handles an empty array without yielding', async () => {
    const yieldFn = vi.fn<() => Promise<void>>(async () => {})
    const fn = vi.fn<(item: never, index: number) => void>()
    await forEachChunked([], fn, { yieldFn })
    expect(fn).not.toHaveBeenCalled()
    expect(yieldFn).not.toHaveBeenCalled()
  })

  it('yields only when the time budget is exceeded', async () => {
    let time = 0
    const yieldFn = vi.fn<() => Promise<void>>(async () => {})
    await forEachChunked(
      [1, 2, 3, 4],
      () => {
        time += 5
      },
      { budgetMs: 8, now: () => time, yieldFn },
    )
    // Item 0: t=0->5; before item 1: 5<8 (no yield), t=5->10; before item 2: 10>=8 (yield, reset to 10), t=10->15;
    // before item 3: 5<8 (no yield), t=15->20. Total: 1 yield.
    expect(yieldFn).toHaveBeenCalledTimes(1)
  })

  it('does not yield when total work stays under budget', async () => {
    let time = 0
    const yieldFn = vi.fn<() => Promise<void>>(async () => {})
    await forEachChunked(
      [1, 2, 3],
      () => {
        time += 2
      },
      { budgetMs: 8, now: () => time, yieldFn },
    )
    expect(yieldFn).not.toHaveBeenCalled()
  })

  it('stops processing and throws AbortError when aborted mid-loop', async () => {
    const controller = new AbortController()
    const seen: number[] = []
    let caught: unknown
    try {
      await forEachChunked(
        [1, 2, 3, 4],
        (n) => {
          seen.push(n)
          if (n === 2) controller.abort()
        },
        { signal: controller.signal },
      )
    } catch (error) {
      caught = error
    }
    expect(seen).toEqual([1, 2])
    expect(caught).toBeInstanceOf(Error)
    expect((caught as Error).name).toBe('AbortError')
    expect(isAbortError(caught)).toBe(true)
  })

  it('throws AbortError immediately if signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const fn = vi.fn<(item: number, index: number) => void>()
    await expect(forEachChunked([1, 2], fn, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(fn).not.toHaveBeenCalled()
  })

  it('throws AbortError if aborted while yielded', async () => {
    const controller = new AbortController()
    let time = 0
    const seen: number[] = []
    await expect(
      forEachChunked(
        [1, 2, 3],
        (n) => {
          seen.push(n)
          time += 10
        },
        {
          signal: controller.signal,
          budgetMs: 8,
          now: () => time,
          yieldFn: async () => {
            controller.abort()
          },
        },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(seen).toEqual([1])
  })
})

describe('isAbortError & yieldToMain', () => {
  it('distinguishes AbortError from regular errors', () => {
    const abortErr = new Error('cancelled')
    abortErr.name = 'AbortError'
    expect(isAbortError(abortErr)).toBe(true)
    expect(isAbortError(new Error('other'))).toBe(false)
    expect(isAbortError(null)).toBe(false)
    expect(isAbortError('AbortError')).toBe(false)
  })

  it('yieldToMain resolves cleanly', async () => {
    await expect(yieldToMain()).resolves.toBeUndefined()
  })
})
