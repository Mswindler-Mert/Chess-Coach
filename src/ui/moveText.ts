import type { PieceSymbol } from 'chess.js'
import type {
  BestReason,
  MistakeCoaching,
  PlayedReason,
  PvOutcome,
  SquarePiece,
} from '../core/analysis/coachExplain'
import type { MoveDetails } from '../core/analysis/explainMove'
import type { LineComparison } from '../core/analysis/lineCompare'
import type { ErrorPattern } from '../core/training/errorPatterns'
import type { ThreatCapture } from '../core/analysis/hanging'
import { getLanguage, t } from '../i18n'

interface TrPiece {
  plain: string
  acc: string // "piyonu", "kaleyi"
  myAcc: string // "piyonunu", "kaleni"
  theirAcc: string // "piyonunu", "kalesini"
  withMy: string // "piyonunla", "kalenle"
  myNom: string // "piyonun", "kalen"
  theirNom: string // "piyonu", "kalesi"
  toDat: string // "vezire", "ata"
  myDat: string // "vezirine", "atına"
}

const TR_PIECES: Record<PieceSymbol, TrPiece> = {
  p: {
    plain: 'piyon',
    acc: 'piyonu',
    myAcc: 'piyonunu',
    theirAcc: 'piyonunu',
    withMy: 'piyonunla',
    myNom: 'piyonun',
    theirNom: 'piyonu',
    toDat: 'piyona',
    myDat: 'piyonuna',
  },
  n: {
    plain: 'at',
    acc: 'atı',
    myAcc: 'atını',
    theirAcc: 'atını',
    withMy: 'atınla',
    myNom: 'atın',
    theirNom: 'atı',
    toDat: 'ata',
    myDat: 'atına',
  },
  b: {
    plain: 'fil',
    acc: 'fili',
    myAcc: 'filini',
    theirAcc: 'filini',
    withMy: 'filinle',
    myNom: 'filin',
    theirNom: 'fili',
    toDat: 'file',
    myDat: 'filine',
  },
  r: {
    plain: 'kale',
    acc: 'kaleyi',
    myAcc: 'kaleni',
    theirAcc: 'kalesini',
    withMy: 'kalenle',
    myNom: 'kalen',
    theirNom: 'kalesi',
    toDat: 'kaleye',
    myDat: 'kalene',
  },
  q: {
    plain: 'vezir',
    acc: 'veziri',
    myAcc: 'vezirini',
    theirAcc: 'vezirini',
    withMy: 'vezirinle',
    myNom: 'vezirin',
    theirNom: 'veziri',
    toDat: 'vezire',
    myDat: 'vezirine',
  },
  k: {
    plain: 'şah',
    acc: 'şahı',
    myAcc: 'şahını',
    theirAcc: 'şahını',
    withMy: 'şahınla',
    myNom: 'şahın',
    theirNom: 'şahı',
    toDat: 'şaha',
    myDat: 'şahına',
  },
}

const EN_PIECES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

const PIECE_GLYPHS: Record<PieceSymbol, string> = {
  p: '♟',
  n: '♞',
  b: '♝',
  r: '♜',
  q: '♛',
  k: '♚',
}

/**
 * Short, visual, beginner-friendly move label with a piece glyph, e.g.
 * TR: "♜ Kale → e8", "♝ Fil × d5", "♚ Kısa rok"
 * EN: "♜ Rook → e8", "♝ Bishop × d5", "♚ Castle kingside"
 */
export function formatMoveBadge(move: MoveDetails, lang = getLanguage()): string {
  if (move.castling === 'kingside') return lang === 'tr' ? '♚ Kısa rok' : '♚ Castle kingside'
  if (move.castling === 'queenside') return lang === 'tr' ? '♚ Uzun rok' : '♚ Castle queenside'
  const glyph = PIECE_GLYPHS[move.piece]
  const name = lang === 'tr' ? cap(TR_PIECES[move.piece].plain) : cap(EN_PIECES[move.piece])
  const verb = move.captured ? '×' : '→'
  const extra = move.checkmate ? ' #' : move.check ? ' +' : ''
  return `${glyph} ${name} ${verb} ${move.to}${extra}`
}

/** Turkish "-deki/-daki/-teki" suffix by rank digit ("a2" → "a2’deki", "d5" → "d5’teki"). */
export function trAtSquare(square: string): string {
  const rank = square.slice(-1)
  if (rank === '6') return `${square}’daki`
  if (rank === '3' || rank === '4' || rank === '5') return `${square}’teki`
  return `${square}’deki`
}

/** Turkish "-e/-a/-ye/-ya" direction suffix by rank digit ("f6" → "f6’ya", "e4" → "e4’e"). */
export function trToSquare(square: string): string {
  const rank = square.slice(-1)
  if (rank === '6') return `${square}’ya`
  if (rank === '2' || rank === '7') return `${square}’ye`
  return `${square}’e`
}

function trSquarePiece(
  sp: SquarePiece,
  form: 'myNom' | 'myAcc' | 'myDat' | 'theirNom' | 'theirAcc' | 'toDat',
): string {
  return `${trAtSquare(sp.square)} ${TR_PIECES[sp.piece][form]}`
}

function enSquarePiece(sp: SquarePiece, det: 'your' | 'the'): string {
  return `${det} ${EN_PIECES[sp.piece]} on ${sp.square}`
}

function joinList(items: readonly string[], lang: 'tr' | 'en'): string {
  if (items.length <= 1) return items[0] ?? ''
  if (items.length === 2) {
    return lang === 'tr' ? `${items[0]} ve ${items[1]}` : `${items[0]} and ${items[1]}`
  }
  const head = items.slice(0, -1).join(', ')
  const tail = items[items.length - 1]
  return lang === 'tr' ? `${head} ve ${tail}` : `${head}, and ${tail}`
}

function trThreatLabel(kind: 'mate' | 'fork' | 'pin' | 'skewer' | 'attack'): string {
  switch (kind) {
    case 'mate':
      return 'mat'
    case 'fork':
      return 'çatal'
    case 'pin':
      return 'açmaz'
    case 'skewer':
      return 'şiş'
    case 'attack':
      return 'saldırı'
  }
}

