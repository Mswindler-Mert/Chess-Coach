import { describe, expect, it } from 'vitest'
import { safeExternalGameUrl } from './externalUrl'

describe('safeExternalGameUrl', () => {
  it('keeps Chess.com and Lichess game addresses', () => {
    expect(safeExternalGameUrl('https://www.chess.com/game/live/185206581592')).toBe(
      'https://www.chess.com/game/live/185206581592',
    )
    expect(safeExternalGameUrl('https://lichess.org/abcd1234')).toBe('https://lichess.org/abcd1234')
  })

  it('rejects every other address', () => {
    for (const url of [
      '',
      null,
      undefined,
      'http://www.chess.com/game/live/1',
      'https://chess.com/game/live/1',
      'https://www.chess.com.example.org/game/live/1',
      'https://lichess.org.example.org/abc',
      'https://example.org/?https://www.chess.com/',
      'javascript:alert(1)',
      'https://www.chess.com@example.org/',
    ]) {
      expect(safeExternalGameUrl(url)).toBeNull()
    }
  })
})
