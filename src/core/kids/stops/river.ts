import type { Square } from 'chess.js'
import { place, type Placement } from '../board'
import type { KidStop, MoveBoard, TapBoard } from '../types'

const moves = (board: Placement, ...good: string[]): MoveBoard => ({ board, good })

/** The piece on `asleep` cannot help itself. */
const sleeping = (asleep: Square, board: Placement, ...good: string[]): MoveBoard => ({
  board,
  good,
  asleep: [asleep],
})

/** "Whom can this piece take?": every piece of the other side is an option. */
function sees(
  viewer: Square,
  board: Placement,
  answers: readonly Square[],
  show = false,
): TapBoard {
  const side = board[viewer]![0]
  return {
    board,
    options: (Object.keys(board) as Square[]).filter((square) => board[square]![0] !== side),
    answers,
    viewers: [viewer],
    ...(show ? { show: answers.map((answer) => viewer + answer) } : {}),
  }
}

const whoSeesWhom: KidStop = {
  id: 'who-sees-whom',
  watch: [
    { say: 'kids.watch.sees', board: place('Rd2', 'Nd6 Pb4'), marks: ['d6'], ms: 2600 },
    { say: 'kids.watch.sees', move: ['d2', 'd6'], ms: 2200 },
    {
      say: 'kids.watch.behind',
      board: place('Bc1', 'Nf4 Rh6'),
      marks: ['f4'],
      ms: 3200,
    },
    {
      say: 'kids.watch.lynxSees',
      board: place('Pe5 Nb1', 'Rh5'),
      marks: ['e5'],
      ms: 2800,
    },
    { say: 'kids.watch.lynxSees', move: ['h5', 'e5'], ms: 2200 },
  ],
  explore: { board: place('Rd1 Bf1 Ng1', 'Rd7 Pa6 Ne5 Bh3'), lights: ['d7', 'a6', 'e5', 'h3'] },
  tasks: [
    {
      kind: 'tap',
      id: '5.1',
      say: 'kids.task.rookSees',
      praise: 'kids.praise.sees',
      wrong: 'kids.wrong.cannotReach',
      sight: true,
      boards: [
        sees('d1', place('Rd1', 'Nd6 Pa4 Bg5 Rh3'), ['d6'], true),
        sees('a4', place('Ra4', 'Bf4 Pb5 Nc6 Rh5'), ['f4'], true),
      ],
    },
    {
      kind: 'tap',
      id: '5.2',
      say: 'kids.task.bishopSees',
      praise: 'kids.praise.sees',
      wrong: 'kids.wrong.cannotReach',
      sight: true,
      boards: [
        sees('c1', place('Bc1', 'Nf4 Rh6 Pb3 Bc5'), ['f4'], true),
        sees('g2', place('Bg2', 'Pd5 Rb7 Ng5 Bc2'), ['d5'], true),
      ],
    },
    {
      kind: 'tap',
      id: '5.3',
      say: 'kids.task.lynxRookSees',
      praise: 'kids.praise.lynxEyes',
      wrong: 'kids.wrong.cannotReach',
      sight: true,
      boards: [
        sees('h5', place('Pe5 Bb5 Nh2 Qg4', 'Rh5 Ph4'), ['e5']),
        sees('a6', place('Bd6 Ng6 Pa2 Pb5', 'Ra6 Pa4'), ['d6']),
      ],
    },
    {
      kind: 'tap',
      id: '5.4',
      say: 'kids.task.lynxKnightSees',
      praise: 'kids.praise.foundBoth',
      wrong: 'kids.wrong.cannotReach',
      sight: true,
      boards: [
        sees('d5', place('Pc3 Bf4 Rd3 Ne4 Pb5', 'Nd5'), ['c3', 'f4']),
        sees('e6', place('Rd4 Pg5 Bd5 Ne4 Pf5', 'Ne6'), ['d4', 'g5']),
      ],
    },
    {
      kind: 'tap',
      id: '5.5',
      say: 'kids.task.lynxPawnSees',
      praise: 'kids.praise.lynxEyes',
      wrong: 'kids.no.p',
      sight: true,
      boards: [
        sees('e5', place('Nd4 Re4 Pf5 Bd6', 'Pe5'), ['d4']),
        sees('c5', place('Rb4 Pc4 Nd5 Bb6', 'Pc5'), ['b4']),
      ],
    },
    {
      kind: 'tap',
      id: '5.6',
      say: 'kids.task.lynxSees',
      praise: 'kids.praise.lynxEyes',
      wrong: 'kids.wrong.cannotReach',
      sight: true,
      boards: [
        {
          board: place('Ne4 Pa2 Bd3', 'Bb7 Ra8 Pa5'),
          options: ['e4', 'a2', 'd3'],
          answers: ['e4'],
          viewers: ['b7', 'a8', 'a5'],
        },
        {
          board: place('Bf3 Ne2 Pc2', 'Rf8 Ba6 Pc4'),
          options: ['f3', 'e2', 'c2'],
          answers: ['f3'],
          viewers: ['f8', 'a6', 'c4'],
        },
      ],
    },
    {
      kind: 'reach',
      id: '5.7',
      say: 'kids.task.recallKnight',
      praise: 'kids.praise.planned',
      recall: true,
      changes: true,
      limit: 2,
      boards: [
        { board: place('Ne2'), from: 'e2', goals: ['e4'] },
        { board: place('Nc4'), from: 'c4', goals: ['d5'] },
        { board: place('Nb3'), from: 'b3', goals: ['f3'] },
      ],
    },
  ],
  quiz: ['5.2', '5.4', '5.6'],
  done: 'kids.done.who-sees-whom',
}