function enThreatLabel(kind: 'mate' | 'fork' | 'pin' | 'skewer' | 'attack'): string {
  switch (kind) {
    case 'mate':
      return 'checkmate'
    case 'fork':
      return 'fork'
    case 'pin':
      return 'pin'
    case 'skewer':
      return 'skewer'
    case 'attack':
      return 'attack'
  }
}

function checkTag(move: MoveDetails, lang: 'tr' | 'en'): string {
  if (move.checkmate) return lang === 'tr' ? ' — şah mat!' : ' — checkmate!'
  if (move.check) return lang === 'tr' ? ' (şah)' : ' (check)'
  return ''
}

/**
 * Plain-language description of a move as an action phrase, e.g.
 * TR: "kısa rok (O-O)", "d5’teki atı filinle almak (Bxd5)", "f6’ya piyon sürmek (f6)"
 * EN: "castle kingside (O-O)", "capture the knight on d5 with your bishop (Bxd5)"
 */
export function formatMoveAction(move: MoveDetails, lang = getLanguage()): string {
  if (lang === 'en') {
    if (move.castling === 'kingside') return `castle kingside (${move.san})`
    if (move.castling === 'queenside') return `castle queenside (${move.san})`
    const piece = EN_PIECES[move.piece]
    const suffix = checkTag(move, 'en')
    if (move.captured) {
      const target = EN_PIECES[move.captured]
      return `take the ${target} on ${move.to} with your ${piece} (${move.san})${suffix}`
    }
    if (move.promotion) {
      return `promote the pawn on ${move.to} to a ${EN_PIECES[move.promotion]} (${move.san})${suffix}`
    }
    return `move your ${piece} to ${move.to} (${move.san})${suffix}`
  }

  if (move.castling === 'kingside') return `kısa rok yapmak (${move.san})`
  if (move.castling === 'queenside') return `uzun rok yapmak (${move.san})`
  const p = TR_PIECES[move.piece]
  const suffix = checkTag(move, 'tr')
  if (move.captured) {
    const target = TR_PIECES[move.captured]
    return `${trAtSquare(move.to)} ${target.acc} ${p.withMy} almak (${move.san})${suffix}`
  }
  if (move.promotion) {
    return `${trAtSquare(move.to)} piyonu ${TR_PIECES[move.promotion].toDat} çıkmak (${move.san})${suffix}`
  }
  if (move.piece === 'p') {
    return `piyonunu ${trToSquare(move.to)} sürmek (${move.san})${suffix}`
  }
  return `${p.myAcc} ${trToSquare(move.to)} oynamak (${move.san})${suffix}`
}

/**
 * Plain-language sentence for a move the user played in the past tense:
 * TR: "Kalenle a2’deki piyonu aldın (Rxa2)." / "Piyonunu f6’ya sürdün (f6)."
 * EN: "You captured the pawn on a2 with your rook (Rxa2)."
 */
export function formatPlayedSentence(move: MoveDetails, lang = getLanguage()): string {
  if (lang === 'en') {
    if (move.castling === 'kingside') return `You castled kingside (${move.san}).`
    if (move.castling === 'queenside') return `You castled queenside (${move.san}).`
    const piece = EN_PIECES[move.piece]
    if (move.captured) {
      return `You took the ${EN_PIECES[move.captured]} on ${move.to} with your ${piece} (${move.san}).`
    }
    return `You moved your ${piece} to ${move.to} (${move.san}).`
  }

  if (move.castling === 'kingside') return `Kısa rok yaptın (${move.san}).`
  if (move.castling === 'queenside') return `Uzun rok yaptın (${move.san}).`
  const p = TR_PIECES[move.piece]
  if (move.captured) {
    return `${cap(p.withMy)} ${trAtSquare(move.to)} ${TR_PIECES[move.captured].acc} aldın (${move.san}).`
  }
  if (move.piece === 'p') {
    return `Piyonunu ${trToSquare(move.to)} sürdün (${move.san}).`
  }
  return `${cap(p.myAcc)} ${trToSquare(move.to)} oynadın (${move.san}).`
}

/** Plain-language description of an enemy threat capture (for hanging piece drills & coaching). */
export function formatThreatSentence(
  threat: ThreatCapture,
  kind: 'own' | 'free',
  lang = getLanguage(),
): string {
  if (lang === 'en') {
    const attacker = EN_PIECES[threat.attackerPiece]
    const target = EN_PIECES[threat.targetPiece]
    return kind === 'own'
      ? `Your ${target} on ${threat.to} is undefended — the opponent’s ${attacker} on ${threat.from} can capture it (+${threat.gain}).`
      : `The opponent’s ${target} on ${threat.to} is free — your ${attacker} on ${threat.from} can capture it (+${threat.gain}).`
  }
  const attacker = TR_PIECES[threat.attackerPiece]
  const target = TR_PIECES[threat.targetPiece]
  return kind === 'own'
    ? `${trAtSquare(threat.to)} ${target.myNom} boşta kaldı — rakibin ${trAtSquare(threat.from)} ${attacker.theirNom} onu alabiliyor (+${threat.gain} puan).`
    : `Rakibin ${trAtSquare(threat.to)} ${target.theirNom} boşta (bedava) — ${trAtSquare(threat.from)} ${attacker.myNom} ile alabiliyorsun (+${threat.gain} puan).`
}

