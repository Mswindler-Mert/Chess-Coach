import { gameAccuracy } from '../core/analysis/accuracy'
import { tagGame } from '../core/analysis/motifs'
import { blownEndgames } from '../core/endgames/fromGames'
import { buildReplay } from '../core/games/replay'
import { checkPrinciples } from '../core/openings/principles'
import { diagnoseGame } from '../core/stats/diagnosis'
import { generateHangingDrills } from '../core/training/hangingDrills'
import { generatePuzzles } from '../core/training/puzzles'
import { createDerivedCache, MAX_ENTRIES, MAX_REPLAYS } from '../core/util/derivedCache'

/** Shared in-memory cache of expensive per-game derivations across all pages. */
export const derived = createDerivedCache(
  {
    buildReplay,
    tagGame,
    generatePuzzles,
    generateHangingDrills,
    blownEndgames,
    checkPrinciples,
    gameAccuracy,
    diagnoseGame,
  },
  { maxReplays: MAX_REPLAYS, maxEntries: MAX_ENTRIES },
)
