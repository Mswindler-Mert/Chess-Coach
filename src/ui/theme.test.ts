import { describe, expect, it } from 'vitest'
import { THEMES, themeFromSaved } from './theme'

describe('themeFromSaved', () => {
  it('keeps a current theme', () => {
    expect(themeFromSaved('night')).toBe('night')
  })

  it('moves removed themes to the closest new one', () => {
    expect(themeFromSaved('forest')).toBe('aurora')
    expect(themeFromSaved('amber')).toBe('sunset')
    expect(themeFromSaved('obsidian')).toBe('ocean')
  })

  it('falls back to carbon', () => {
    expect(themeFromSaved(null)).toBe('carbon')
    expect(themeFromSaved('toString')).toBe('carbon')
    expect(themeFromSaved('nope')).toBe('carbon')
  })

  it('has unique ids', () => {
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length)
  })
})
