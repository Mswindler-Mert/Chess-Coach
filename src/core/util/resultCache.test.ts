import { describe, expect, it } from 'vitest'
import { createResultCache } from './resultCache'

describe('createResultCache', () => {
  it('stores and retrieves values by key', () => {
    const cache = createResultCache<number>(4)
    expect(cache.get('a')).toBeUndefined()
    cache.set('a', 1)
    cache.set('b', 2)
    expect(cache.get('a')).toBe(1)
    expect(cache.get('b')).toBe(2)
  })

  it('evicts the least recently used entry when exceeding max', () => {
    const cache = createResultCache<string>(2)
    cache.set('a', 'first')
    cache.set('b', 'second')
    // Touch 'a' so 'b' becomes least recently used.
    expect(cache.get('a')).toBe('first')
    cache.set('c', 'third')

    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('a')).toBe('first')
    expect(cache.get('c')).toBe('third')
  })

  it('overwrites existing keys without growing past max', () => {
    const cache = createResultCache<number>(2)
    cache.set('a', 1)
    cache.set('b', 2)
    cache.set('a', 10)
    cache.set('c', 3)

    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('a')).toBe(10)
    expect(cache.get('c')).toBe(3)
  })

  it('clears all entries on clear()', () => {
    const cache = createResultCache<number>(4)
    cache.set('a', 1)
    cache.set('b', 2)
    cache.clear()
    expect(cache.get('a')).toBeUndefined()
    expect(cache.get('b')).toBeUndefined()
  })
})
