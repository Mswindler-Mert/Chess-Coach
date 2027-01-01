import { newProgress, type KidProgress, type KidProgressMap } from '../core/kids/progress'
import { db } from './schema'

/** Everything stored about the kids mode, by stop. */
export async function listKidProgress(): Promise<KidProgressMap> {
  const records = await db.kidProgress.toArray()
  return Object.fromEntries(records.map((record) => [record.stopId, record]))
}

/** Changes one stop's record in a single step, so two quick changes never overwrite each other. */
export async function updateKidProgress(
  stopId: string,
  change: (progress: KidProgress) => KidProgress,
  now: number,
): Promise<KidProgress> {
  return db.transaction('rw', db.kidProgress, async () => {
    const current = (await db.kidProgress.get(stopId)) ?? newProgress(stopId)
    const next = { ...change(current), updatedAt: now }
    await db.kidProgress.put(next)
    return next
  })
}
