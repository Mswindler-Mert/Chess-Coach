import { describe, expect, it } from 'vitest'
import { buildRivalShareText, rivalShareFilename, type RivalShareData } from './shareCard'

describe('shareCard', () => {
  const sample: RivalShareData = {
    myName: 'mswindler07',
    rivalName: 'ahmet123',
    rivalRating: 640,
    archetypeLabel: 'Aggressive',
    wins: 5,
    draws: 1,
    losses: 4,
    games: 10,
    myAccuracy: 74.2,
    rivalAccuracy: 71.8,
    topErrorLabel: 'Boşa koyulan taş (3)',
  }

  it('builds a clean multi-line share summary', () => {
    const text = buildRivalShareText(sample, {
      header: '♞ Chess-Coach: @mswindler07 vs @ahmet123',
      scoreLine: '⚔️ Skor: 5G · 1B · 4M (10 maç)',
      accuracyLine: '🎯 İsabet: %74.2 vs %71.8',
      mistakeLine: '⚠️ En sık hata: Boşa koyulan taş (3)',
      footer: 'Chess-Coach ile analiz edildi',
    })
    expect(text).toContain('@mswindler07 vs @ahmet123')
    expect(text).toContain('5G · 1B · 4M')
    expect(text).toContain('%74.2 vs %71.8')
    expect(text).toContain('Boşa koyulan taş')
  })

  it('sanitizes rival username for PNG filename', () => {
    expect(rivalShareFilename('Ahmet_Can 99')).toBe('chess-coach-vs-ahmet_can-99.png')
    expect(rivalShareFilename('***')).toBe('chess-coach-vs-rival.png')
  })
})