const freeOrTrap: KidStop = {
  id: 'free-or-trap',
  cover: place('Rd4', 'Nh4 Pg5'),
  watch: [
    { say: 'kids.watch.trap', board: place('Rd4', 'Nh4 Pg5'), move: ['d4', 'h4'], ms: 3000 },
    { say: 'kids.watch.trapShut', move: ['g5', 'h4'], ms: 3000 },
    { say: 'kids.watch.free', board: place('Rd4', 'Nh4 Pb5'), marks: [], ms: 1400 },
    { say: 'kids.watch.free', move: ['d4', 'h4'], ms: 3000 },
  ],
  tasks: [
    {
      kind: 'move',
      aim: 'take',
      id: '6.1',
      say: 'kids.task.takeFree',
      praise: 'kids.praise.free',
      boards: [
        moves(place('Re4', 'Pe7 Bf8 Nb4 Pa5 Bh4'), 'e4h4'),
        moves(place('Rb5', 'Pa5 Pg6 Ng5 Na4 Bb6'), 'b5g5'),
      ],
    },
    {
      kind: 'move',
      aim: 'take',
      id: '6.2',
      say: 'kids.task.takeFree',
      praise: 'kids.praise.free',
      boards: [
        moves(place('Qd4', 'Nd7 Rd8 Nh4 Pg5 Na7'), 'd4a7'),
        moves(place('Qa4', 'Nd7 Bh4 Pa7 Rc7 Nf6'), 'a4h4'),
      ],
    },
    {
      kind: 'move',
      aim: 'take',
      id: '6.3',
      say: 'kids.task.takeFree',
      praise: 'kids.praise.free',
      boards: [
        moves(place('Qd1', 'Pd6 Pc7 Ng4 Pa4 Bc8'), 'd1a4'),
        moves(place('Qb4', 'Pc7 Pg4 Bd7 Pb5 Nf8'), 'b4f8'),
      ],
    },
    {
      // One guard only seems to be there: something stands in its way.
      kind: 'move',
      aim: 'take',
      id: '6.4',
      say: 'kids.task.takeFree',
      praise: 'kids.praise.guardSeen',
      boards: [
        moves(place('Rd3', 'Nd7 Rd8 Ba3 Qf8 Pc5 Pc6 Ph3 Pg4'), 'd3a3'),
        moves(place('Rd3', 'Nd7 Rd8 Pc5 Ph3 Bc8 Pb5 Pb3 Qb2'), 'd3h3'),
      ],
    },
    {
      kind: 'move',
      aim: 'take',
      id: '6.5',
      say: 'kids.task.takeFree',
      praise: 'kids.praise.guardSeen',
      boards: [
        moves(place('Qc3 Rf1', 'Pf7 Ng5 Nc7 Rc8 Ng7 Bf8 Pa5'), 'c3a5'),
        moves(place('Qc3 Rg4', 'Ng5 Nc7 Rg7 Pa5 Ph7 Bd8 Ra7'), 'c3g7'),
      ],
    },
    {
      kind: 'move',
      aim: 'take',
      id: '6.6',
      say: 'kids.task.takeFree',
      praise: 'kids.praise.guardSeen',
      boards: [
        moves(place('Qd2 Ne4', 'Pd6 Pc7 Na5 Pb6 Bg3'), 'e4g3'),
        moves(place('Qd2 Ne4', 'Pd6 Pc7 Qa5 Nf6 Pa7 Pg7'), 'd2a5'),
      ],
    },
    {
      kind: 'tap',
      id: '6.7',
      say: 'kids.task.recallUnguarded',
      praise: 'kids.praise.guardSeen',
      wrong: 'kids.wrong.guarded',
      recall: true,
      sight: true,
      boards: [
        {
          board: place('Bb7 Nf3 Pa5 Pd2 Pc4 Ra4 Ra1', 'Rb3 Bf4 Pf6'),
          options: ['b7', 'f3', 'd2'],
          answers: ['b7'],
          viewers: ['b3', 'f4'],
        },
        {
          board: place('Ne5 Pb4 Pa3 Bd3 Pc2 Rb3', 'Re8 Bb5 Nc6'),
          options: ['e5', 'b4', 'd3'],
          answers: ['e5'],
          viewers: ['e8', 'b5', 'c6'],
        },
      ],
    },
  ],
  quiz: ['6.2', '6.4', '6.6'],
  done: 'kids.done.free-or-trap',
}

