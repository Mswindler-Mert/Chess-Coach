import { describe, expect, it, vi } from 'vitest'
import { createAnalysisStore, type AnalysisEntry } from './analysisStore'

interface FakeRecord extends AnalysisEntry {
  score: number
}

function rec(gameId: string, username: string, score = 1): FakeRecord {
  return { gameId, username, score }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('createAnalysisStore', () => {
  it('loads once per user and shares in-flight loads', async () => {
    const d = deferred<FakeRecord[]>()
    const loadAll = vi.fn<() => Promise<FakeRecord[]>>(() => d.promise)
    const store = createAnalysisStore({ loadAll })

    const p1 = store.getMany('alice', ['g1', 'g2'])
    const p2 = store.all('alice')
    expect(loadAll).toHaveBeenCalledTimes(1)

    const r1 = rec('g1', 'alice', 10)
    const r2 = rec('g2', 'alice', 20)
    d.resolve([r1, r2])

    expect(await p1).toEqual([r1, r2])
    expect(await p2).toEqual([r1, r2])

    // Subsequent reads reuse the cached map without calling loadAll again.
    expect(await store.getMany('alice', ['g2'])).toEqual([r2])
    expect(loadAll).toHaveBeenCalledTimes(1)
  })

  it('returns undefined for missing game ids', async () => {
    const loadAll = vi.fn<() => Promise<FakeRecord[]>>(async () => [rec('g1', 'alice')])
    const store = createAnalysisStore({ loadAll })

    expect(await store.getMany('alice', ['g1', 'missing'])).toEqual([rec('g1', 'alice'), undefined])
    expect(await store.getMany('alice', [])).toEqual([])
  })

  it('writes through on put and remove and bumps version', async () => {
    const loadAll = vi.fn<() => Promise<FakeRecord[]>>(async () => [rec('g1', 'alice', 1)])
    const store = createAnalysisStore({ loadAll })

    expect(store.version()).toBe(0)
    await store.getMany('alice', ['g1'])

    const updated = rec('g1', 'alice', 99)
    const added = rec('g2', 'alice', 42)
    store.put(updated)
    expect(store.version()).toBe(1)
    store.put(added)
    expect(store.version()).toBe(2)

    expect(await store.getMany('alice', ['g1', 'g2'])).toEqual([updated, added])
    expect(loadAll).toHaveBeenCalledTimes(1)

    store.remove('g1')
    expect(store.version()).toBe(3)
    expect(await store.getMany('alice', ['g1', 'g2'])).toEqual([undefined, added])
  })

  it('applies puts that arrive while loadAll is in flight', async () => {
    const d = deferred<FakeRecord[]>()
    const loadAll = vi.fn<() => Promise<FakeRecord[]>>(() => d.promise)
    const store = createAnalysisStore({ loadAll })

    const loading = store.getMany('alice', ['g1', 'g2'])
    const live = rec('g2', 'alice', 77)
    store.put(live)
    d.resolve([rec('g1', 'alice', 10)])

    expect(await loading).toEqual([rec('g1', 'alice', 10), live])
  })

  it('reloads after invalidate and bumps version', async () => {
    let calls = 0
    const loadAll = vi.fn<() => Promise<FakeRecord[]>>(async () => {
      calls++
      return [rec('g1', 'alice', calls)]
    })
    const store = createAnalysisStore({ loadAll })

    expect(await store.getMany('alice', ['g1'])).toEqual([rec('g1', 'alice', 1)])
    const vBefore = store.version()
    store.invalidate('alice')
    expect(store.version()).toBe(vBefore + 1)

    expect(await store.getMany('alice', ['g1'])).toEqual([rec('g1', 'alice', 2)])
    expect(loadAll).toHaveBeenCalledTimes(2)
  })

  it('drops the previous user data when switching users', async () => {
    const loadAll = vi.fn<(u: string) => Promise<FakeRecord[]>>(async (u) => [rec(`${u}-1`, u)])
    const store = createAnalysisStore({ loadAll })

    await store.all('alice')
    await store.all('bob')
    await store.all('alice')

    expect(loadAll).toHaveBeenCalledTimes(3)
    expect(loadAll).toHaveBeenNthCalledWith(1, 'alice')
    expect(loadAll).toHaveBeenNthCalledWith(2, 'bob')
    expect(loadAll).toHaveBeenNthCalledWith(3, 'alice')
  })

  it('does not cache rejected loads', async () => {
    let fail = true
    const loadAll = vi.fn<() => Promise<FakeRecord[]>>(async () => {
      if (fail) throw new Error('db down')
      return [rec('g1', 'alice')]
    })
    const store = createAnalysisStore({ loadAll })

    await expect(store.all('alice')).rejects.toThrow('db down')
    fail = false
    expect(await store.all('alice')).toEqual([rec('g1', 'alice')])
    expect(loadAll).toHaveBeenCalledTimes(2)
  })

  it('ids() reads keys only until the full store is loaded, then serves from memory', async () => {
    const loadAll = vi.fn<() => Promise<FakeRecord[]>>(async () => [
      rec('g1', 'alice'),
      rec('g2', 'alice'),
    ])
    const loadIds = vi.fn<() => Promise<string[]>>(async () => ['g1', 'g2'])
    const store = createAnalysisStore({ loadAll, loadIds })

    expect(await store.ids('alice')).toEqual(['g1', 'g2'])
    expect(loadIds).toHaveBeenCalledTimes(1)
    expect(loadAll).not.toHaveBeenCalled()

    await store.all('alice')
    store.put(rec('g3', 'alice'))
    expect(await store.ids('alice')).toEqual(['g1', 'g2', 'g3'])
    expect(loadIds).toHaveBeenCalledTimes(1)
    expect(loadAll).toHaveBeenCalledTimes(1)
  })

  it('ids() falls back to loadAll when no key reader is given', async () => {
    const loadAll = vi.fn<() => Promise<FakeRecord[]>>(async () => [rec('g1', 'alice')])
    const store = createAnalysisStore({ loadAll })
    expect(await store.ids('alice')).toEqual(['g1'])
    expect(loadAll).toHaveBeenCalledTimes(1)
  })
})
