import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { FILES, type KidMove, type Placement } from './board'
import type { KidLine } from './types'

/**
 * The first real game, at the end of the journey. The child plays white. Whatever the result, the
 * journey is over. En passant is left out on both sides and a pawn always becomes a queen.
 */

export type MatchEnd = 'mate' | 'resigned' | 'mated' | 'stalemate' | 'draw'

/** Plain data, so that a game can be left and gone on with later. */
export interface Match {
  /** Every move so far, as "e2e4". */
  moves: readonly string[]
  /** How often the child may still light the lantern and take a move back. */
  lights: number
  undos: number
  end: MatchEnd | null
  say: KidLine
  sub: KidLine | null
  /** Advice that is given once per game. */
  told: readonly ('castle' | 'resign')[]
  /** The lantern is on, until the child moves. */
  lit: boolean
}

export const MATCH_LIGHTS = 5
export const MATCH_UNDOS = 3

/** How often the lynx thinks about its move, and how often when it is ahead. */
export interface LynxCare {
  even: number
  ahead: number
}
export const LYNX_CARE: LynxCare = { even: 0.4, ahead: 0.15 }
const AHEAD = 3
/** The lynx gives no mate before this move. */
const KIND_MOVES = 10
/** From this move on the lynx offers to resign when it is this far behind. */
const RESIGN_FROM = 30
const RESIGN_BEHIND = 10

const WORTH: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export const startMatch = (): Match => ({
  moves: [],
  lights: MATCH_LIGHTS,
  undos: MATCH_UNDOS,
  end: null,
  say: 'kids.match.start',
  sub: null,
  told: [],
  lit: false,
})

const games = new WeakMap<readonly string[], Chess>()

/** The game after the moves so far. Kept per list of moves; callers must leave it as it is. */
function gameOf(moves: readonly string[]): Chess {
  const known = games.get(moves)
  if (known) return known
  const game = new Chess()
  for (const uci of moves) {
    game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: 'q' })
  }
  games.set(moves, game)
  return game
}

/** Whether a stored game can be gone on with. */
export function isPlayable(match: Match): boolean {
  try {
    gameOf(match.moves)
    return true
  } catch {
    return false
  }
}

const isCastling = (move: Move) => move.isKingsideCastle() || move.isQueensideCastle()

/** En passant only counts when there is nothing else to play. */
function movesOf(game: Chess): Move[] {
  const all = game.moves({ verbose: true }).filter((m) => !m.promotion || m.promotion === 'q')
  const usual = all.filter((m) => !m.isEnPassant())
  return usual.length > 0 ? usual : all
}

export const turnOf = ({ moves }: Match): Color => (moves.length % 2 === 0 ? 'w' : 'b')

/** The child may play now. */
export const isChildsTurn = (match: Match): boolean => match.end === null && turnOf(match) === 'w'

export const matchMoves = ({ moves }: Match): KidMove[] =>
  movesOf(gameOf(moves)).map(({ from, to }) => ({ from, to }))

export function matchBoard({ moves }: Match): Placement {
  const board: Placement = {}
  for (const piece of gameOf(moves).board().flat()) {
    if (piece) board[piece.square] = piece.color + piece.type.toUpperCase()
  }
  return board
}

export function lastMove({ moves }: Match): KidMove | null {
  const uci = moves.at(-1)
  return uci ? { from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square } : null
}

const ARMY: readonly (readonly [PieceSymbol, number])[] = [
  ['q', 1],
  ['r', 2],
  ['b', 2],
  ['n', 2],
  ['p', 8],
]

/** What is missing of the army of `color`, the most valuable first. */
export function takenFrom({ moves }: Match, color: Color): { type: PieceSymbol; count: number }[] {
  const left = gameOf(moves)
    .board()
    .flat()
    .filter((piece) => piece?.color === color)
  return ARMY.map(([type, full]) => ({
    type,
    count: full - left.filter((piece) => piece!.type === type).length,
  })).filter(({ count }) => count > 0)
}

/** How far white is ahead. */
const lead = (game: Chess): number =>
  game
    .board()
    .flat()
    .reduce((sum, p) => sum + (p ? (p.color === 'w' ? 1 : -1) * WORTH[p.type] : 0), 0)

/** What `color` may lose next: how much each of its pieces is worth to a taker, most first. */
function dangers(game: Chess, color: Color): number[] {
  const rival = color === 'w' ? 'b' : 'w'
  const losses: number[] = []
  for (const piece of game.board().flat()) {
    if (!piece || piece.color !== color || piece.type === 'k') continue
    const takers = game.attackers(piece.square, rival)
    if (takers.length === 0) continue
    const guarded = game.attackers(piece.square, color).length > 0
    const loss = guarded
      ? WORTH[piece.type] -
        Math.min(
          ...takers.map((square) => {
            const type = game.get(square)!.type
            return type === 'k' ? Infinity : WORTH[type]
          }),
        )
      : WORTH[piece.type]
    if (loss > 0) losses.push(loss)
  }
  return losses.sort((a, b) => b - a)
}

