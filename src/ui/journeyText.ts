import { adviceFor, type Advice } from '../core/kids/advice'
import { nodeOf, type NodeId } from '../core/kids/path'
import { codeOf } from '../core/kids/pick'
import type { Journey, Mark, StopReport } from '../core/kids/signals'
import { stopOf } from '../core/kids/stops'
import type { WrongTry } from '../core/kids/visits'
import { hasMessage, t } from '../i18n'

const MINUTE = 60_000

export const playedText = (ms: number): string =>
  ms < MINUTE ? t('journey.short') : t('journey.minutes', { count: Math.round(ms / MINUTE) })

/** "3. At" for a stop, "Piyon savaşı" for a small game. */
export function placeName(id: string): string {
  const node = nodeOf(id)
  if (!node) return id
  return node.no === null ? t(node.name) : `${node.no}. ${t(node.name)}`
}

const taskOf = (stopId: string, id: string) => stopOf(stopId)?.tasks.find((task) => task.id === id)

/** What a question asked for, from its id in the notes. */
export function questionName(stopId: string, id: string): string {
  const round = /^setup-(\d)$/.exec(id)
  if (round) return t('kids.setup.round', { no: round[1]! })
  const task = taskOf(stopId, id)
  // The lessons may have changed since.
  return task ? t(task.say) : t('journey.question')
}

/** The wrong answer in words: "a1 → a7", "a1" or the button that was pressed. */
export function triedText(stopId: string, id: string, move: string): string {
  if (move !== 'over') return move.length === 4 ? `${move.slice(0, 2)} → ${move.slice(2)}` : move
  const task = taskOf(stopId, id)
  const ending = task && 'ending' in task ? task.ending : 'mate'
  return t('journey.pressed', { button: t(`kids.rescue.button.${ending}`) })
}

/** Where the child left: a part of the lesson or a question. */
export function leftAt(stopId: string, at: string): string {
  const key = `journey.place.${at}`
  return hasMessage(key) ? t(key) : questionName(stopId, at)
}

export const markText = (mark: Mark): string => t(`journey.mark.${mark}`)

/** The one or two sentences at the top. */
export function summaryText({ playedMs, days, hardest }: Journey): string {
  const played = t('journey.played', { days, minutes: Math.max(1, Math.round(playedMs / MINUTE)) })
  const node = hardest && nodeOf(hardest)
  // Some names are questions and bring their own mark.
  const hard = node && t('journey.hardest', { name: t(node.name) }).replace('?.', '?')
  return `${played} ${hard ?? t('journey.smooth')}`
}

const lineOf = ({ stopId, playedMs, mark }: StopReport): string =>
  [placeName(stopId), playedText(playedMs), mark && markText(mark)].filter(Boolean).join(' · ')

/** The king first, as one sets up a position. */
const PIECES = ['k', 'q', 'r', 'b', 'n', 'p'] as const

/** "Beyaz: şah g1, kale a1. Siyah: şah g8.", to set up without a picture. */
export function piecesText({ board, lights }: WrongTry): string {
  const found: Record<'white' | 'black', string[][]> = { white: [], black: [] }
  board.split('/').forEach((row, i) => {
    let file = 0
    for (const sign of row) {
      if (Number(sign) > 0) {
        file += Number(sign)
        continue
      }
      const piece = sign.toLowerCase() as (typeof PIECES)[number]
      const side = found[sign === piece ? 'black' : 'white']
      ;(side[PIECES.indexOf(piece)] ??= []).push(
        `${t(`piece.${piece}`)} ${'abcdefgh'[file]}${8 - i}`,
      )
      file++
    }
  })
  const sides = (['white', 'black'] as const).flatMap((side) =>
    found[side].length > 0 ? [`${t(`color.${side}`)}: ${found[side].flat().join(', ')}.`] : [],
  )
  const goal =
    lights.length > 0 ? [`${t('journey.advice.lights', { squares: lights.join(', ') })}.`] : []
  return [...sides, ...goal].join(' ')
}

/** The code that opens the question of an advice; null when the lessons have changed since. */
export function adviceCode(stopId: NodeId, { example }: Advice): string | null {
  if (!example || !stopOf(stopId)?.tasks.some(({ id }) => id === example.task)) return null
  const { task, tried } = example
  return codeOf({ stopId, questions: [{ task, serial: tried.serial ?? 0 }] })
}

/** What may help at the hardest place, for a message. */
function adviceLines(report: StopReport, link: (code: string) => string): string[] {
  const advice = adviceFor(report)
  if (!advice) return []
  const { slip, example } = advice
  const code = adviceCode(report.stopId, advice)
  return [
    '',
    `${placeName(report.stopId)}: ${t(`journey.see.${slip}`)}`,
    t('journey.advice.ask', { question: t(`journey.try.${slip}`) }),
    ...(example ? [t('journey.advice.pieces', { pieces: piecesText(example.tried) })] : []),
    ...(code ? [`${t('journey.advice.open')}: ${link(code)}`] : []),
  ]
}

/** Plain text to send to somebody; `link` makes the address of a question. */
export function shareText(journey: Journey, link: (code: string) => string): string {
  const hardest = journey.stops.find(({ stopId }) => stopId === journey.hardest)
  return [
    t('journey.title'),
    summaryText(journey),
    '',
    ...journey.stops.map(lineOf),
    ...(hardest ? adviceLines(hardest, link) : []),
  ].join('\n')
}
