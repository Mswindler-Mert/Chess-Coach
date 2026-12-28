import { isValidUci, verifyPackRow } from './pack'
import {
  bandOf,
  PACK_BAND_STEP,
  PACK_LICENSE,
  PACK_MAX_BAND,
  PACK_MAX_RATING,
  PACK_MIN_BAND,
  PACK_SOURCE,
  PACK_THEMES,
  THEME_INDEX,
  type PackIndex,
  type PackRow,
} from './types'

export const BAND_TARGET = 600
export const THEME_MIN = 25

export const MAX_RATING_DEVIATION = 85
export const MIN_POPULARITY = 90
export const MIN_PLAYS = 1000
export const MAX_MOVES = 10

const ID_PATTERN = /^[A-Za-z0-9_-]{1,20}$/

const REQUIRED_COLUMNS = [
  'PuzzleId',
  'FEN',
  'Moves',
  'Rating',
  'RatingDeviation',
  'Popularity',
  'NbPlays',
  'Themes',
] as const

export type CsvColumns = Record<(typeof REQUIRED_COLUMNS)[number], number>

/** Deterministic 32-bit FNV-1a hash of a puzzle id for reproducible selection. */
export function hashId(id: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193) >>> 0
  }
  return hash
}

function compareByHash(a: PackRow, b: PackRow): number {
  const diff = hashId(a[0]) - hashId(b[0])
  if (diff !== 0) return diff
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
}

function compareByRatingThenId(a: PackRow, b: PackRow): number {
  const diff = a[3] - b[3]
  if (diff !== 0) return diff
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
}

/** Parses one CSV line (fast path when unquoted, RFC 4180 quotes otherwise). */
export function parseCsvLine(line: string): string[] {
  if (!line.includes('"')) return line.split(',')
  const fields: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"'
          i++
        } else {
          quoted = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      fields.push(field)
      field = ''
    } else {
      field += ch
    }
  }
  fields.push(field)
  return fields
}

/** Resolves column indices from the CSV header line. Throws if any required column is missing. */
export function parseHeader(headerLine: string): CsvColumns {
  const clean = headerLine.replace(/^\uFEFF/, '')
  const names = parseCsvLine(clean).map((name) => name.trim())
  const columns = {} as CsvColumns
  for (const name of REQUIRED_COLUMNS) {
    const idx = names.indexOf(name)
    if (idx === -1) throw new Error(`CSV header is missing required column "${name}"`)
    columns[name] = idx
  }
  return columns
}

function parseIntStrict(value: string | undefined): number | null {
  if (!value || !/^-?\d+$/.test(value)) return null
  const n = Number(value)
  return Number.isSafeInteger(n) ? n : null
}

/** Parses and filters one Lichess CSV row; returns `null` if it does not pass the pack filters. */
export function parseCandidateRow(fields: readonly string[], cols: CsvColumns): PackRow | null {
  const id = fields[cols.PuzzleId]?.trim()
  if (!id || !ID_PATTERN.test(id)) return null

  const rating = parseIntStrict(fields[cols.Rating]?.trim())
  if (rating === null || rating < PACK_MIN_BAND || rating > PACK_MAX_RATING) return null

  const rd = parseIntStrict(fields[cols.RatingDeviation]?.trim())
  if (rd === null || rd > MAX_RATING_DEVIATION) return null

  const popularity = parseIntStrict(fields[cols.Popularity]?.trim())
  if (popularity === null || popularity < MIN_POPULARITY) return null

  const plays = parseIntStrict(fields[cols.NbPlays]?.trim())
  if (plays === null || plays < MIN_PLAYS) return null

  const fen = fields[cols.FEN]?.trim()
  if (!fen || fen.length > 120 || fen.split(' ').length !== 6) return null

  const movesStr = fields[cols.Moves]?.trim()
  if (!movesStr) return null
  const moves = movesStr.split(' ')
  if (
    moves.length < 2 ||
    moves.length > MAX_MOVES ||
    moves.length % 2 !== 0 ||
    !moves.every(isValidUci)
  ) {
    return null
  }

  const rawThemes = fields[cols.Themes]?.trim()
  if (!rawThemes) return null
  const themeSet = new Set<number>()
  for (const name of rawThemes.split(' ')) {
    const idx = THEME_INDEX.get(name)
    if (idx !== undefined) themeSet.add(idx)
  }
  if (themeSet.size === 0) return null
  const themes = [...themeSet].sort((a, b) => a - b)

  return [id, fen, movesStr, rating, themes]
}

export interface SelectOptions {
  targetPerBand?: number
  minPerTheme?: number
  verify?: (row: PackRow) => boolean
}

export interface BandSelection {
  rows: PackRow[]
  rejected: number
}

/**
 * Deterministically picks up to `targetPerBand` verified puzzles for one band:
 * first at least `minPerTheme` for every theme present in hash order, then fills the rest in
 * hash order. Invalid puzzles are skipped and replaced by the next candidate.
 * Output is sorted by rating ascending, then puzzle id ascending.
 */
