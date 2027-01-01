import { useCallback, useEffect, useState } from 'react'
import { newProgress, type KidProgress, type KidProgressMap } from '../../core/kids/progress'
import { listKidProgress, updateKidProgress } from '../../db/kids'

export type UpdateKid = (stopId: string, change: (p: KidProgress) => KidProgress) => void

/** The child's progress; null while it is read. Changes show at once and are saved behind. */
export function useKidProgress(): { all: KidProgressMap | null; update: UpdateKid } {
  const [all, setAll] = useState<KidProgressMap | null>(null)

  useEffect(() => {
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
    void updateKidProgress(stopId, change, Date.now()).catch(() => undefined)
  }, [])

  return { all, update }
}
