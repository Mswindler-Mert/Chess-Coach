import {
  errorSignature,
  findErrorPatterns,
  type ErrorPattern,
  type ErrorSignature,
} from '../core/training/errorPatterns'
import type { Puzzle } from '../core/training/puzzles'
import { forEachChunked } from '../core/util/chunked'

/** Signatures by puzzle content: a puzzle keeps its signature until its analysis changes. */
const cache = new Map<string, ErrorSignature>()
const MAX_CACHED = 5000

function cacheKey(p: Puzzle): string {
  return `${p.id}|${p.played.uci}|${p.solution.uci}|${p.refutationUci.slice(0, 4).join(',')}|${p.motifs.join(',')}`
}

/**
 * Repeating mistakes among the given puzzles. Signatures cost a few chess.js calls each, so they
 * are computed in chunks (the page stays responsive) and kept in memory for the next load.
 */
export async function loadErrorPatterns(
  puzzles: readonly Puzzle[],
  now: number,
  options?: { signal?: AbortSignal },
): Promise<ErrorPattern[]> {
  const signatures = new Map<string, ErrorSignature>()
  await forEachChunked(
    puzzles,
    (puzzle) => {
      const key = cacheKey(puzzle)
      let sig = cache.get(key)
      if (!sig) {
        sig = errorSignature(puzzle)
        if (cache.size >= MAX_CACHED) cache.clear()
        cache.set(key, sig)
      }
      signatures.set(puzzle.id, sig)
    },
    { signal: options?.signal },
  )
  return findErrorPatterns(puzzles, now, signatures)
}