export function selectBandRows(
  candidates: readonly PackRow[],
  options: SelectOptions = {},
): BandSelection {
  const targetPerBand = options.targetPerBand ?? BAND_TARGET
  const minPerTheme = options.minPerTheme ?? THEME_MIN
  const verify = options.verify ?? verifyPackRow

  const unique = new Map<string, PackRow>()
  for (const row of candidates) {
    if (!unique.has(row[0])) unique.set(row[0], row)
  }
  const ordered = [...unique.values()].sort(compareByHash)

  const selected: PackRow[] = []
  const selectedIds = new Set<string>()
  const themeCounts = new Array<number>(PACK_THEMES.length).fill(0)
  const verifiedCache = new Map<string, boolean>()
  let rejected = 0

  const trySelect = (row: PackRow): boolean => {
    if (selectedIds.has(row[0])) return false
    let valid = verifiedCache.get(row[0])
    if (valid === undefined) {
      valid = verify(row)
      verifiedCache.set(row[0], valid)
      if (!valid) rejected++
    }
    if (!valid) return false
    selected.push(row)
    selectedIds.add(row[0])
    for (const themeIdx of row[4]) {
      themeCounts[themeIdx] = (themeCounts[themeIdx] ?? 0) + 1
    }
    return true
  }

  for (let themeIdx = 0; themeIdx < PACK_THEMES.length; themeIdx++) {
    if (selected.length >= targetPerBand) break
    for (const row of ordered) {
      if ((themeCounts[themeIdx] ?? 0) >= minPerTheme || selected.length >= targetPerBand) break
      if (!row[4].includes(themeIdx)) continue
      trySelect(row)
    }
  }

  for (const row of ordered) {
    if (selected.length >= targetPerBand) break
    trySelect(row)
  }

  selected.sort(compareByRatingThenId)
  return { rows: selected, rejected }
}

function pruneLowest(list: PackRow[], cap: number): PackRow[] {
  list.sort(compareByHash)
  const kept: PackRow[] = []
  let lastId = ''
  for (const row of list) {
    if (row[0] === lastId) continue
    lastId = row[0]
    kept.push(row)
    if (kept.length >= cap) break
  }
  return kept
}

export interface CollectorResult {
  bands: Map<number, PackRow[]>
  themeCounts: Record<string, number>
  rejected: number
  passedFilter: number
}

/**
 * Streams candidate rows into bounded per-band/per-theme pools (keeping memory small even on the
 * ~1 GB Lichess CSV) and finalizes deterministic, verified bands.
 */
export function createBandCollector(options: SelectOptions = {}) {
  const targetPerBand = options.targetPerBand ?? BAND_TARGET
  const minPerTheme = options.minPerTheme ?? THEME_MIN
  const overallCap = Math.max(targetPerBand * 4, targetPerBand + 200)
  const themeCap = Math.max(minPerTheme * 6, minPerTheme + 50)

  interface Bucket {
    overall: PackRow[]
    byTheme: PackRow[][]
  }

  const buckets = new Map<number, Bucket>()
  for (let band = PACK_MIN_BAND; band <= PACK_MAX_BAND; band += PACK_BAND_STEP) {
    buckets.set(band, {
      overall: [],
      byTheme: Array.from({ length: PACK_THEMES.length }, () => []),
    })
  }

  let passedFilter = 0

  return {
    add(row: PackRow): void {
      const bucket = buckets.get(bandOf(row[3]))
      if (!bucket) return
      passedFilter++
      bucket.overall.push(row)
      if (bucket.overall.length >= overallCap * 2) {
        bucket.overall = pruneLowest(bucket.overall, overallCap)
      }
      for (const themeIdx of row[4]) {
        const list = bucket.byTheme[themeIdx]
        if (!list) continue
        list.push(row)
        if (list.length >= themeCap * 2) {
          bucket.byTheme[themeIdx] = pruneLowest(list, themeCap)
        }
      }
    },

    finalize(): CollectorResult {
      const bands = new Map<number, PackRow[]>()
      const themeCounts: Record<string, number> = Object.fromEntries(
        PACK_THEMES.map((theme) => [theme, 0]),
      )
      let rejected = 0

      for (let band = PACK_MIN_BAND; band <= PACK_MAX_BAND; band += PACK_BAND_STEP) {
        const bucket = buckets.get(band)!
        const combined: PackRow[] = [...bucket.overall]
        for (const list of bucket.byTheme) combined.push(...list)
        const result = selectBandRows(combined, options)
        rejected += result.rejected
        if (result.rows.length > 0) {
          bands.set(band, result.rows)
          for (const row of result.rows) {
            for (const themeIdx of row[4]) {
              const name = PACK_THEMES[themeIdx]
              if (name) themeCounts[name] = (themeCounts[name] ?? 0) + 1
            }
          }
        }
      }

      return { bands, themeCounts, rejected, passedFilter }
    },
  }
}

/** Compact JSON array with one puzzle row per line. */
export function formatBandJson(rows: readonly PackRow[]): string {
  if (rows.length === 0) return '[]\n'
  return `[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]\n`
}

/** Builds `index.json` metadata from the generated band map. */
export function buildPackIndex(
  bands: ReadonlyMap<number, readonly PackRow[]>,
  generatedAt: string,
): PackIndex {
  const entries = [...bands.entries()]
    .filter(([, rows]) => rows.length > 0)
    .sort(([a], [b]) => a - b)
    .map(([band, rows]) => ({ band, count: rows.length }))
  return {
    source: PACK_SOURCE,
    license: PACK_LICENSE,
    generatedAt,
    bands: entries,
  }
}
