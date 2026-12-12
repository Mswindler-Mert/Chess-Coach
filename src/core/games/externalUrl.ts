/** Sites a game's "open on …" link may point to. */
const TRUSTED_GAME_URL_PREFIXES = ['https://www.chess.com/', 'https://lichess.org/'] as const

/** The stored game address if it is safe to show as a link, otherwise null. */
export function safeExternalGameUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!TRUSTED_GAME_URL_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) return null
  try {
    const parsed = new URL(trimmed)
    // Reject anything the URL parser reads differently from the prefix (credentials, odd hosts).
    if (parsed.username || parsed.password) return null
    if (parsed.host !== 'www.chess.com' && parsed.host !== 'lichess.org') return null
    return parsed.href
  } catch {
    return null
  }
}
