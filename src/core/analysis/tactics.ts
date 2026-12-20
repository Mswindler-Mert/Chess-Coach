import { Chess, type Square } from 'chess.js'

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

const DIAGONALS: [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]
const STRAIGHTS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]
const ALL_LINES: [number, number][] = [...DIAGONALS, ...STRAIGHTS]
const RAY_DIRECTIONS: readonly { df: number; dr: number; diagonal: boolean }[] = [
  ...DIAGONALS.map(([df, dr]) => ({ df, dr, diagonal: true })),
  ...STRAIGHTS.map(([df, dr]) => ({ df, dr, diagonal: false })),
]

function load(fen: string): Chess | null {
  try {
    return new Chess(fen)
  } catch {
    return null
  }
}

function forkTargetsOnBoard(chess: Chess, square: string): string[] {
  const attacker = chess.get(square as Square)
  if (!attacker) return []
  const enemy = attacker.color === 'w' ? 'b' : 'w'
  const attackerValue = VALUES[attacker.type] ?? 0
  const targets: string[] = []
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== enemy) continue
      const value = VALUES[cell.type] ?? 0
      if (cell.type !== 'k' && value < 3) continue // pawns are not fork targets
      if (!chess.attackers(cell.square, attacker.color).includes(square as Square)) continue
      if (cell.type === 'k' || value > attackerValue || !chess.isAttacked(cell.square, enemy)) {
        targets.push(cell.square)
      }
    }
  }
  return targets
}

/**
 * Pieces forked by the piece standing on `square` in `fen`: enemy pieces it attacks that are
 * worth taking — the king, anything more valuable than the attacker, or an undefended piece
 * worth at least a minor piece. Two or more of them make a fork.
 */
export function forkTargets(fen: string, square: string): string[] {
  const chess = load(fen)
  return chess ? forkTargetsOnBoard(chess, square) : []
}

export interface LineTactic {
  kind: 'pin' | 'skewer'
  /** The attacked piece in front, and the piece behind it on the same line. */
  front: string
  back: string
}

function lineTacticsOnBoard(chess: Chess, square: string): LineTactic[] {
  const piece = chess.get(square as Square)
  if (!piece || !'brq'.includes(piece.type)) return []
  const directions = piece.type === 'b' ? DIAGONALS : piece.type === 'r' ? STRAIGHTS : ALL_LINES
  const file0 = square.charCodeAt(0) - 97
  const rank0 = Number(square[1])
  const found: LineTactic[] = []
  for (const [df, dr] of directions) {
    const hits: { square: string; type: string; color: string }[] = []
    for (
      let f = file0 + df, r = rank0 + dr;
      f >= 0 && f < 8 && r >= 1 && r <= 8;
      f += df, r += dr
    ) {
      const sq = `${String.fromCharCode(97 + f)}${r}`
      const cell = chess.get(sq as Square)
      if (!cell) continue
      hits.push({ square: sq, type: cell.type, color: cell.color })
      if (hits.length === 2) break
    }
    const [front, back] = hits
    if (!front || !back || front.color === piece.color || back.color === piece.color) continue
    const fv = VALUES[front.type] ?? 0
    const bv = VALUES[back.type] ?? 0
    if (front.type !== 'k' && fv >= 3 && bv > fv) {
      found.push({ kind: 'pin', front: front.square, back: back.square })
    } else if ((front.type === 'k' || fv > bv) && bv >= 3 && back.type !== 'k') {
      found.push({ kind: 'skewer', front: front.square, back: back.square })
    }
  }
  return found
}

/**
 * Pins and skewers made by the bishop, rook or queen on `square` in `fen`. Along each of its
 * lines, the first enemy piece is the front and the next enemy piece (with nothing in between)
 * the back:
 * - pin: the back piece (often the king) is worth more than the front one, which is at least a
 *   minor piece — moving the front piece would lose the back one.
 * - skewer: the front piece is the king or worth more than the back one, which is at least a
 *   minor piece — when the front piece steps aside, the back one falls.
 */
export function lineTactics(fen: string, square: string): LineTactic[] {
  const chess = load(fen)
  return chess ? lineTacticsOnBoard(chess, square) : []
}

