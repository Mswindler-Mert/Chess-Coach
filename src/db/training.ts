import {
  createTrainingResolver,
  type TrainingResolveMode,
  type TrainingResolver,
  type TrainingResolverItem,
} from '../core/training/trainingPersistence'
import { derived } from './derived'
import { db } from './schema'

const baseResolver = createTrainingResolver({
  cache: derived,
  loadMany: (ids) => db.trainingData.bulkGet(ids),
  saveMany: async (records) => {
    await db.trainingData.bulkPut(records)
  },
})

const externalListeners = new Set<() => void>()

export interface SharedTrainingResolver extends TrainingResolver {
  /** Triggers `subscribe` listeners after an external (cross-tab) change. */
  notifyExternalChange: () => void
}

/** Persisted per-game motifs, puzzles and hanging drills (`trainingData` table). */
export const trainingResolver: SharedTrainingResolver = {
  resolve: (items, options) => baseResolver.resolve(items, options),
  store: (game, analysis) => baseResolver.store(game, analysis),
  flush: () => baseResolver.flush(),
  subscribe(listener) {
    const unsubscribeBase = baseResolver.subscribe(listener)
    externalListeners.add(listener)
    return () => {
      unsubscribeBase()
      externalListeners.delete(listener)
    }
  },
  notifyExternalChange() {
    for (const listener of [...externalListeners]) {
      try {
        listener()
      } catch (error) {
        console.warn('Training data listener failed:', error)
      }
    }
  },
}

export function resolveTraining(
  items: readonly TrainingResolverItem[],
  options?: { signal?: AbortSignal; mode?: TrainingResolveMode },
): Promise<void> {
  return trainingResolver.resolve(items, options)
}

/** Pairs each game with its analysis, dropping games that are not analysed. */
export function analysedItems<A extends TrainingResolverItem['analysis']>(
  games: readonly TrainingResolverItem['game'][],
  analyses: readonly (A | undefined)[],
): TrainingResolverItem[] {
  const items: TrainingResolverItem[] = []
  games.forEach((game, i) => {
    const analysis = analyses[i]
    if (analysis) items.push({ game, analysis })
  })
  return items
}