/** Plain-language sentence for an opponent's immediate reply in a refutation line. */
export function formatEnemyReply(move: MoveDetails, lang = getLanguage()): string {
  if (lang === 'en') {
    if (move.castling === 'kingside') return `Opponent castles kingside (${move.san}).`
    if (move.castling === 'queenside') return `Opponent castles queenside (${move.san}).`
    const p = EN_PIECES[move.piece]
    if (move.captured) {
      return `Opponent takes your ${EN_PIECES[move.captured]} on ${move.to} with their ${p} (${move.san})${checkTag(move, 'en')}.`
    }
    return `Opponent moves their ${p} to ${move.to} (${move.san})${checkTag(move, 'en')}.`
  }
  if (move.castling === 'kingside') return `Rakip kısa rok yapıyor (${move.san}).`
  if (move.castling === 'queenside') return `Rakip uzun rok yapıyor (${move.san}).`
  const p = TR_PIECES[move.piece]
  if (move.captured) {
    return `Rakip ${p.theirNom} ile ${trAtSquare(move.to)} ${TR_PIECES[move.captured].myAcc} alıyor (${move.san})${checkTag(move, 'tr')}.`
  }
  return `Rakip ${p.theirNom} ile ${trToSquare(move.to)} oynuyor (${move.san})${checkTag(move, 'tr')}.`
}

