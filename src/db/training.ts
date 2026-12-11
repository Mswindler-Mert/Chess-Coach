import {
  createTrainingResolver,
  type TrainingResolveMode,
  type TrainingResolverItem,
} from '../core/training/trainingPersistence'
import { derived } from './derived'
import { db } from './schema'

/** Persisted per-game motifs, puzzles and hanging drills (`trainingData` table). */
export const trainingResolver = createTrainingResolver({
  cache: derived,
  loadMany: (ids) => db.trainingData.bulkGet(ids),
  saveMany: async (records) => {
    await db.trainingData.bulkPut(records)
  },
})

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
