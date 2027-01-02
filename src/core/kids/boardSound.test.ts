import { describe, expect, it } from 'vitest'
import { place, play } from './board'
import { boardSound } from './boardSound'

describe('boardSound', () => {
  const board = place('Kg1 Ra1', 'Kg8 Pa5 Pf7 Pg7 Ph7')

  it('is silent when nothing moves', () => {
    expect(boardSound(board, { ...board })).toBeNull()
  })

  it('tells a move, a capture and a check apart', () => {
    expect(boardSound(board, play(board, { from: 'a1', to: 'a4' }))).toBe('move')
    expect(boardSound(board, play(board, { from: 'a1', to: 'a5' }))).toBe('capture')
    const open = place('Kg1 Ra1', 'Kg8 Pg7')
    expect(boardSound(open, play(open, { from: 'a1', to: 'a8' }))).toBe('check')
  })

  it('hears a capture that gives check as a check', () => {
    const last = place('Kg1 Ra1', 'Kg8 Na8')
    expect(boardSound(last, play(last, { from: 'a1', to: 'a8' }))).toBe('check')
  })

  it('takes a piece that only comes or goes for a move', () => {
    expect(boardSound(place('Ra1'), place('Ra1 Nb1'))).toBe('move')
    expect(boardSound(place('Ra1 Nb1'), place('Ra1'))).toBe('move')
  })
})
