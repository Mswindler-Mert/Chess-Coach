import { createAnalysisStore } from '../core/util/analysisStore'
import { db, type AnalysisRecord } from './schema'

/** Shared in-memory store of `AnalysisRecord`s for the active user. */
export const analysisStore = createAnalysisStore<AnalysisRecord>({
  loadAll: (username) => db.analyses.where('username').equals(username).toArray(),
  loadIds: async (username) =>
    (await db.analyses.where('username').equals(username).primaryKeys()) as string[],
})
