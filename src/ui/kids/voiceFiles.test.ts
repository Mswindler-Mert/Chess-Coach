import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { VoiceIndex } from '../../core/kids/spoken'

const folder = new URL('../../../public/voice/tr/', import.meta.url)

it('the list of recordings and the files next to it belong together', () => {
  const index = JSON.parse(readFileSync(new URL('index.json', folder), 'utf8')) as VoiceIndex
  const files = readdirSync(folder).filter((file) => file !== 'index.json')
  expect(files.toSorted()).toEqual(
    Object.keys(index)
      .map((name) => `${name}.mp3`)
      .toSorted(),
  )
})