const endOf = (game: Chess): MatchEnd | null =>
  game.isCheckmate()
    ? game.turn() === 'b'
      ? 'mate'
      : 'mated'
    : game.isStalemate()
      ? 'stalemate'
      : game.isInsufficientMaterial() || game.isDrawByFiftyMoves()
        ? 'draw'
        : null

const END_LINES = {
  mate: 'kids.match.mate',
  resigned: 'kids.match.resigned',
  mated: 'kids.match.mated',
  stalemate: 'kids.match.stalemate',
  draw: 'kids.match.draw',
} as const satisfies Record<MatchEnd, KidLine>

const isWon = (end: MatchEnd | null) => end === 'mate' || end === 'resigned'

const ended = (match: Match, end: MatchEnd): Match => ({
  ...match,
  end,
  say: END_LINES[end],
  sub: !isWon(end) && match.undos > 0 ? 'kids.match.canUndo' : null,
})

/** The child won, by mate or because the lynx gave up. */
export const hasWon = ({ end }: Match): boolean => isWon(end)

function add(match: Match, { from, to }: KidMove): { next: Match; game: Chess; move: Move } | null {
  const before = gameOf(match.moves)
  const move = movesOf(before).find((m) => m.from === from && m.to === to)
  if (!move) return null
  const moves = [...match.moves, from + to]
  return { next: { ...match, moves, sub: null }, game: gameOf(moves), move }
}

/** The child's move; the same match when it is not allowed. */
export function childPlays(match: Match, way: KidMove): Match {
  const played = isChildsTurn(match) ? add(match, way) : null
  if (!played) return match
  const { game, move } = played
  const next = { ...played.next, lit: false }
  const end = endOf(game)
  if (end) return ended(next, end)
  const rights = gameOf(match.moves).getCastlingRights('w')
  const lostCastling = (rights.k || rights.q) && move.piece === 'k'
  const say: KidLine = move.promotion
    ? 'kids.match.queened'
    : isCastling(move)
      ? 'kids.match.castled'
      : lostCastling
        ? 'kids.match.noCastle'
        : move.captured
          ? 'kids.match.took'
          : 'kids.game.lynx'
  return { ...next, say }
}

/** The lynx's move, and what the fox says about it. */
export function lynxPlays(match: Match, way: KidMove): Match {
  const played = match.end === null && turnOf(match) === 'b' ? add(match, way) : null
  if (!played) return match
  const { next, game, move } = played
  const end = endOf(game)
  return end ? ended(next, end) : { ...next, ...advice(next, game, move) }
}

/** The lynx would like to give up. */
export const offersToResign = (match: Match): boolean =>
  isChildsTurn(match) &&
  match.moves.length >= 2 * RESIGN_FROM &&
  lead(gameOf(match.moves)) >= RESIGN_BEHIND

export const acceptResign = (match: Match): Match =>
  offersToResign(match) ? ended(match, 'resigned') : match

export const canUndo = (match: Match): boolean =>
  match.undos > 0 &&
  match.moves.length > 0 &&
  !isWon(match.end) &&
  (match.end !== null || turnOf(match) === 'w')

/** Back to before the child's last move; also after a lost or drawn game. */
export function undo(match: Match): Match {
  if (!canUndo(match)) return match
  return {
    ...match,
    moves: match.moves.slice(0, turnOf(match) === 'w' ? -2 : -1),
    undos: match.undos - 1,
    end: null,
    say: 'kids.match.undone',
    sub: null,
    lit: false,
  }
}

/** Lights the lantern for this move. */
export function light(match: Match): Match {
  if (match.lit || !isChildsTurn(match)) return match
  return match.lights > 0
    ? { ...match, lit: true, lights: match.lights - 1, say: 'kids.match.light', sub: null }
    : { ...match, say: 'kids.match.dark', sub: null }
}

/** Every square the lynx looks at. */
export function lynxLooks({ moves }: Match): Square[] {
  const game = gameOf(moves)
  return [...FILES]
    .flatMap((file) => [...'12345678'].map((rank) => `${file}${rank}` as Square))
    .filter((square) => game.isAttacked(square, 'b'))
}

const TOOK_LINES = {
  p: 'kids.match.lost.p',
  n: 'kids.match.lost.n',
  b: 'kids.match.lost.b',
  r: 'kids.match.lost.r',
  q: 'kids.match.lost.q',
} as const satisfies Record<Exclude<PieceSymbol, 'k'>, KidLine>

/** What can be done about a check, by which of run, block and take are possible. */
function checkLine(moves: readonly Move[]): KidLine {
  const run = moves.some((m) => m.piece === 'k')
  const block = moves.some((m) => m.piece !== 'k' && !m.captured)
  const take = moves.some((m) => m.piece !== 'k' && m.captured)
  if (run && block) return take ? 'kids.match.out.all' : 'kids.match.out.runBlock'
  if (run) return take ? 'kids.match.out.runTake' : 'kids.match.out.run'
  if (block) return take ? 'kids.match.out.blockTake' : 'kids.match.out.block'
  return 'kids.match.out.take'
}

