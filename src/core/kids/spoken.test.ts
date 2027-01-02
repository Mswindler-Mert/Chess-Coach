import { describe, expect, it } from 'vitest'
import { tr } from '../../i18n/tr'
import { isSpoken, nextWords, recordingsOf, variablesIn, voiceName, type Shown } from './spoken'
import { KID_STOPS } from './stops'
import type { KidLine } from './types'

const shown = (lines: KidLine[], more: Partial<Shown> = {}): Shown => ({
  title: 'kids.task.takeFree',
  turn: '1',
  lines,
  ...more,
})
/** Goes through the screens one by one and lists what is read at each. */
function read(...screens: Shown[]): (readonly KidLine[])[] {
  let heard: Parameters<typeof nextWords>[0] = null
  return screens.map((now) => {
    const next = nextWords(heard, now)
    heard = next.heard
    return next.words
  })
}

describe('which sentences are read', () => {
  it('has every task, name and praise, but no button or label', () => {
    for (const { tasks, done } of KID_STOPS) {
      const silent = [done, ...tasks.flatMap(({ say, praise }) => [say, praise])].filter(
        (line) => !isSpoken(line),
      )
      expect(silent).toEqual([])
    }
    for (const line of ['kids.continue', 'kids.map.play', 'kids.rescue.button.mate'] as const) {
      expect(isSpoken(line)).toBe(false)
    }
  })
  it('names the file after the sentence', () => {
    expect(voiceName('kids.task.takeFree')).toBe('task.takeFree')
  })
  it('knows the gaps in a sentence', () => {
    expect(variablesIn(tr['kids.end.firstTries'])).toEqual(['count'])
    expect(variablesIn(tr['kids.task.takeFree'])).toEqual([])
  })
})

describe('when the screen changes', () => {
  it('reads a new task with its title, then only what the fox says', () => {
    const ask = shown(['kids.ask.take'])
    const praise = shown(['kids.again'])
    expect(read(ask, ask, praise)).toEqual([
      ['kids.task.takeFree', 'kids.ask.take'],
      [],
      ['kids.again'],
    ])
  })
  it('reads the task again for the next question', () => {
    const ask = shown(['kids.ask.take'])
    expect(read(ask, { ...ask, turn: '2' })[1]).toEqual(['kids.task.takeFree', 'kids.ask.take'])
  })
  it('does not comment every move of a game', () => {
    const screens = (['kids.war.rules', 'kids.game.lynx', 'kids.game.yours'] as const).map((line) =>
      shown([line], { title: 'kids.stop.pawn-war' }),
    )
    expect(read(...screens)).toEqual([['kids.stop.pawn-war', 'kids.war.rules'], [], []])
  })
  it('does not ask again after a look at a piece', () => {
    const ask = shown(['kids.ask.save'])
    const look = shown(['kids.ask.looks'])
    expect(read(ask, look, ask, look, shown(['kids.again']))).toEqual([
      ['kids.task.takeFree', 'kids.ask.save'],
      ['kids.ask.looks'],
      [],
      ['kids.ask.looks'],
      ['kids.again'],
    ])
  })
})

describe('the list of recordings', () => {
  it('finds a file by the text it reads', () => {
    const files = recordingsOf({ 'task.takeFree': { v: 'ab12', text: 'Bedava taşı al' } })
    expect(files.get('Bedava taşı al')).toBe('task.takeFree.mp3?v=ab12')
    expect(files.get('Bedava taşı al!')).toBeUndefined()
  })
  it.each([
    [null],
    ['<!doctype html>'],
    [{ a: null }],
    [{ a: { v: 1, text: 'x' } }],
    [{ '../a': { v: '1', text: 'x' } }],
    [{ a: { v: '1/../2', text: 'x' } }],
  ])('leaves out what is not a recording: %j', (index) => {
    expect(recordingsOf(index).size).toBe(0)
  })
})