/** Explains why the engine's best move works in concrete, PV-backed plain language. */
export function formatBestReason(
  move: MoveDetails,
  reason: BestReason,
  lang = getLanguage(),
  pvOutcome?: PvOutcome | null,
): string {
  const action = formatMoveAction(move, lang)
  const gainSuffix =
    pvOutcome && pvOutcome.netMaterialDelta > 0
      ? lang === 'tr'
        ? ` (+${pvOutcome.netMaterialDelta} puan)`
        : ` (+${pvOutcome.netMaterialDelta})`
      : ''

  if (lang === 'en') {
    switch (reason.kind) {
      case 'checkmate':
        return `${cap(action)} delivers immediate checkmate!`
      case 'forced-mate':
        return `${cap(action)} starts a forced checkmate sequence.`
      case 'free-capture':
        return `${cap(action)} wins material (+${reason.gain} points) that the opponent cannot recover.`
      case 'trade-capture':
        return `${cap(action)} is not free: the opponent takes your ${EN_PIECES[reason.recapture.captured ?? 'p']} back (${reason.recapture.san})${reason.followUp ? ` and you recapture with ${formatMoveBadge(reason.followUp, 'en')}` : ''}. ${tradeOutcome(reason.startBalance, reason.endBalance, 'en')}`
      case 'tactical-capture':
        return reason.followUp
          ? `${cap(action)} isn’t free on its own — it’s a tactic (removing a defender) that sets up ${formatMoveBadge(reason.followUp, 'en')} next${gainSuffix}!`
          : `${cap(action)} starts a tactical sequence that wins material on the next move${gainSuffix}.`
      case 'fork': {
        const tactic = pvOutcome?.tactic?.kind === 'fork' ? pvOutcome.tactic : null
        if (tactic) {
          const targets = joinList(
            tactic.targets.map((sp) => enSquarePiece(sp, 'the')),
            'en',
          )
          return `${cap(action)} forks ${targets} at once to win material${gainSuffix}.`
        }
        return `${cap(action)} attacks ${reason.targetCount} enemy targets at once (a fork) and wins material${gainSuffix}.`
      }
      case 'pin': {
        const tactic = pvOutcome?.tactic?.kind === 'pin' ? pvOutcome.tactic : null
        return tactic
          ? `${cap(action)} pins ${enSquarePiece(tactic.front, 'the')} to ${enSquarePiece(tactic.back, 'the')} behind it${gainSuffix}.`
          : `${cap(action)} pins an enemy piece to a more valuable one behind it.`
      }
      case 'skewer': {
        const tactic = pvOutcome?.tactic?.kind === 'skewer' ? pvOutcome.tactic : null
        return tactic
          ? `${cap(action)} skewers ${enSquarePiece(tactic.front, 'the')} to win ${enSquarePiece(tactic.back, 'the')} behind it.`
          : `${cap(action)} skewers a valuable piece to win the piece behind it.`
      }
      case 'discovered-attack': {
        const tactic = pvOutcome?.tactic?.kind === 'discovered-attack' ? pvOutcome.tactic : null
        if (reason.doubleCheck) {
          return `${cap(action)} unleashes a deadly double check (both your moved piece and the uncovered piece attack the king).`
        }
        return tactic?.target
          ? `${cap(action)} uncovers a hidden attack against ${enSquarePiece(tactic.target, 'the')}${gainSuffix}.`
          : `${cap(action)} uncovers a hidden slider behind it to launch a discovered attack.`
      }
      case 'overloaded-piece':
        return `${cap(action)} exploits an overloaded enemy defender that cannot guard two targets at once${gainSuffix}.`
      case 'saves-piece':
        return `${cap(action)} rescues your threatened ${EN_PIECES[reason.piece]} from ${reason.from}.`
      case 'defends-piece':
        return `${cap(action)} defends ${enSquarePiece(reason.target, 'your')} from ${reason.fromSquare}.`
      case 'blocks-threat':
        return reason.fromSquare === reason.targetSquare
          ? `${cap(action)} occupies ${reason.targetSquare} to stop the opponent’s ${enThreatLabel(reason.preventsKind)} threat${reason.threatMove ? ` (${reason.threatMove.san})` : ''}.`
          : `${cap(action)} controls ${reason.targetSquare} from ${reason.fromSquare} to neutralize the ${enThreatLabel(reason.preventsKind)} threat${reason.threatMove ? ` (${reason.threatMove.san})` : ''}.`
      case 'captures-attacker':
        return `${cap(action)} eliminates the attacking ${EN_PIECES[reason.captured]} on ${reason.square} to stop the threat.`
      case 'wins-material':
        return reason.target
          ? `${cap(action)} leads to winning ${enSquarePiece(reason.target, 'the')} (+${reason.gain}).`
          : `${cap(action)} wins +${reason.gain} in material along the engine line.`
      case 'attacks-piece':
        return reason.chasedTo
          ? `${cap(action)} attacks ${enSquarePiece(reason.target, 'the')}, forcing it to retreat to ${reason.chasedTo}.`
          : `${cap(action)} puts pressure on ${enSquarePiece(reason.target, 'the')} and seizes the initiative.`
      case 'castle':
        return `${cap(action)} tucks your king to safety and activates your rook.`
      case 'capture':
        return `${cap(action)} wins a favourable trade.`
      case 'gives-check':
        return `${cap(action)} gives check and seizes the initiative.`
      case 'develops':
        return `${cap(action)} develops a piece off the back rank toward the centre.`
      case 'active-rook':
        return `${cap(action)} puts your rook on the open ${reason.file}-file.`
      case 'central-control':
        return `${cap(action)} claims control over the central ${reason.square} square.`
      case 'position':
        return reason.followUp
          ? `${cap(action)} places the piece on ${move.to} to prepare ${formatMoveBadge(reason.followUp, 'en')}.`
          : `${cap(action)} improves piece activity and controls squares around ${move.to}.`
    }
  }

  switch (reason.kind) {
    case 'checkmate':
      return `${cap(action)} doğrudan şah mat ediyor!`
    case 'forced-mate':
      return `${cap(action)} zorunlu mat yolunu açıyor.`
    case 'free-capture':
      return `${cap(action)} rakibin geri alamayacağı bedava taş kazandırıyor (+${reason.gain} puan).`
    case 'trade-capture':
      return `${cap(action)} bedava değil: rakip de ${TR_PIECES[reason.recapture.captured ?? 'p'].myAcc} alır (${reason.recapture.san})${reason.followUp ? `, sen de ${formatMoveBadge(reason.followUp, 'tr')} ile geri alırsın` : ''}. ${tradeOutcome(reason.startBalance, reason.endBalance, 'tr')}`
    case 'tactical-capture':
      return reason.followUp
        ? `${cap(action)} tek başına bedava değil — ama savunmayı kaldırarak devamında ${formatMoveBadge(reason.followUp, 'tr')} ile taş kazanan bir taktik başlatıyor${gainSuffix}!`
        : `${cap(action)} tek başına bedava değil — ama devamındaki taktikle taş kazandırıyor${gainSuffix}!`
    case 'fork': {
      const tactic = pvOutcome?.tactic?.kind === 'fork' ? pvOutcome.tactic : null
      if (tactic) {
        const targets = joinList(
          tactic.targets.map((sp) => trSquarePiece(sp, 'theirAcc')),
          'tr',
        )
        return `${cap(action)} aynı anda ${targets} hedefleyen bir çatal kurarak taş kazandırıyor${gainSuffix}.`
      }
      return `${cap(action)} aynı anda ${reason.targetCount} hedefe saldırarak (çatal) taş kazandırıyor${gainSuffix}.`
    }
    case 'pin': {
      const tactic = pvOutcome?.tactic?.kind === 'pin' ? pvOutcome.tactic : null
      return tactic
        ? `${cap(action)} ${trSquarePiece(tactic.front, 'theirAcc')} arkadaki ${trSquarePiece(tactic.back, 'toDat')} açmaza bağlıyor${gainSuffix}.`
        : `${cap(action)} rakibin taşını arkasındaki daha değerli taşa bağlıyor (açmaz).`
    }
    case 'skewer': {
      const tactic = pvOutcome?.tactic?.kind === 'skewer' ? pvOutcome.tactic : null
      return tactic
        ? `${cap(action)} öndeki ${trSquarePiece(tactic.front, 'toDat')} saldırıp arkasındaki ${trSquarePiece(tactic.back, 'theirAcc')} kazandırıyor (şiş).`
        : `${cap(action)} öndeki değerli taşa saldırıp arkasındaki taşı kazandırıyor (şiş).`
    }
    case 'discovered-attack': {
      const tactic = pvOutcome?.tactic?.kind === 'discovered-attack' ? pvOutcome.tactic : null
      if (reason.doubleCheck) {
        return `${cap(action)} hem oynayan taşla hem de arkasından açılan taşla çifte şah çekiyor!`
      }
      return tactic?.target
        ? `${cap(action)} önünü açtığı taşla ${trSquarePiece(tactic.target, 'toDat')} keşif saldırısı başlatıyor${gainSuffix}.`
        : `${cap(action)} önünü açtığı taşla rakibe gizli bir keşif saldırısı başlatıyor.`
    }
    case 'overloaded-piece':
      return `${cap(action)} aynı anda iki işi birden yapmaya çalışan aşırı yüklü rakip taşı kırıyor${gainSuffix}.`
    case 'saves-piece':
      return `${cap(action)} ${trAtSquare(reason.from)} tehdit altındaki ${TR_PIECES[reason.piece].myAcc} güvene alıyor.`
    case 'defends-piece':
      return `${cap(action)} ${reason.fromSquare} karesinden ${trSquarePiece(reason.target, 'myAcc')} koruyor.`
    case 'blocks-threat':
      return reason.fromSquare === reason.targetSquare
        ? `${cap(action)} ${reason.targetSquare} karesini kapatarak rakibin ${reason.threatMove ? `(${reason.threatMove.san}) ` : ''}${trThreatLabel(reason.preventsKind)} tehdidini engelliyor.`
        : `${cap(action)} ${reason.fromSquare} karesinden ${reason.targetSquare} karesini kontrol ederek rakibin ${reason.threatMove ? `(${reason.threatMove.san}) ` : ''}${trThreatLabel(reason.preventsKind)} tehdidini savuşturuyor.`
    case 'captures-attacker':
      return `${cap(action)} ${trAtSquare(reason.square)} tehdit oluşturan rakip ${TR_PIECES[reason.captured].acc} ortadan kaldırıp saldırıyı kesiyor.`
    case 'wins-material':
      return reason.target
        ? `${cap(action)} devamında ${trSquarePiece(reason.target, 'theirAcc')} düşürüyor (+${reason.gain} puan).`
        : `${cap(action)} devamında +${reason.gain} puan materyal kazandırıyor.`
    case 'attacks-piece':
      return reason.chasedTo
        ? `${cap(action)} ${trSquarePiece(reason.target, 'toDat')} saldırarak onu ${trToSquare(reason.chasedTo)} kaçmaya zorluyor.`
        : `${cap(action)} ${trSquarePiece(reason.target, 'toDat')} baskı kurarak inisiyatifi alıyor.`
    case 'castle':
      return `${cap(action)} şahını köşeye çekip güvene alıyor ve kaleni oyuna sokuyor.`
    case 'capture':
      return `${cap(action)} kârlı bir takas yapıyor.`
    case 'gives-check':
      return `${cap(action)} şah çekerek baskıyı eline alıyor.`
    case 'develops':
      return `${cap(action)} başlangıç karesindeki taşını merkeze doğru oyuna sokuyor.`
    case 'active-rook':
      return `${cap(action)} kaleni açık ${reason.file}-hattına çıkarıp aktif hale getiriyor.`
    case 'central-control':
      return `${cap(action)} merkezdeki ${reason.square} karesini kontrol altına alıyor.`
    case 'position':
      return reason.followUp
        ? `${cap(action)} ${trToSquare(move.to)} yerleşip devamında ${formatMoveBadge(reason.followUp, 'tr')} fikrini hazırlıyor.`
        : `${cap(action)} taş yerleşimini iyileştirip ${move.to} çevresindeki kareleri kontrol ediyor.`
  }
}