const runOrTake: KidStop = {
  id: 'run-or-take',
  cover: place('Nd4', 'Pe5'),
  watch: [
    { say: 'kids.watch.danger', board: place('Nd4', 'Pe5'), marks: ['d4'], ms: 2600 },
    { say: 'kids.watch.run', move: ['d4', 'f3'], ms: 2800 },
    { say: 'kids.watch.danger', board: place('Nd4 Ra6', 'Bb6'), marks: ['d4'], ms: 2000 },
    { say: 'kids.watch.takeIt', move: ['a6', 'b6'], ms: 3000 },
  ],
  tasks: [
    {
      kind: 'move',
      aim: 'save',
      id: '7.1',
      say: 'kids.task.knightRuns',
      praise: 'kids.praise.ran',
      boards: [
        moves(place('Nd4', 'Pc5 Pb3 Bc4 Rg5'), 'd4c6', 'd4f3'),
        moves(place('Ne3', 'Pf5 Pa5 Ba8 Qc5'), 'e3f1', 'e3d1'),
      ],
    },
    {
      kind: 'move',
      aim: 'save',
      id: '7.2',
      say: 'kids.task.rookTakesAttacker',
      praise: 'kids.praise.tookAttacker',
      boards: [
        moves(place('Rg6', 'Rg2 Ne2 Ba4 Pg7 Pf6'), 'g6g2'),
        moves(place('Ra4', 'Pf6 Qa6 Bc5 Nd2 Pb4'), 'a4a6'),
      ],
    },
    {
      kind: 'move',
      aim: 'save',
      id: '7.3',
      say: 'kids.task.knightRuns',
      praise: 'kids.praise.ran',
      boards: [
        moves(place('Nd2', 'Pe5 Pa4 Bd3 Rb2'), 'd2f3'),
        moves(place('Nb4', 'Pe5 Pc5 Rh8 Qc4'), 'b4c6'),
      ],
    },
    {
      kind: 'move',
      aim: 'save',
      id: '7.4',
      say: 'kids.task.friendTakes',
      praise: 'kids.praise.friend',
      boards: [
        sleeping('e5', place('Ne5 Bb5 Pc2', 'Re8 Pg7 Pb7'), 'b5e8'),
        sleeping('a4', place('Na4 Pc2 Ba3', 'Nc5 Pf6 Pe3'), 'a3c5'),
      ],
    },
    {
      kind: 'move',
      aim: 'save',
      id: '7.5',
      say: 'kids.task.bishopRuns',
      praise: 'kids.praise.ran',
      boards: [
        moves(place('Bb5 Pc3', 'Pa6 Pf5 Re4 Nc5'), 'b5c6', 'b5f1'),
        moves(place('Bb5 Pa5', 'Ne4 Rc5 Pf6 Pc6'), 'b5d3', 'b5a4'),
      ],
    },
    {
      kind: 'move',
      aim: 'take',
      id: '7.6',
      say: 'kids.task.recallFree',
      praise: 'kids.praise.free',
      recall: true,
      boards: [
        moves(place('Bd5 Pe3', 'Pb7 Pg7 Pf3 Rf7 Na5'), 'd5f7'),
        moves(place('Bd5 Pb4', 'Pb7 Na5 Pc4 Pe5 Ba8'), 'b4a5'),
      ],
    },
  ],
  quiz: ['7.2', '7.4', '7.5'],
  done: 'kids.done.run-or-take',
}

