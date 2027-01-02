import { useEffect, useState } from 'react'
import { loadLevels, type Levels } from '../db/levels'

/** The last loaded levels, so the numbers are there at once when a page opens again. */
const cache = new Map<string, Levels>()

export function useLevels(username: string): Levels | null {
  const [levels, setLevels] = useState<Levels | null>(() => cache.get(username) ?? null)
  useEffect(() => {
    let active = true
    void loadLevels(username).then((next) => {
      cache.set(username, next)
      if (active) setLevels(next)
    })
    return () => {
      active = false
    }
  }, [username])
  return levels
}