/** Explains why the user's game move was bad in concrete, PV-backed plain language. */
export function formatPlayedReason(coaching: MistakeCoaching, lang = getLanguage()): string {
  const { move, reason, enemyReply, pvOutcome } = coaching.played
  const playedText = formatPlayedSentence(move, lang)
  const detail = playedReasonDetail(reason, enemyReply, pvOutcome, coaching, lang)
  return detail ? `${playedText} ${detail}` : playedText
}

function formatPvLossSummary(
  enemyReply: MoveDetails | null,
  pvOutcome: PvOutcome | null,
  lang: 'tr' | 'en',
): string {
  if (!pvOutcome) return enemyReply ? formatEnemyReply(enemyReply, lang) : ''
  const loss = pvOutcome.netMaterialDelta < 0 ? Math.abs(pvOutcome.netMaterialDelta) : 0

  if (lang === 'en') {
    if (pvOutcome.fleeingPiece && pvOutcome.lostPiece) {
      const f = pvOutcome.fleeingPiece
      return `${enemyReply ? `After ${enemyReply.san}, ` : ''}your ${EN_PIECES[f.piece]} on ${f.from} has to flee to ${f.to} and ${enSquarePiece(pvOutcome.lostPiece, 'your')} falls (-${loss}).`
    }
    if (loss > 0 && pvOutcome.lostPiece) {
      return `${enemyReply ? `After ${enemyReply.san}, ` : ''}${enSquarePiece(pvOutcome.lostPiece, 'your')} drops (-${loss} material).`
    }
    if (pvOutcome.fleeingPiece) {
      const f = pvOutcome.fleeingPiece
      return `${enemyReply ? `${enemyReply.san} forces ` : 'Forces '}your ${EN_PIECES[f.piece]} on ${f.from} to retreat to ${f.to}.`
    }
    if (pvOutcome.attackedTarget) {
      return `${enemyReply ? `Opponent plays ${enemyReply.san}, attacking ` : 'Attacks '}${enSquarePiece(pvOutcome.attackedTarget, 'your')}.`
    }
    return enemyReply ? formatEnemyReply(enemyReply, 'en') : ''
  }

  if (pvOutcome.fleeingPiece && pvOutcome.lostPiece) {
    const f = pvOutcome.fleeingPiece
    return `${enemyReply ? `Rakibin ${enemyReply.san} hamlesiyle ` : ''}${trAtSquare(f.from)} ${TR_PIECES[f.piece].myNom} ${trToSquare(f.to)} kaçmak zorunda kalıyor ve ${trSquarePiece(pvOutcome.lostPiece, 'myNom')} düşüyor (-${loss} puan).`
  }
  if (loss > 0 && pvOutcome.lostPiece) {
    return `${enemyReply ? `Rakibin ${enemyReply.san} devamında ` : ''}${trSquarePiece(pvOutcome.lostPiece, 'myNom')} düşüyor (-${loss} puan materyal kaybı).`
  }
  if (pvOutcome.fleeingPiece) {
    const f = pvOutcome.fleeingPiece
    return `${enemyReply ? `Rakibin ${enemyReply.san} hamlesiyle ` : ''}${trAtSquare(f.from)} ${TR_PIECES[f.piece].myNom} ${trToSquare(f.to)} kaçmak zorunda kalıyor.`
  }
  if (pvOutcome.attackedTarget) {
    return `${enemyReply ? `Rakip ${enemyReply.san} ile ` : 'Rakip '}${trSquarePiece(pvOutcome.attackedTarget, 'myDat')} saldırıyor.`
  }
  return enemyReply ? formatEnemyReply(enemyReply, 'tr') : ''
}

