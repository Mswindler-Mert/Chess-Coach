/**
 * Writes every Turkish sentence of the kids mode to a JSON file, for recording them.
 *
 *   npm run kids:lines -- <file.json>
 */
import { writeFileSync } from 'node:fs'
import { isSpoken, variablesIn, voiceName } from '../src/core/kids/spoken'
import type { KidLine } from '../src/core/kids/types'
import { tr } from '../src/i18n/tr'

const file = process.argv[2]
if (!file) throw new Error('Usage: npm run kids:lines -- <file.json>')

const kindOf = (name: string, spoken: boolean) =>
  /^(task|stop)\./.test(name) ? 'baslik' : spoken ? 'cumle' : 'dugme-etiket'

const first = new Map<string, string>()
const lines = Object.entries(tr)
  .filter(([id]) => id.startsWith('kids.'))
  .map(([id, text]) => {
    const name = voiceName(id as KidLine)
    const spoken = isSpoken(id as KidLine)
    const variables = variablesIn(text)
    const same = spoken ? first.get(text) : undefined
    if (spoken && !same) first.set(text, id)
    return {
      id,
      metin: text,
      tur: kindOf(name, spoken),
      okunur: spoken,
      degisken: variables.length > 0,
      ...(variables.length > 0 && { degiskenler: variables }),
      ...(same && { ayniMetin: same }),
      sesDosyasi: name,
    }
  })

writeFileSync(file, `${JSON.stringify({ dil: 'tr', cumleler: lines }, null, 2)}\n`)
const wanted = lines.filter((l) => l.okunur && !l.degisken && !('ayniMetin' in l))
const chars = wanted.reduce((sum, l) => sum + l.metin.length, 0)
console.log(
  `${lines.length} lines, ${lines.filter((l) => l.okunur).length} spoken, ` +
    `${wanted.length} to record (${chars} characters), ` +
    `${lines.filter((l) => l.okunur && l.degisken).length} spoken with a variable`,
)