export interface DiscoveredAttack {
  /** Square of the friendly sliding piece uncovered by the move. */
  slider: string
  /** Enemy piece square newly attacked by that slider. */
  target: string
  /** True when the uncovered slider attacks the enemy king. */
  discoveredCheck: boolean
  /** True when both the uncovered slider and the moved piece attack the enemy king. */
  doubleCheck: boolean
}

function scanRay(
  chess: Chess,
  fromSquare: string,
  df: number,
  dr: number,
): { square: string; type: string; color: string } | null {
  const file0 = fromSquare.charCodeAt(0) - 97
  const rank0 = Number(fromSquare[1])
  for (let f = file0 + df, r = rank0 + dr; f >= 0 && f < 8 && r >= 1 && r <= 8; f += df, r += dr) {
    const sq = `${String.fromCharCode(97 + f)}${r}`
    const cell = chess.get(sq as Square)
    if (cell) return { square: sq, type: cell.type, color: cell.color }
  }
  return null
}

function discoveredAttacksFromBoards(
  before: Chess,
  after: Chess,
  move: { from: string; to: string; color: 'w' | 'b' },
): DiscoveredAttack[] {
  const mover = move.color
  const enemy = mover === 'w' ? 'b' : 'w'
  const found: DiscoveredAttack[] = []

  for (const { df, dr, diagonal } of RAY_DIRECTIONS) {
    const slider = scanRay(before, move.from, -df, -dr)
    if (!slider || slider.color !== mover) continue
    const matchesRay = diagonal
      ? slider.type === 'b' || slider.type === 'q'
      : slider.type === 'r' || slider.type === 'q'
    if (!matchesRay) continue

    const target = scanRay(after, slider.square, df, dr)
    if (!target || target.color !== enemy) continue

    const tv = VALUES[target.type] ?? 0
    const sv = VALUES[slider.type] ?? 0
    const isKing = target.type === 'k'
    const worthy =
      isKing ||
      tv > sv ||
      (target.type === 'q' && sv === 9) ||
      (tv >= 3 && !after.isAttacked(target.square as Square, enemy))
    if (!worthy) continue

    const doubleCheck =
      isKing && after.attackers(target.square as Square, mover).includes(move.to as Square)
    found.push({
      slider: slider.square,
      target: target.square,
      discoveredCheck: isKing,
      doubleCheck,
    })
  }

  return found
}

/**
 * Discovered attacks (including discovered checks and double checks) created by playing `uci` in
 * `fen`: the moving piece vacates a line, uncovering a friendly bishop, rook or queen onto a
 * worthy enemy target (king, higher-value piece, queen, or undefended minor+ piece).
 */
export function discoveredAttacks(fen: string, uci: string): DiscoveredAttack[] {
  const before = load(fen)
  if (!before) return []
  const after = new Chess(fen, { skipValidation: true })
  let move
  try {
    move = after.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
    })
  } catch {
    return []
  }

  return discoveredAttacksFromBoards(before, after, move)
}

export interface OverloadedPiece {
  square: string
  piece: string
  /** Attacked friendly pieces or mate-critical squares solely defended by this piece. */
  duties: string[]
}

function isMateGuardSquare(
  fen: string,
  sq: string,
  defSq: string,
  defenderColor: 'w' | 'b',
  enemy: 'w' | 'b',
): boolean {
  const test = new Chess(fen, { skipValidation: true })
  const attackerSq = test.attackers(sq as Square, enemy).find((a) => {
    const p = test.get(a)
    return p?.type === 'r' || p?.type === 'q'
  })
  const attackerPiece = attackerSq ? test.get(attackerSq) : null
  if (!attackerPiece) return false

  test.remove(defSq as Square)
  test.put({ type: attackerPiece.type, color: enemy }, sq as Square)
  const parts = test.fen().split(' ')
  parts[1] = defenderColor
  parts[3] = '-'
  try {
    return new Chess(parts.join(' '), { skipValidation: true }).isCheckmate()
  } catch {
    return false
  }
}

/**
 * Pieces of `defenderColor` in `fen` that are overloaded: they are the sole defender of two or
 * more critical targets (attacked minor/major pieces or mate-guard squares).
 */