function advice(match: Match, game: Chess, move: Move): Pick<Match, 'say' | 'sub' | 'told'> {
  const { told } = match
  const say = (line: KidLine, sub: KidLine | null = null) => ({ say: line, sub, told })
  const moves = movesOf(game)
  const count = match.moves.length / 2
  if (!told.includes('resign') && offersToResign(match)) {
    return { ...say('kids.match.offer'), told: [...told, 'resign'] }
  }
  if (game.isCheck()) return say('kids.match.check', checkLine(moves))
  if (move.captured) {
    const back = moves.some((m) => m.to === move.to)
    return say(
      TOOK_LINES[move.captured as keyof typeof TOOK_LINES],
      back ? 'kids.match.takeBack' : null,
    )
  }
  if ((dangers(game, 'w')[0] ?? 0) >= 2) return say('kids.match.danger')
  if (!told.includes('castle') && moves.some(isCastling)) {
    return { ...say('kids.match.castle'), told: [...told, 'castle'] }
  }
  const pieces = game.board().flat()
  if (pieces.some((p) => p?.type === 'p' && p.color === 'w' && p.square[1] === '7')) {
    return say('kids.match.almostQueen')
  }
  if (!pieces.some((p) => p?.color === 'b' && p.type !== 'k' && p.type !== 'p')) {
    return say('kids.match.push')
  }
  if ((dangers(game, 'b')[0] ?? 0) >= 3 && count % 3 === 0) return say('kids.match.free')
  return say(count < 7 ? 'kids.match.develop' : 'kids.game.yours')
}

/** How much a move looks like chess to a beginner: towards the middle, pieces out, castle. */
function natural(move: Move, count: number): number {
  const middle =
    3.5 - Math.max(Math.abs(FILES.indexOf(move.to[0]!) - 3.5), Math.abs(Number(move.to[1]) - 4.5))
  let points = middle * 0.25
  if (count < 12) {
    const home = move.color === 'w' ? '1' : '8'
    if ((move.piece === 'n' || move.piece === 'b') && move.from[1] === home) points += 1
    if (move.piece === 'q') points -= 0.8
    if (move.piece === 'k' && !isCastling(move)) points -= 1.5
    if (move.piece === 'p' && 'afgh'.includes(move.from[0]!)) points -= 0.6
  }
  return isCastling(move) ? points + 1.5 : points
}

/** One move deep: what is taken, what may be lost, what is threatened. */
function thought(game: Chess, move: Move, count: number): number {
  const mine = move.color
  let points =
    (move.captured ? WORTH[move.captured] : 0) +
    (move.promotion ? 8 : 0) +
    natural(move, count) * 0.3
  game.move({ from: move.from, to: move.to, promotion: 'q' })
  if (game.isCheckmate()) points = 100
  else if (game.isStalemate()) points = -50
  else {
    const threats = dangers(game, mine === 'w' ? 'b' : 'w')
    points -= dangers(game, mine)[0] ?? 0
    points += (threats[1] ?? 0) * 0.5 + (threats[0] ?? 0) * 0.05
  }
  game.undo()
  return points
}

function best(
  list: readonly Move[],
  points: (move: Move) => number,
  random: () => number,
): KidMove | null {
  let top: KidMove | null = null
  let most = -Infinity
  for (const move of list) {
    const value = points(move) + random() * 0.3
    if (value > most) {
      most = value
      top = { from: move.from, to: move.to }
    }
  }
  return top
}

/**
 * The lynx thinks about some of its moves, fewer when it is ahead; the others only look like chess.
 * It gives no mate in the first ten moves and does not repeat a position a third time.
 */
export function lynxChooses(
  { moves }: Match,
  random: () => number,
  care: LynxCare = LYNX_CARE,
): KidMove | null {
  const game = gameOf(moves)
  const count = Math.floor(moves.length / 2)
  const leadsTo = (move: Move, bad: () => boolean) => {
    game.move({ from: move.from, to: move.to, promotion: 'q' })
    const is = bad()
    game.undo()
    return is
  }
  const unless = (list: Move[], bad: () => boolean) => {
    const rest = list.filter((move) => !leadsTo(move, bad))
    return rest.length > 0 ? rest : list
  }
  let list = unless(movesOf(game), () => game.isThreefoldRepetition())
  if (count < KIND_MOVES) list = unless(list, () => game.isCheckmate())
  const chance = -lead(game) >= AHEAD ? care.ahead : care.even
  if (random() < chance) return best(list, (move) => thought(game, move, count), random)
  // Even without thinking it does not put its queen where it is taken.
  const calm = list.filter(
    (m) => m.piece !== 'q' || m.captured || game.attackers(m.to, 'w').length === 0,
  )
  return best(
    calm.length > 0 ? calm : list,
    (move) => natural(move, count) + random() * 1.5,
    random,
  )
}
