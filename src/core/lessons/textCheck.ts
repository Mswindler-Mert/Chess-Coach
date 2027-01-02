import { Chess, type PieceSymbol, type Square } from 'chess.js'
import type { BilingualText } from '../openings/guides'
import type { ExpandedLesson, ExpandedPlan, LessonStep } from './expand'

const PIECES: Record<string, PieceSymbol> = {
  piyon: 'p',
  at: 'n',
  atı: 'n',
  atın: 'n',
  ata: 'n',
  fil: 'b',
  kale: 'r',
  vezir: 'q',
  şah: 'k',
  pawn: 'p',
  knight: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
  king: 'k',
}

const SAN_TOKEN =
  /(?<![\p{L}\d])(O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][18]=[QRBN])[+#]?(?![\p{L}\d])/gu
// "f7'deki piyon", "e5’teki atı"
const TR_PIECE_AT =
  /(?<![\p{L}\d])([a-h][1-8])['’][dt][ea]ki\s+(piyon|atın|atı|ata|at|fil|kale|vezir|şah)(?![bcçdfgğhjklmnprsştvyz]{2})/giu
// "the knight on e5"
const EN_PIECE_ON = /\b(pawn|knight|bishop|rook|queen|king)s? on ([a-h][1-8])\b/gi
// "the f7 pawn"
const EN_SQUARE_PIECE = /\b([a-h][1-8])[ -](pawn|knight|bishop|rook|queen|king)\b/gi

const bare = (san: string) => san.replace(/[+#]$/, '')

/** Every legal move in `fen`, for either side (a note may name a threat). */
function movesForBothSides(fen: string): Set<string> {
  const sans = new Set<string>()
  const parts = fen.split(' ')
  const flipped = [parts[0], parts[1] === 'w' ? 'b' : 'w', parts[2], '-', '0', '1'].join(' ')
  for (const position of [fen, flipped]) {
    try {
      for (const san of new Chess(position).moves()) sans.add(bare(san))
    } catch {
      // The flipped position can be illegal (the side not to move is in check): no threats then.
    }
  }
  return sans
}

/** Claims in `text` that are not true on any of the boards in `fens`. */
function falseClaims(
  text: string,
  fens: readonly string[],
  legal: ReadonlySet<string>,
  lineSans: ReadonlySet<string>,
): string[] {
  const boards = fens.map((fen) => new Chess(fen))
  const problems: string[] = []
  for (const [, san] of text.matchAll(SAN_TOKEN)) {
    if (!legal.has(san!) && !lineSans.has(san!)) problems.push(`names ${san}, not possible here`)
  }
  const claims: [square: string, word: string][] = [
    ...[...text.matchAll(TR_PIECE_AT)].map((m): [string, string] => [m[1]!, m[2]!]),
    ...[...text.matchAll(EN_PIECE_ON)].map((m): [string, string] => [m[2]!, m[1]!]),
    ...[...text.matchAll(EN_SQUARE_PIECE)].map((m): [string, string] => [m[1]!, m[2]!]),
  ]
  for (const [square, word] of claims) {
    const type = PIECES[word.toLocaleLowerCase('tr')]
    if (!boards.some((b) => b.get(square as Square)?.type === type)) {
      problems.push(`says ${word} on ${square}, but the board disagrees`)
    }
  }
  return problems
}

export interface NoteProblem {
  /** e.g. "attack[0].moves[2].note" */
  path: string
  message: string
}

/**
 * Checks that every move and "piece on square" a note names exists on the board, before or after
 * the move it belongs to. It cannot judge opinions; the engine check covers whether moves are good.
 */
export function checkNotes(lesson: ExpandedLesson | ExpandedPlan): NoteProblem[] {
  const problems: NoteProblem[] = []
  const check = (step: LessonStep, path: string, lineSans: ReadonlySet<string>) => {
    const fens = [step.fenBefore, step.fenAfter]
    const legal = new Set(fens.flatMap((fen) => [...movesForBothSides(fen)]))
    const report = (text: BilingualText, at: string) => {
      for (const language of ['tr', 'en'] as const) {
        for (const message of falseClaims(text[language], fens, legal, lineSans)) {
          problems.push({ path: at, message: `${language}: ${message}` })
        }
      }
    }
    report(step.move.note, `${path}.note`)
    for (const [san, text] of Object.entries(step.move.wrongMoves ?? {})) {
      // A wrong move is explained by what happens after it.
      const chess = new Chess(step.fenBefore)
      chess.move(san)
      const after = chess.fen()
      const known = new Set([...legal, ...movesForBothSides(after)])
      for (const language of ['tr', 'en'] as const) {
        for (const message of falseClaims(text[language], [...fens, after], known, lineSans)) {
          problems.push({ path: `${path}.wrongMoves.${san}`, message: `${language}: ${message}` })
        }
      }
    }
  }
  const setupSans = lesson.setup.map((s) => bare(s.san))
  const setupLine = new Set(setupSans)
  lesson.setup.forEach((step, i) => check(step, `setup[${i}]`, setupLine))
  const groups =
    'lines' in lesson
      ? ([['lines', lesson.lines]] as const)
      : ([
          ['attack', lesson.attack],
          ['refute', lesson.refute],
        ] as const)
  for (const [name, branches] of groups) {
    branches.forEach((item, b) => {
      const line = new Set([...setupSans, ...item.steps.map((s) => bare(s.san))])
      item.steps.forEach((step, i) => check(step, `${name}[${b}].moves[${i}]`, line))
    })
  }
  return problems
}

const NAMES: Record<PieceSymbol, BilingualText> = {
  p: { tr: 'Piyon', en: 'Pawn' },
  n: { tr: 'At', en: 'Knight' },
  b: { tr: 'Fil', en: 'Bishop' },
  r: { tr: 'Kale', en: 'Rook' },
  q: { tr: 'Vezir', en: 'Queen' },
  k: { tr: 'Şah', en: 'King' },
}

/** A plain, always-true note, used when a drafted note says something the board does not show. */
export function plainNote(step: LessonStep): BilingualText {
  const move = new Chess(step.fenBefore).move(step.san)
  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    return { tr: `Rok yapılır (${step.san}).`, en: `Castles (${step.san}).` }
  }
  const { tr, en } = NAMES[move.piece]
  if (step.mate) return { tr: `${tr} → ${move.to}: şah mat.`, en: `${en} → ${move.to}: checkmate.` }
  const check = step.check ? { tr: ', şah çeker', en: ', giving check' } : { tr: '', en: '' }
  return move.captured
    ? {
        tr: `${tr}, ${move.to} karesinde taş alır${check.tr} (${step.san}).`,
        en: `${en} captures on ${move.to}${check.en} (${step.san}).`,
      }
    : {
        tr: `${tr} → ${move.to}${check.tr} (${step.san}).`,
        en: `${en} → ${move.to}${check.en} (${step.san}).`,
      }
}
