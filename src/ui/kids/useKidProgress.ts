import { useCallback, useEffect, useState } from 'react'
import {
  everythingOpen,
  newProgress,
  type KidProgress,
  type KidProgressMap,
} from '../../core/kids/progress'
import { dayKey } from '../../core/training/daily'
import { listKidProgress, updateKidProgress } from '../../db/kids'
import { isTrial } from './trial'

export type UpdateKid = (stopId: string, change: (p: KidProgress) => KidProgress) => void

const DAY_MS = 86_400_000

/** All places open since yesterday, so the questions for the third star are open as well. */
const trialProgress = (): KidProgressMap =>
  Object.fromEntries(
    everythingOpen(dayKey(new Date(Date.now() - DAY_MS))).map((p) => [p.stopId, p]),
  )

/** The child's progress; null while it is read. Changes show at once and are saved behind. */
export function useKidProgress(): { all: KidProgressMap | null; update: UpdateKid } {
  const [all, setAll] = useState<KidProgressMap | null>(() => (isTrial() ? trialProgress() : null))

  useEffect(() => {
    if (isTrial()) return
    let gone = false
    listKidProgress().then(
      (map) => !gone && setAll(map),
      // No database (private window): play on without saving.
      () => !gone && setAll({}),
    )
    return () => {
      gone = true
    }
  }, [])

  const update = useCallback<UpdateKid>((stopId, change) => {
    setAll((map) => ({ ...map, [stopId]: change(map?.[stopId] ?? newProgress(stopId)) }))
    if (isTrial()) return
    void updateKidProgress(stopId, change, Date.now()).catch(() => undefined)
  }, [])

  return { all, update }
}
