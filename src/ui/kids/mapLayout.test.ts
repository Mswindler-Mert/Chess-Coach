import { expect, it } from 'vitest'
import { roadPath } from './mapLayout'

it('draws the road through the places', () => {
  expect(roadPath([{ x: 1, y: 2 }])).toBe('')
  expect(
    roadPath([
      { x: 110, y: 690 },
      { x: 96, y: 560 },
    ]),
  ).toBe('M110 690C110 625 96 625 96 560')
  expect(
    roadPath([
      { x: 272, y: 706 },
      { x: 455, y: 694 },
    ]),
  ).toBe('M272 706C363.5 740 363.5 728 455 694')
})
