import { normalizeGame, type Game } from '../games/model'
import { defaultHttpDeps, fetchArchives, fetchMonth, type HttpDeps } from './chesscom'
import { lichessGamesUrl, normalizeLichessGame, parseNdjson } from './lichess'
import { accountKey, type Source } from './source'

const MAX_SCOUT_GAMES = 60

/**
 * Fetches up to `MAX_SCOUT_GAMES` recent standard games for any Chess.com or Lichess player
 * so we can build their Scout DNA and real Opening Book on the fly without touching IndexedDB.
 */
export async function fetchScoutGames(
  source: Source,
  rawName: string,
  deps: HttpDeps = defaultHttpDeps,
): Promise<Game[]> {
  const clean = rawName.trim().toLowerCase()
  if (!clean) return []

  if (source === 'lichess') {
    const url = lichessGamesUrl(clean, { max: MAX_SCOUT_GAMES })
    const res = await deps.fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const text = await res.text()
    const key = accountKey('lichess', clean)
    const out: Game[] = []
    for (const raw of parseNdjson(text)) {
      const g = normalizeLichessGame(raw, key)
      if (g) out.push(g)
    }
    return out
  }

  const archives = await fetchArchives(clean, deps)
  const recentArchives = archives.slice(-2).reverse()
  const out: Game[] = []
  for (const archiveUrl of recentArchives) {
    const rawGames = await fetchMonth(archiveUrl, deps)
    for (let i = rawGames.length - 1; i >= 0 && out.length < MAX_SCOUT_GAMES; i--) {
      const g = normalizeGame(rawGames[i]!, clean)
      if (g) out.push(g)
    }
    if (out.length >= MAX_SCOUT_GAMES) break
  }
  return out
}
