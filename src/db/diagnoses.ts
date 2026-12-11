import {
  createDiagnosisResolver,
  type DiagnosisResolverItem,
} from '../core/stats/diagnosisPersistence'
import { derived } from './derived'
import { db } from './schema'

export const diagnosisResolver = createDiagnosisResolver({
  cache: derived,
  loadMany: (ids) => db.diagnoses.bulkGet(ids),
  saveMany: async (records) => {
    await db.diagnoses.bulkPut(records)
  },
})

export function resolveDiagnoses(
  items: readonly DiagnosisResolverItem[],
  options?: { signal?: AbortSignal },
) {
  return diagnosisResolver.resolve(items, options)
}