const guardOrBlock: KidStop = {
  id: 'guard-or-block',
  cover: place('Ne5 Ra1', 'Re8'),
  watch: [
    { say: 'kids.watch.asleep', board: place('Ne5 Ra1', 'Re8'), marks: ['e5'], ms: 2600 },
    { say: 'kids.watch.guard', move: ['a1', 'e1'], ms: 3200 },
    { say: 'kids.watch.asleep', board: place('Qe2 Bc1 Pf2', 'Re8'), marks: ['e2'], ms: 2200 },
    { say: 'kids.watch.block', move: ['c1', 'e3'], ms: 3200 },
  ],
  tasks: [
    {
      kind: 'move',
      aim: 'save',
      id: '8.1',
      say: 'kids.task.rookGuards',
      praise: 'kids.praise.guarded',
      boards: [
        sleeping('e5', place('Ne5 Ra1', 'Re8 Pb7 Pg6'), 'a1e1', 'a1a5'),
        sleeping('g4', place('Ng4 Rc1', 'Pf7 Qh5 Pa7'), 'c1g1', 'c1c4'),
      ],
    },
    {
      kind: 'move',
      aim: 'save',
      id: '8.2',
      say: 'kids.task.pawnGuards',
      praise: 'kids.praise.guarded',
      boards: [
        sleeping('d4', place('Bd4 Pc2 Pf2', 'Rd8 Pa6'), 'c2c3'),
        sleeping('h4', place('Pf2 Pg2 Bh4', 'Pe5 Qh8'), 'g2g3'),
      ],
    },
    {
      kind: 'move',
      aim: 'save',
      id: '8.3',
      say: 'kids.task.stepBetween',
      praise: 'kids.praise.blocked',
      boards: [
        sleeping('e2', place('Qe2 Bc1 Pb2 Pf2', 'Re8 Ph6'), 'c1e3'),
        sleeping('h4', place('Bc1 Pf2 Qh4 Pb3', 'Ph7 Qd8'), 'c1g5'),
      ],
    },
    {
      // The way of a knight cannot be blocked.
      kind: 'move',
      aim: 'save',
      id: '8.4',
      say: 'kids.task.guardFromKnight',
      praise: 'kids.praise.guarded',
      boards: [
        sleeping('c4', place('Bc4 Pb2 Pd2', 'Ne5 Pf6'), 'b2b3', 'd2d3'),
        sleeping('b5', place('Pb2 Bb5 Pc2', 'Ph7 Nc7'), 'c2c4'),
      ],
    },
    {
      kind: 'move',
      aim: 'save',
      id: '8.5',
      say: 'kids.task.closeTheWay',
      praise: 'kids.praise.blocked',
      boards: [
        sleeping('d1', place('Qd1 Pf2 Pg2 Ra1', 'Bg4 Ph5 Pa7'), 'f2f3'),
        sleeping('e2', place('Pg2 Ra1 Pd2 Qe2', 'Ph5 Pf6 Bb5'), 'd2d3'),
      ],
    },
    {
      // Taking the attacker is best; the other two ways are right as well.
      kind: 'move',
      aim: 'save',
      id: '8.6',
      say: 'kids.task.bestHelp',
      praise: 'kids.praise.friend',
      boards: [
        sleeping('e4', place('Ne4 Pd2 Rb1', 'Bb7 Pa6 Pg7'), 'b1b7', 'd2d3', 'b1e1', 'b1b4'),
        sleeping('e4', place('Ne4 Pc4 Rf3', 'Pb7 Pc5 Nf6'), 'f3f6', 'f3e3', 'f3f4'),
      ],
    },
    {
      kind: 'move',
      aim: 'save',
      id: '8.7',
      say: 'kids.task.recallSave',
      praise: 'kids.praise.saved',
      recall: true,
      boards: [
        moves(place('Nc4 Pa3', 'Be6 Pb6 Pd7 Rh8'), 'c4b6', 'c4d6', 'c4e5', 'c4d2', 'c4e3', 'c4b2'),
        moves(place('Nb6 Pc2', 'Pd7 Nh8 Pg7 Qb8'), 'b6d7', 'b6c4', 'b6d5', 'b6a4'),
      ],
    },
  ],
  quiz: ['8.2', '8.3', '8.5'],
  done: 'kids.done.guard-or-block',
}

