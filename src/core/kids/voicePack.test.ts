import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { tr } from '../../i18n/tr'
import { isSpoken, recordingsOf, voiceName, type VoiceIndex } from './spoken'
import type { KidLine } from './types'

const VOICE_DIR = join(process.cwd(), 'public', 'voice', 'tr')
const index = JSON.parse(readFileSync(join(VOICE_DIR, 'index.json'), 'utf8')) as VoiceIndex

describe('the recordings in public/voice', () => {
  it('has every file in the list, as it was when it was added, and no other file', () => {
    const files = readdirSync(VOICE_DIR).filter((name) => name !== 'index.json')
    expect(files.toSorted()).toEqual(
      Object.keys(index)
        .map((name) => `${name}.mp3`)
        .toSorted(),
    )
    const changed = Object.entries(index).filter(([name, { v }]) => {
      const bytes = readFileSync(join(VOICE_DIR, `${name}.mp3`))
      return createHash('sha256').update(bytes).digest('hex').slice(0, 8) !== v
    })
    expect(changed).toEqual([])
  })

  it('reads nearly everything the fox says', () => {
    const texts = recordingsOf(index)
    const silent = Object.entries(tr)
      .filter(([id]) => id.startsWith('kids.') && isSpoken(id as KidLine))
      .filter(([, text]) => !text.includes('{') && !texts.has(text))
      .map(([id]) => voiceName(id as KidLine))
    // `end.showIt` is still to be recorded; until then it is only written.
    expect(silent).toEqual(['stop.stalemate', 'end.showIt'])
  })
})
