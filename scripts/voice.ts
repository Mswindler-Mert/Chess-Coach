/**
 * Puts recordings of the fox's sentences into the app.
 *
 *   npm run voice -- <folder with mp3 files>
 *
 * A file is named after its sentence, as in the list of `npm run kids:lines` ("task.takeFree.mp3").
 * Files that do not belong to a sentence are left out. The list next to the files keeps the text
 * each one was recorded for, so a sentence that is changed later falls silent instead of saying
 * something else than is written. Without a folder only the list is checked.
 */
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  isSpoken,
  recordingsOf,
  variablesIn,
  voiceName,
  type VoiceIndex,
} from '../src/core/kids/spoken'
import type { KidLine } from '../src/core/kids/types'
import { tr } from '../src/i18n/tr'

const target = fileURLToPath(new URL('../public/voice/tr/', import.meta.url))
const indexFile = join(target, 'index.json')

const wanted = new Map(
  Object.entries(tr)
    .filter(([id, text]) => id.startsWith('kids.') && variablesIn(text).length === 0)
    .filter(([id]) => isSpoken(id as KidLine))
    .map(([id, text]) => [voiceName(id as KidLine), text]),
)
const isMp3 = (bytes: Buffer) =>
  bytes.subarray(0, 3).toString('latin1') === 'ID3' ||
  (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0)

mkdirSync(target, { recursive: true })
const index = JSON.parse(readFileSync(indexFile, 'utf8')) as VoiceIndex

const folder = process.argv[2]
const refused: string[] = []
for (const file of folder ? readdirSync(folder) : []) {
  const name = file.replace(/\.mp3$/, '')
  const text = wanted.get(name)
  if (name === file || text === undefined) {
    refused.push(`${file}: no such sentence, or not an mp3 file`)
    continue
  }
  const bytes = readFileSync(join(folder!, file))
  if (!isMp3(bytes)) {
    refused.push(`${file}: not an mp3 file inside`)
    continue
  }
  copyFileSync(join(folder!, file), join(target, file))
  index[name] = { v: createHash('sha256').update(bytes).digest('hex').slice(0, 8), text }
}

const files = new Set(readdirSync(target).filter((file) => file.endsWith('.mp3')))
const kept = Object.entries(index)
  .filter(([name]) => files.has(`${name}.mp3`))
  .toSorted(([a], [b]) => (a < b ? -1 : 1))
writeFileSync(indexFile, `${JSON.stringify(Object.fromEntries(kept), null, 2)}\n`)

const texts = recordingsOf(Object.fromEntries(kept))
const silent = [...wanted].filter(([, text]) => !texts.has(text))
const size = kept.reduce((sum, [name]) => sum + statSync(join(target, `${name}.mp3`)).size, 0)
const written = new Set<string>(wanted.values())
for (const [name, { text }] of kept) {
  if (!written.has(text)) console.log(`Old       ${name} still says: ${text}`)
}
for (const line of refused) console.log(`Left out  ${line}`)
for (const [name, text] of silent.slice(0, 20)) console.log(`Missing   ${name}: ${text}`)
if (silent.length > 20) console.log(`          and ${silent.length - 20} more`)
console.log(
  `${kept.length} recordings, ${(size / 1e6).toFixed(1)} MB; ` +
    `${wanted.size - silent.length} of ${wanted.size} sentences can be heard.`,
)
