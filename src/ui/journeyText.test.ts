import { afterEach, describe, expect, it } from 'vitest'
import { journeyOf } from '../core/kids/signals'
import { KID_STOPS } from '../core/kids/stops'
import { openLog, type Visit } from '../core/kids/visits'
import { setLanguage } from '../i18n'
import { leftAt, piecesText, questionName, shareText, triedText } from './journeyText'

const T0 = new Date(2027, 0, 4, 17, 0).getTime()
const visit = (stopId: string, minutes: number, more: Partial<Visit> = {}): Visit => ({
  ...openLog(stopId, 'learn', false, T0).visit,
  playedMs: minutes * 60_000,
  endedAt: T0 + minutes * 60_000,
  done: true,
  at: 'watch',
  ...more,
})
const journey = journeyOf(
  [
    visit('knight', 6),
    visit('pawn', 0.5),
    visit('collect', 4, { kind: 'game', results: ['lost', 'lost'] }),
  ],
  T0,
)

describe('the summary to share', () => {
  afterEach(() => setLanguage('tr'))

  it('is short and plain', () => {
    expect(shareText(journey, String)).toBe(
      [
        'Çocuğun yolculuğu',
        '1 günde 11 dakika oynadı. En çok takıldığı yer: Taş toplama.',
        '',
        '3. At · 6 dk',
        '4. Piyon · 1 dk’dan az',
        'Taş toplama · 4 dk · Takıldı',
      ].join('\n'),
    )
  })
  it('says what may help at the hardest place, with a link that holds only numbers', () => {
    const tried = { board: '6k1/8/8/3p4/8/8/8/3R2K1', lights: [], say: 'kids.back.p', serial: 2 }
    const note = {
      wrongs: 2,
      fast: 0,
      hints: 1,
      right: true,
      firstMs: 9000,
      tries: [
        { ...tried, move: 'd1d5' },
        { ...tried, move: 'd1d2' },
      ],
    }
    const quiet = { ...note, wrongs: 0, hints: 0, tries: [] }
    const stuck = journeyOf(
      [
        visit('free-or-trap', 9, {
          questions: [
            { id: '6.2', ...note },
            ...['6.1', '6.3', '6.4'].map((id) => ({ id, ...quiet })),
          ],
        }),
      ],
      T0,
    )
    expect(shareText(stuck, (code) => `https://example.org/#/kids/look/${code}`)).toBe(
      [
        'Çocuğun yolculuğu',
        '1 günde 9 dakika oynadı. En çok takıldığı yer: Bedava mı, tuzak mı?',
        '',
        '6. Bedava mı, tuzak mı? · 9 dk · Takıldı',
        '',
        '6. Bedava mı, tuzak mı?: Bir taşı alınca geri alınacağını görmüyor olabilir.',
        'Sorulacak tek soru: “Bunu alırsan kim geri alır?”',
        'Gerçek tahtada kur: Beyaz: şah g1, kale d1. Siyah: şah g8, piyon d5.',
        'Aynı soruyu aç: https://example.org/#/kids/look/6-23',
      ].join('\n'),
    )
  })
  it('names the goal squares of a position', () => {
    expect(piecesText({ board: '8/8/8/8/8/8/8/R7', move: 'a1a2', lights: ['a8'] })).toBe(
      'Beyaz: kale a1. Hedef: a8.',
    )
  })
  it('reads well in English', () => {
    setLanguage('en')
    expect(shareText(journey, String).split('\n')[1]).toBe(
      'Played 11 minutes on 1 day. Hardest place so far: Piece hunt.',
    )
  })
})

describe('the names of questions', () => {
  it('come from the lessons', () => {
    for (const stop of KID_STOPS) {
      for (const task of stop.tasks) expect(questionName(stop.id, task.id)).not.toBe('Soru')
    }
    expect(questionName('set-up', 'setup-2')).toBe('2. tur')
  })
  it('come with what was tried', () => {
    expect(triedText('knight', '3.1', 'a1b3')).toBe('a1 → b3')
    expect(triedText('knight', '3.1', 'a1')).toBe('a1')
    const both = KID_STOPS.flatMap((stop) =>
      stop.tasks.flatMap((task) =>
        'ending' in task ? [[task.ending, triedText(stop.id, task.id, 'over')]] : [],
      ),
    )
    expect(new Map(both as [string, string][])).toEqual(
      new Map([
        ['mate', '“Mat!” dedi'],
        ['stalemate', '“Pat!” dedi'],
      ]),
    )
  })
  it('have a fallback when a lesson has changed', () => {
    expect(questionName('knight', '99.9')).toBe('Soru')
    expect(leftAt('knight', 'explore')).toBe('deneme tahtası')
  })
})