export function overloadedPieces(fen: string, defenderColor: 'w' | 'b'): OverloadedPiece[] {
  const chess = load(fen)
  if (!chess) return []
  const enemy = defenderColor === 'w' ? 'b' : 'w'
  const dutiesMap = new Map<string, { piece: string; duties: string[] }>()
  let kingSq: string | null = null
  let enemyHasHeavy = false

  const addDuty = (defSq: string, dutySq: string) => {
    const defPiece = chess.get(defSq as Square)
    if (!defPiece) return
    const entry = dutiesMap.get(defSq) ?? { piece: defPiece.type, duties: [] }
    if (!entry.duties.includes(dutySq)) entry.duties.push(dutySq)
    dutiesMap.set(defSq, entry)
  }

  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue
      if (cell.color === enemy) {
        if (cell.type === 'r' || cell.type === 'q') enemyHasHeavy = true
        continue
      }
      if (cell.type === 'k') {
        kingSq = cell.square
        continue
      }
      if ((VALUES[cell.type] ?? 0) < 3) continue
      if (!chess.isAttacked(cell.square, enemy)) continue
      const defenders = chess.attackers(cell.square, defenderColor)
      if (defenders.length === 1 && defenders[0]) {
        addDuty(defenders[0], cell.square)
      }
    }
  }

  if (kingSq && enemyHasHeavy) {
    const kf = kingSq.charCodeAt(0) - 97
    const kr = Number(kingSq[1])
    for (let f = 0; f < 8; f++) {
      for (let r = 1; r <= 8; r++) {
        const sq = `${String.fromCharCode(97 + f)}${r}`
        if (chess.get(sq as Square)) continue
        const df = Math.abs(f - kf)
        const dr = Math.abs(r - kr)
        if (df !== 0 && dr !== 0 && df !== dr) continue
        if (!chess.isAttacked(sq as Square, enemy)) continue
        const hasHeavyAttacker = chess.attackers(sq as Square, enemy).some((a) => {
          const p = chess.get(a)
          return p?.type === 'r' || p?.type === 'q'
        })
        if (!hasHeavyAttacker) continue
        const nonKingDefs = chess.attackers(sq as Square, defenderColor).filter((s) => s !== kingSq)
        if (nonKingDefs.length === 1 && nonKingDefs[0]) {
          if (isMateGuardSquare(fen, sq, nonKingDefs[0], defenderColor, enemy)) {
            addDuty(nonKingDefs[0], sq)
          }
        }
      }
    }
  }

  return [...dutiesMap.entries()]
    .filter(([, v]) => v.duties.length >= 2)
    .map(([square, v]) => ({ square, piece: v.piece, duties: v.duties }))
}

export interface MoveTactics {
  fork: boolean
  pin: boolean
  skewer: boolean
  discoveredAttack: boolean
  doubleCheck: boolean
}

const NONE: MoveTactics = {
  fork: false,
  pin: false,
  skewer: false,
  discoveredAttack: false,
  doubleCheck: false,
}

/** The tactics created by the piece that plays `uci` in `fen`. */
export function moveTactics(fen: string, uci: string): MoveTactics {
  const before = load(fen)
  if (!before) return NONE
  const after = new Chess(fen, { skipValidation: true })
  try {
    const move = after.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
    })
    const lines = lineTacticsOnBoard(after, move.to)
    const discovered = discoveredAttacksFromBoards(before, after, move)
    return {
      fork: forkTargetsOnBoard(after, move.to).length >= 2,
      pin: lines.some((l) => l.kind === 'pin'),
      skewer: lines.some((l) => l.kind === 'skewer'),
      discoveredAttack: discovered.length > 0,
      doubleCheck: discovered.some((d) => d.doubleCheck),
    }
  } catch {
    return NONE
  }
}

/** True when playing `uci` in `fen` puts a piece where it forks two or more targets. */
export function isForkingMove(fen: string, uci: string): boolean {
  const chess = load(fen)
  if (!chess) return false
  try {
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
    })
    return forkTargetsOnBoard(chess, move.to).length >= 2
  } catch {
    return false
  }
}