function playedReasonDetail(
  reason: PlayedReason,
  enemyReply: MoveDetails | null,
  pvOutcome: PvOutcome | null,
  coaching: MistakeCoaching,
  lang: 'tr' | 'en',
): string {
  const loss =
    pvOutcome && pvOutcome.netMaterialDelta < 0 ? Math.abs(pvOutcome.netMaterialDelta) : 0
  const lossTag = loss > 0 ? (lang === 'tr' ? ` (-${loss} puan)` : ` (-${loss})`) : ''

  if (lang === 'en') {
    switch (reason.kind) {
      case 'walked-into-mate':
        return enemyReply
          ? `This allows ${enemyReply.san} with a forced checkmate.`
          : 'This allows the opponent a forced checkmate.'
      case 'hanging-piece':
        if (reason.threat) {
          const base = formatThreatSentence(reason.threat, 'own', 'en')
          return loss > reason.threat.gain ? `${base} Total loss in the line: -${loss}.` : base
        }
        return formatPvLossSummary(enemyReply, pvOutcome, 'en')
      case 'allowed-fork': {
        const tactic = pvOutcome?.tactic?.kind === 'fork' ? pvOutcome.tactic : null
        if (tactic) {
          const targets = joinList(
            tactic.targets.map((sp) => enSquarePiece(sp, 'your')),
            'en',
          )
          return `Allows ${enemyReply ? `${enemyReply.san}, ` : ''}forking ${targets} at once${lossTag}.`
        }
        return enemyReply
          ? `It walks into a fork: ${formatEnemyReply(enemyReply, 'en')}`
          : 'It allows the opponent to fork two of your pieces.'
      }
      case 'allowed-pin': {
        const tactic = pvOutcome?.tactic?.kind === 'pin' ? pvOutcome.tactic : null
        if (tactic) {
          return `Allows ${enemyReply ? `${enemyReply.san}, ` : ''}pinning ${enSquarePiece(tactic.front, 'your')} to ${enSquarePiece(tactic.back, 'your')}${lossTag}.`
        }
        return enemyReply
          ? `It walks into a pin: ${formatEnemyReply(enemyReply, 'en')}`
          : 'It lets the opponent pin one of your pieces.'
      }
      case 'allowed-skewer': {
        const tactic = pvOutcome?.tactic?.kind === 'skewer' ? pvOutcome.tactic : null
        if (tactic) {
          return `Allows ${enemyReply ? `${enemyReply.san}, ` : ''}skewering ${enSquarePiece(tactic.front, 'your')} to win ${enSquarePiece(tactic.back, 'your')}${lossTag}.`
        }
        return enemyReply
          ? `It walks into a skewer: ${formatEnemyReply(enemyReply, 'en')}`
          : 'It lets the opponent skewer your pieces.'
      }
      case 'allowed-discovered-attack': {
        const tactic = pvOutcome?.tactic?.kind === 'discovered-attack' ? pvOutcome.tactic : null
        if (tactic?.target) {
          return `Allows ${enemyReply ? `${enemyReply.san}, ` : ''}a ${tactic.doubleCheck ? 'double check' : 'discovered attack'} on ${enSquarePiece(tactic.target, 'your')}${lossTag}.`
        }
        return enemyReply
          ? `It allows a discovered attack / double check: ${formatEnemyReply(enemyReply, 'en')}`
          : 'It lets the opponent uncover a dangerous discovered attack.'
      }
      case 'overloaded-piece':
        return enemyReply
          ? `One of your defenders is overloaded with two duties at once: ${enemyReply.san} breaks it${lossTag}.`
          : 'One of your defenders is overloaded trying to protect two targets at once.'
      case 'missed-free-piece':
        return `You missed the opponent’s free ${EN_PIECES[reason.targetPiece]} on ${reason.targetSquare}.`
      case 'missed-tactic': {
        const bestWon = coaching.best.pvOutcome?.wonPiece
        const bestGain = coaching.best.pvOutcome?.netMaterialDelta ?? 0
        if (bestGain > 0) {
          return `You missed the tactical sequence starting with ${coaching.best.move.san} that wins ${bestWon ? enSquarePiece(bestWon, 'the') : 'material'} (+${bestGain}).`
        }
        return 'You missed a tactical sequence here that wins material.'
      }
      case 'missed-mate':
        return 'You had a forced checkmate here but missed it.'
      case 'blew-winning': {
        const detail = formatPvLossSummary(enemyReply, pvOutcome, 'en')
        return detail
          ? `This throws away a winning lead: ${detail}`
          : 'This throws away a winning advantage.'
      }
      case 'time-pressure': {
        const detail = formatPvLossSummary(enemyReply, pvOutcome, 'en')
        return detail
          ? `Low on time — ${detail}`
          : 'The clock was low and this gave away the advantage.'
      }
      case 'general':
        return formatPvLossSummary(enemyReply, pvOutcome, 'en')
    }
  }

  switch (reason.kind) {
    case 'walked-into-mate':
      return enemyReply
        ? `Bu hamle rakibe ${enemyReply.san} ile zorunlu mat yolu açıyor.`
        : 'Bu hamle rakibe zorunlu mat yolu açıyor.'
    case 'hanging-piece':
      if (reason.threat) {
        const base = formatThreatSentence(reason.threat, 'own', 'tr')
        return loss > reason.threat.gain
          ? `${base} Devamında toplam ${loss} puan kayıp oluşuyor.`
          : base
      }
      return formatPvLossSummary(enemyReply, pvOutcome, 'tr')
    case 'allowed-fork': {
      const tactic = pvOutcome?.tactic?.kind === 'fork' ? pvOutcome.tactic : null
      if (tactic) {
        const targets = joinList(
          tactic.targets.map((sp) => trSquarePiece(sp, 'myNom')),
          'tr',
        )
        return `Rakibin ${enemyReply ? `${enemyReply.san} hamlesiyle ` : ''}${targets} aynı anda çatala düşüyor${lossTag}.`
      }
      return enemyReply
        ? `İki taşını birden hedefleyen bir çatala izin veriyor: ${formatEnemyReply(enemyReply, 'tr')}`
        : 'Rakibe iki taşını birden tehdit eden bir çatal fırsatı veriyor.'
    }
    case 'allowed-pin': {
      const tactic = pvOutcome?.tactic?.kind === 'pin' ? pvOutcome.tactic : null
      if (tactic) {
        return `Rakibin ${enemyReply ? `${enemyReply.san} hamlesi ` : ''}${trSquarePiece(tactic.front, 'myAcc')} arkadaki ${trSquarePiece(tactic.back, 'myDat')} açmaza alıyor${lossTag}.`
      }
      return enemyReply
        ? `Taşının açmaza düşmesine izin veriyor: ${formatEnemyReply(enemyReply, 'tr')}`
        : 'Rakibin taşını açmaza almasına izin veriyor.'
    }
    case 'allowed-skewer': {
      const tactic = pvOutcome?.tactic?.kind === 'skewer' ? pvOutcome.tactic : null
      if (tactic) {
        return `Rakibin ${enemyReply ? `${enemyReply.san} hamlesi ` : ''}${trSquarePiece(tactic.front, 'myAcc')} şişe alıp arkasındaki ${trSquarePiece(tactic.back, 'myAcc')} düşürüyor${lossTag}.`
      }
      return enemyReply
        ? `Şişe düşmeye izin veriyor: ${formatEnemyReply(enemyReply, 'tr')}`
        : 'Rakibe şiş taktiği fırsatı veriyor.'
    }
    case 'allowed-discovered-attack': {
      const tactic = pvOutcome?.tactic?.kind === 'discovered-attack' ? pvOutcome.tactic : null
      if (tactic?.target) {
        return `Rakibin ${enemyReply ? `${enemyReply.san} hamlesi ` : ''}${trSquarePiece(tactic.target, 'myDat')} ${tactic.doubleCheck ? 'çifte şah' : 'keşif saldırısı'} açıyor${lossTag}.`
      }
      return enemyReply
        ? `Rakibin keşif saldırısına / çifte şaha açık kalıyor: ${formatEnemyReply(enemyReply, 'tr')}`
        : 'Rakibe arkadaki taşının önünü açan bir keşif saldırısı fırsatı veriyor.'
    }
    case 'overloaded-piece':
      return enemyReply
        ? `Bir taşın aynı anda iki yeri birden korumaya çalışıp aşırı yükleniyor; rakip ${enemyReply.san} ile bunu kırıyor${lossTag}.`
        : 'Bir savunma taşın aynı anda iki görevi birden üstlenip aşırı yük altında kalıyor.'
    case 'missed-free-piece':
      return `Rakibin ${trAtSquare(reason.targetSquare)} bedava ${TR_PIECES[reason.targetPiece].theirNom} kaçtı.`
    case 'missed-tactic': {
      const bestWon = coaching.best.pvOutcome?.wonPiece
      const bestGain = coaching.best.pvOutcome?.netMaterialDelta ?? 0
      if (bestGain > 0) {
        return `Burada ${coaching.best.move.san} ile devamında ${bestWon ? `${trSquarePiece(bestWon, 'theirAcc')} ` : 'taş '}kazandıran (+${bestGain} puan) taktik fırsatını kaçırdın.`
      }
      return 'Burada devamında taş kazandıran bir taktik fırsatını kaçırdın.'
    }
    case 'missed-mate':
      return 'Burada zorunlu matın vardı ama kaçırdın.'
    case 'blew-winning': {
      const detail = formatPvLossSummary(enemyReply, pvOutcome, 'tr')
      return detail
        ? `Kazanılmış üstünlüğü elden bırakıyor: ${detail}`
        : 'Kazanılmış üstünlüğü elden bırakıyor.'
    }
    case 'time-pressure': {
      const detail = formatPvLossSummary(enemyReply, pvOutcome, 'tr')
      return detail ? `Süre azalmıştı — ${detail}` : 'Süre azaldığı için avantajı kaybettin.'
    }
    case 'general':
      return formatPvLossSummary(enemyReply, pvOutcome, 'tr')
  }
}

