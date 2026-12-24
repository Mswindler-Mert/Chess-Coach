import type { CurationEngine } from '../../src/core/lessons/curate'
import { ENGINE_DEPTH, ENGINE_NAME } from './engineInfo'
import { startNodeEngine } from './nodeEngine'

/** Moves compared when looking for other good answers. */
const CANDIDATES = 3

/** Stockfish as the curation steps want it. The caller must `terminate()` it. */
export async function startCurationEngine(
  depth = ENGINE_DEPTH,
): Promise<CurationEngine & { newGame: () => Promise<void>; terminate: () => void }> {
  const engine = await startNodeEngine()
  return {
    name: ENGINE_NAME,
    depth,
    evaluate: (request) => engine.evaluate(request, { depth }),
    candidates: async (request) =>
      (await engine.evaluateMultiPv(request, { depth, multiPv: CANDIDATES })).flatMap((line) =>
        line.bestMove ? [line.bestMove] : [],
      ),
    newGame: () => engine.newGame(),
    terminate: () => engine.terminate(),
  }
}
