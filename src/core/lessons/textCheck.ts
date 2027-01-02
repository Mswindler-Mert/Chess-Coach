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

// "pins the knight", "atı açmaza alır": the piece that moves makes a pin…
const MAKES_PIN =
  /(?<!\p{L})açmaza\s+al(?:ır|arak|ıp)|(?<!\p{L})açmazla(?:r|yarak|yacak|yıp)(?!\p{L})|\bpins\b|\bpinning\b|^pin\b/iu
// …"the pinned knight", "at açmazda": there is one. Ways out of a pin and plans are not claims.
const HAS_PIN = /(?<!\p{L})açmazda(?!n)|\bpinned\b/iu
const NO_PIN_CLAIM =
  /önle|engel|tehdi|değil|kalmama|düşme|\b(?:prevent|avoid|stop|threat|would|could|without|not|from|no longer)/iu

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

const VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

/**
 * Whether a bishop, rook or queen (only the one on `from`, if given) pins something: an enemy piece
 * with a more valuable one right behind it. A pawn counts only in front of a king or queen, since
 * nobody calls it pinned otherwise.
 */
function hasPin(board: Chess, from?: string): boolean {
  const squares = board.board().flat()
  return squares.some((piece, i) => {
    if (!piece || !'brq'.includes(piece.type) || (from && piece.square !== from)) return false
    return [-1, 0, 1].some((dx) =>
      [-1, 0, 1].some((dy) => {
        const diagonal = dx !== 0 && dy !== 0
        if ((dx === 0 && dy === 0) || piece.type === (diagonal ? 'r' : 'b')) return false
        const line: number[] = []
        let x = (i % 8) + dx
        let y = Math.floor(i / 8) + dy
        for (; x >= 0 && x < 8 && y >= 0 && y < 8 && line.length < 2; x += dx, y += dy) {
          const hit = squares[y * 8 + x]
          // An own piece can step aside with a discovered attack; an own pawn shuts the line.
          if (!hit || (hit.color === piece.color && hit.type !== 'p')) continue
          line.push(hit.color === piece.color ? 0 : VALUES[hit.type])
        }
        const [front = 0, back = 0] = line
        return front > 0 && back > (front === VALUES.p ? VALUES.r : front)
      }),
    )
  })
}

/** Whether `text` tells of a pin that is on none of the boards (before and after the move). */
function namesFalsePin(text: string, boards: readonly Chess[], moved: string | null): boolean {
  if (NO_PIN_CLAIM.test(text)) return false
  if (MAKES_PIN.test(text)) return !boards.some((board) => hasPin(board, moved ?? undefined))
  return HAS_PIN.test(text) && !boards.some((board) => hasPin(board))
}

/** Claims in `text` that are not true on any of the boards in `fens`. */
function falseClaims(
  text: string,
  fens: readonly string[],
  legal: ReadonlySet<string>,
  lineSans: ReadonlySet<string>,
  /** Where the bishop, rook or queen that moved now stands; null for other pieces. */
  moved: string | null,
): string[] {
  const boards = fens.map((fen) => new Chess(fen))
  const problems: string[] = []
  if (namesFalsePin(text, boards, moved)) problems.push('tells of a pin that is not there')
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
 * Checks that every move, "piece on square" and pin a note names exists on the board, before or
 * after the move it belongs to. It cannot judge opinions; the engine check covers whether moves are good.
 */
export function checkNotes(lesson: ExpandedLesson | ExpandedPlan): NoteProblem[] {
  const problems: NoteProblem[] = []
  const check = (step: LessonStep, path: string, lineSans: ReadonlySet<string>) => {
    const fens = [step.fenBefore, step.fenAfter]
    const legal = new Set(fens.flatMap((fen) => [...movesForBothSides(fen)]))
    const to = step.uci.slice(2, 4)
    const moved = 'brq'.includes(new Chess(step.fenAfter).get(to as Square)?.type ?? '') ? to : null
    const report = (text: BilingualText, at: string) => {
      for (const language of ['tr', 'en'] as const) {
        for (const message of falseClaims(text[language], fens, legal, lineSans, moved)) {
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
        const boards = [...fens, after]
        for (const message of falseClaims(text[language], boards, known, lineSans, null)) {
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