/** Returns the coaching thinking tip for a motif/situation from i18n. */
export function formatCoachTip(coaching: MistakeCoaching): string {
  return t(`coach.tip.${coaching.tip}`)
}

/** "Taşlar eşit" / "2 puan öndesin" / "1 puan geridesin" for a material balance. */
export function formatBalance(balance: number, lang = getLanguage()): string {
  if (balance === 0) return lang === 'tr' ? 'taşlar eşit' : 'material is level'
  if (lang === 'tr') return balance > 0 ? `${balance} puan öndesin` : `${-balance} puan geridesin`
  return balance > 0 ? `you are ${balance} up` : `you are ${-balance} down`
}

function tradeOutcome(start: number, end: number, lang: 'tr' | 'en'): string {
  const gained = end - start
  if (lang === 'tr') {
    return gained > 0
      ? `Sonuçta ${gained} puan kazanıyorsun: ${formatBalance(end, 'tr')}.`
      : `Sonuçta ${formatBalance(end, 'tr')}.`
  }
  return gained > 0
    ? `In the end you gain ${gained}: ${formatBalance(end, 'en')}.`
    : `In the end ${formatBalance(end, 'en')}.`
}

const TR_TRADED: Record<PieceSymbol, string> = {
  q: 'vezirler',
  r: 'kaleler',
  b: 'filler',
  n: 'atlar',
  p: 'piyonlar',
  k: 'şahlar',
}
const EN_TRADED: Record<PieceSymbol, string> = {
  q: 'queens',
  r: 'rooks',
  b: 'bishops',
  n: 'knights',
  p: 'pawns',
  k: 'kings',
}

export interface ComparisonText {
  /** Material at the end of each line, e.g. "taşlar eşit" / "1 puan geridesin". */
  bestResult: string
  playedResult: string
  /** Concrete reasons the other line is worse, in the order they happen. */
  reasons: string[]
}

/**
 * Plain-language comparison of the best line and the played line: what both share,
 * which opponent move starts the trouble, and what is left broken at the end.
 */
