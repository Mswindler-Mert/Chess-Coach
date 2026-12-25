import { afterEach, describe, expect, it } from 'vitest'
import {
  getTheme,
  PHONE_THEMES,
  phoneThemeFromSaved,
  setPhoneMode,
  setTheme,
  THEMES,
  themeFromSaved,
} from './theme'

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

describe('phone theme', () => {
  afterEach(() => {
    setPhoneMode(true)
    setTheme('navy')
    setPhoneMode(false)
    setTheme('carbon')
  })

  it('starts with navy and only knows the phone choices', () => {
    expect(phoneThemeFromSaved(null)).toBe('navy')
    expect(phoneThemeFromSaved('carbon')).toBe('carbon')
    expect(phoneThemeFromSaved('sunset')).toBe('navy')
    expect(PHONE_THEMES.map((t) => t.id)).toEqual(['navy', 'carbon'])
  })

  it('is never offered or restored on wide screens', () => {
    expect(THEMES.some((t) => t.id === 'navy')).toBe(false)
    expect(themeFromSaved('navy')).toBe('carbon')
  })

  it('keeps the two choices apart', () => {
    setTheme('sunset')
    setPhoneMode(true)
    expect(getTheme()).toBe('navy')
    setTheme('carbon')
    expect(getTheme()).toBe('carbon')
    setPhoneMode(false)
    expect(getTheme()).toBe('sunset')
  })
})
