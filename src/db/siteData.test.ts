import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFresh } from './siteData'

const ADDRESS = 'https://example.test/index.json'

const read = (json: unknown) => {
  const { version } = json as { version: number }
  if (version > 2) throw new Error('newer format')
  return version
}

const answer = (version: number, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ version }), { status }))

const offline = () => vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('offline')))

describe('readFresh', () => {
  const kept = new Map<string, Response>()

  beforeEach(() => {
    kept.clear()
    vi.stubGlobal('caches', {
      open: async () => ({
        put: async (url: string, response: Response) => void kept.set(url, response),
        match: async (url: string) => kept.get(url)?.clone(),
      }),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is null offline when nothing was ever read', async () => {
    vi.stubGlobal('fetch', offline())
    expect(await readFresh(ADDRESS, read)).toBeNull()
  })

  it('reads from the web and keeps that copy for offline starts', async () => {
    vi.stubGlobal('fetch', answer(2))
    expect(await readFresh(ADDRESS, read)).toBe(2)

    vi.stubGlobal('fetch', offline())
    expect(await readFresh(ADDRESS, read)).toBe(2)
  })

  it('keeps the old copy when the web answers with an error or something unreadable', async () => {
    vi.stubGlobal('fetch', answer(1))
    await readFresh(ADDRESS, read)

    vi.stubGlobal('fetch', answer(2, 500))
    expect(await readFresh(ADDRESS, read)).toBe(1)

    vi.stubGlobal('fetch', answer(3))
    expect(await readFresh(ADDRESS, read)).toBe(1)
  })
})
