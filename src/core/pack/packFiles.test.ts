import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readBand, readIndex, toPuzzle, verifyPackRow } from './pack'
import { PACK_LICENSE, PACK_SOURCE } from './types'

const PUZZLES_DIR = fileURLToPath(new URL('../../../public/puzzles', import.meta.url))
const SAMPLE_PER_BAND = 20

describe.skipIf(!existsSync(PUZZLES_DIR))('published puzzle pack (public/puzzles)', () => {
  it('has a valid index, matching band files, unique ids, and legal sampled puzzles', async () => {
    const indexRaw: unknown = JSON.parse(await readFile(join(PUZZLES_DIR, 'index.json'), 'utf8'))
    const index = readIndex(indexRaw)
    expect(index.source).toBe(PACK_SOURCE)
    expect(index.license).toBe(PACK_LICENSE)

    const jsonFiles = (await readdir(PUZZLES_DIR))
      .filter((name) => name.endsWith('.json') && name !== 'index.json')
      .sort()
    const expectedFiles = index.bands.map((entry) => `${entry.band}.json`).sort()
    expect(jsonFiles).toEqual(expectedFiles)

    const seenIds = new Set<string>()

    for (const entry of index.bands) {
      const raw: unknown = JSON.parse(
        await readFile(join(PUZZLES_DIR, `${entry.band}.json`), 'utf8'),
      )
      const rows = readBand(raw, entry.band)
      expect(rows).toHaveLength(entry.count)

      for (const row of rows) {
        expect(seenIds.has(row[0])).toBe(false)
        seenIds.add(row[0])
      }
      for (let i = 1; i < rows.length; i++) {
        const prev = rows[i - 1]!
        const row = rows[i]!
        expect(prev[3] < row[3] || (prev[3] === row[3] && prev[0] < row[0])).toBe(true)
      }

      // Deterministic chess.js verification sample so the suite stays fast.
      const sampleCount = Math.min(rows.length, SAMPLE_PER_BAND)
      for (let k = 0; k < sampleCount; k++) {
        const row = rows[Math.floor((k * rows.length) / sampleCount)]!
        expect(verifyPackRow(row)).toBe(true)
        expect(toPuzzle(row).id).toBe(`pack:${row[0]}`)
      }
    }
  })
})