export function formatLineComparison(
  comparison: LineComparison,
  lang = getLanguage(),
): ComparisonText {
  const reasons: string[] = []
  const tr = lang === 'tr'
  if (comparison.sharedTrade) {
    reasons.push(
      tr
        ? `İki yolda da ${TR_TRADED[comparison.sharedTrade]} değişiyor; fark sonrasında çıkıyor.`
        : `The ${EN_TRADED[comparison.sharedTrade]} come off in both lines; the difference comes after.`,
    )
  }
  const attack = comparison.playedDoubleAttack
  if (attack) {
    const targets = attack.targets.slice(0, 3)
    const list = tr
      ? joinList(
          targets.map((sp) => (sp.piece === 'k' ? 'şahına' : trSquarePiece(sp, 'myDat'))),
          'tr',
        )
      : joinList(
          targets.map((sp) => enSquarePiece(sp, 'your')),
          'en',
        )
    reasons.push(
      tr
        ? `Kilit hamle ${formatMoveBadge(attack.move, 'tr')} (${attack.move.san}): rakip aynı anda ${list} saldırıyor ve hepsini koruyamazsın.`
        : `The key move is ${formatMoveBadge(attack.move, 'en')} (${attack.move.san}): it attacks ${list} at once and you cannot cover them all.`,
    )
  }
  const loss = comparison.playedLoss
  if (loss && (!attack || loss.index !== attack.index)) {
    const taker = formatMoveBadge(loss.move, lang)
    reasons.push(
      tr
        ? attack
          ? `Ardından ${taker} (${loss.move.san}) ile ${trSquarePiece(loss.piece, 'myAcc')} alıyor.`
          : `Rakip ${taker} (${loss.move.san}) ile ${trSquarePiece(loss.piece, 'myAcc')} alıyor ve sen karşılığını alamıyorsun.`
        : attack
          ? `Then ${taker} (${loss.move.san}) takes ${enSquarePiece(loss.piece, 'your')}.`
          : `The opponent takes ${enSquarePiece(loss.piece, 'your')} with ${taker} (${loss.move.san}) and you get nothing back.`,
    )
  }
  const { doubledFiles, kingShieldOpened } = comparison.structure
  if (kingShieldOpened) {
    reasons.push(
      tr
        ? 'Şahının önündeki piyon duvarı bozuluyor; şahın açıkta kalıyor.'
        : 'The pawn wall in front of your king is broken, so your king is exposed.',
    )
  }
  if (doubledFiles.length > 0) {
    const files = joinList(doubledFiles, lang)
    reasons.push(
      tr
        ? `${files} hattında çift piyonun oluşuyor: üst üste duran piyonlar birbirini koruyamaz, kolay hedef olur.`
        : `You get doubled pawns on the ${files}-file: stacked pawns cannot protect each other and become targets.`,
    )
  }
  if (reasons.length === (comparison.sharedTrade ? 1 : 0) && comparison.materialGap > 0) {
    reasons.push(
      tr
        ? `Bu yolda ${comparison.materialGap} puan daha az taşla kalıyorsun.`
        : `This line leaves you ${comparison.materialGap} points of material worse off.`,
    )
  }
  // A shared trade alone explains nothing.
  const concrete = comparison.sharedTrade ? reasons.length > 1 : reasons.length > 0
  return {
    bestResult: formatBalance(comparison.best.endBalance, lang),
    playedResult: formatBalance(comparison.played.endBalance, lang),
    reasons: concrete ? reasons : [],
  }
}

function cap(text: string): string {
  return text ? text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1) : text
}

const TR_THEIR_GEN: Record<PieceSymbol, string> = {
  p: 'piyonunun',
  n: 'atının',
  b: 'filinin',
  r: 'kalesinin',
  q: 'vezirinin',
  k: 'şahının',
}

export interface ErrorPatternText {
  /** "Bu hatayı 6 kez yaptın" */
  title: string
  /** What the mistake is, in one sentence. */
  detail: string
  /** When it tends to happen, or how recent it is; may be empty. */
  note: string
}

/** "You made this mistake N times" plus a one-line description of the repeating mistake. */
export function formatErrorPattern(pattern: ErrorPattern, lang = getLanguage()): ErrorPatternText {
  const { motif, piece, taker } = pattern.signature
  const label = motif ? t(`motif.${motif}`) : ''
  const losing = ['allowed-fork', 'allowed-pin', 'allowed-skewer', 'overloaded-piece']
  const missed = ['missed-fork', 'missed-pin', 'missed-skewer']
  let detail: string
  if (lang === 'tr') {
    if (motif === 'hanging-piece' && piece && taker) {
      detail = `${cap(TR_PIECES[piece].myAcc)} rakibin ${TR_THEIR_GEN[taker]} alabileceği yerde bırakıyorsun.`
    } else if (motif === 'hanging-piece') {
      detail = piece
        ? `Hamlenden sonra rakip birkaç hamlede ${TR_PIECES[piece].myAcc} alıyor.`
        : 'Taşlarını korumasız bırakıyorsun.'
    } else if (motif && losing.includes(motif) && piece) {
      detail = `${label}: sonunda ${TR_PIECES[piece].myNom} gidiyor.`
    } else if (motif === 'missed-free-piece' && piece) {
      detail = `Rakibin karşılıksız alınabilecek ${TR_PIECES[piece].theirAcc} almıyorsun.`
    } else if (motif && missed.includes(motif) && piece) {
      detail = `${label}: rakibin ${TR_PIECES[piece].theirAcc} kazanabilirdin.`
    } else {
      detail = `${label}.`
    }
  } else {
    const name = piece ? EN_PIECES[piece] : null
    if (motif === 'hanging-piece' && name && taker) {
      detail = `You leave your ${name} where the opponent's ${EN_PIECES[taker]} can take it.`
    } else if (motif === 'hanging-piece') {
      detail = name
        ? `After your move the opponent wins your ${name} within a few moves.`
        : 'You leave pieces undefended.'
    } else if (motif && losing.includes(motif) && name) {
      detail = `${label}: in the end your ${name} falls.`
    } else if (motif === 'missed-free-piece' && name) {
      detail = `You don't take the opponent's ${name} when it is free.`
    } else if (motif && missed.includes(motif) && name) {
      detail = `${label}: you could have won the opponent's ${name}.`
    } else {
      detail = `${label}.`
    }
  }
  const notes: string[] = []
  const trigger = pattern.mainTrigger?.trigger
  if (trigger === 'after-check') {
    notes.push(
      lang === 'tr'
        ? 'Çoğu, rakip şah çektikten hemen sonra oluyor.'
        : 'Most of them come right after a check.',
    )
  } else if (trigger === 'time-pressure') {
    notes.push(
      lang === 'tr' ? 'Çoğu, süren azalınca oluyor.' : 'Most of them come when your clock is low.',
    )
  }
  if (pattern.lastWeek > 0) {
    notes.push(
      lang === 'tr'
        ? `Son 7 günde ${pattern.lastWeek} kez.`
        : `${pattern.lastWeek} in the last 7 days.`,
    )
  }
  return {
    title:
      lang === 'tr'
        ? `Bu hatayı ${pattern.count} kez yaptın`
        : `You made this mistake ${pattern.count} times`,
    detail,
    note: notes.join(' '),
  }
}