const goodTrade: KidStop = {
  id: 'good-trade',
  values: true,
  cover: place('Pa3 Nb3 Bd3 Rf3 Qh3'),
  watch: [
    { say: 'kids.watch.values', board: place('Pa3 Nb3 Bd3 Rf3 Qh3'), ms: 4600 },
    { say: 'kids.watch.gives', board: place('Ne4', 'Rd6 Pc7'), move: ['e4', 'd6'], ms: 2800 },
    { say: 'kids.watch.gains', move: ['c7', 'd6'], ms: 3400 },
  ],
  tasks: [
    {
      kind: 'move',
      aim: 'take',
      id: '9.1',
      say: 'kids.task.takeBest',
      praise: 'kids.praise.best',
      boards: [
        moves(place('Qd4', 'Rd8 Ba4 Pg7 Nh4'), 'd4d8'),
        moves(place('Qd4', 'Ng7 Pd7 Pa4 Ph4'), 'd4g7'),
      ],
    },
    {
      kind: 'move',
      aim: 'take',
      id: '9.2',
      say: 'kids.task.takeBetter',
      praise: 'kids.praise.trade',
      boards: [
        moves(place('Qd3', 'Rd8 Be7 Nh3 Pa6 Pb7'), 'd3h3'),
        moves(place('Qa2', 'Pa6 Pb7 Qg6 Be2 Rg8'), 'a2e2'),
      ],
    },
    {
      kind: 'move',
      aim: 'take',
      id: '9.3',
      say: 'kids.task.takeGuarded',
      praise: 'kids.praise.trade',
      boards: [
        moves(place('Ne4', 'Pf6 Pg7 Rd6 Pc7 Bc5 Pb6'), 'e4d6'),
        moves(place('Ne4', 'Qf6 Pg7 Pd6 Pc7 Bc5 Pe7'), 'e4f6'),
      ],
    },
    {
      kind: 'move',
      aim: 'take',
      id: '9.4',
      say: 'kids.task.takeWithSmall',
      praise: 'kids.praise.small',
      boards: [
        moves(place('Qd1 Pe4', 'Nd5 Pc6 Pa4 Pb5'), 'e4d5'),
        moves(place('Rd1 Pc4 Bg2', 'Nd5 Pe6 Pf7'), 'c4d5'),
      ],
    },
    {
      kind: 'move',
      aim: 'take',
      id: '9.5',
      say: 'kids.task.takeBetter',
      praise: 'kids.praise.trade',
      boards: [
        moves(place('Bc1', 'Qg5 Ph6 Pa3'), 'c1g5'),
        moves(place('Be4', 'Pf3 Pe6 Rd5'), 'e4d5'),
      ],
    },
    {
      kind: 'move',
      aim: 'save',
      id: '9.6',
      say: 'kids.task.recallGuard',
      praise: 'kids.praise.guarded',
      recall: true,
      boards: [
        sleeping('d4', place('Nd4 Pb2 Pe2', 'Rd8 Pa7 Pg5'), 'e2e3'),
        sleeping('f5', place('Pb2 Pe2 Nf5', 'Pg7 Qg5 Pd7'), 'e2e4'),
      ],
    },
  ],
  quiz: ['9.2', '9.3', '9.5'],
  done: 'kids.done.good-trade',
}

/** Region 2, the river: take, but do not lose. */
export const RIVER: readonly KidStop[] = [
  whoSeesWhom,
  freeOrTrap,
  runOrTake,
  guardOrBlock,
  goodTrade,
]
