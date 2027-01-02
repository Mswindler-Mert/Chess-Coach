import { describe, expect, it } from 'vitest'
import { place } from './board'
import { bestCapture, gainOf, worthOf } from './exchange'

describe('exchanges', () => {
  it('counts a free piece in full and a guarded one less what is lost', () => {
    const board = place('Re4', 'Pe7 Bf8 Nb4 Pa5 Bh4')
    expect(worthOf(board, { from: 'e4', to: 'h4' })).toBe(3)
    expect(worthOf(board, { from: 'e4', to: 'e7' })).toBe(1 - 5)
    expect(worthOf(board, { from: 'e4', to: 'b4' })).toBe(3 - 5)
    expect(bestCapture(board, 'w')).toEqual({ move: { from: 'e4', to: 'h4' }, net: 3 })
  })

  it('follows a line of captures to its end', () => {
    // Knight takes rook, pawn takes knight, and the bishop takes the pawn.
    const board = place('Ne4 Bb4', 'Rd6 Pc7')
    expect(worthOf(board, { from: 'e4', to: 'd6' })).toBe(5 - (3 - 1))
  })

  it('knows that a king cannot take a guarded piece', () => {
    expect(bestCapture(place('Qd7 Nf6', 'Ke8'), 'b')).toBeNull()
    expect(bestCapture(place('Qd7', 'Ke8'), 'b')?.net).toBe(9)
  })

  it('finds nothing to take, or nothing worth it', () => {
    expect(bestCapture(place('Ra1', 'Pb7'), 'w')).toBeNull()
    expect(bestCapture(place('Qa1', 'Pa7 Rb7'), 'w')).toBeNull()
  })

  it('counts a new queen', () => {
    expect(gainOf(place('Pb7', 'Ra8'), { from: 'b7', to: 'a8' })).toBe(5 + 8)
    expect(gainOf(place('Pb7'), { from: 'b7', to: 'b8' })).toBe(8)
    expect(gainOf(place('Rb7'), { from: 'b7', to: 'b8' })).toBe(0)
  })
})
