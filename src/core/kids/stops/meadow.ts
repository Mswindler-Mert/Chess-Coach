import type { Square } from 'chess.js'
import { place } from '../board'
import type { KidStop, TapBoard } from '../types'

/** One bishop and four lights, only one of which has its colour. */
const bishopLights = (
  from: Square,
  lights: readonly Square[],
  answer: Square,
  show: readonly string[],
): TapBoard => ({ board: place(`B${from}`), options: lights, lights, answers: [answer], show })

const rookBishop: KidStop = {
  id: 'rook-bishop',
  watch: [
    { say: 'kids.watch.rook', board: place('Rd2 Bb2 Pg2'), move: ['d2', 'd6'], ms: 2400 },
    { say: 'kids.watch.rook', move: ['d6', 'g6'], ms: 2000 },
    { say: 'kids.watch.bishop', move: ['b2', 'e5'], ms: 2600 },
    { say: 'kids.watch.blocked', move: ['g6', 'g3'], marks: ['g2'], ms: 2800 },
    {
      say: 'kids.watch.take',
      board: place('Rg3 Be5 Pg2', 'Nb8'),
      move: ['e5', 'b8'],
      ms: 3000,
    },
  ],
  explore: { board: place('Rd4 Bc1'), lights: ['d8', 'h4', 'f4', 'a3'] },
  tasks: [
    {
      kind: 'reach',
      id: '1.1',
      say: 'kids.task.rookToLight',
      praise: 'kids.praise.straight',
      limit: 1,
      boards: [{ board: place('Ra1'), from: 'a1', goals: ['a6'] }],
    },
    {
      kind: 'reach',
      id: '1.2',
      say: 'kids.task.bishopToLight',
      praise: 'kids.praise.diagonal',
      limit: 2,
      boards: [{ board: place('Bc1'), from: 'c1', goals: ['g1'] }],
    },
    {
      kind: 'tap',
      id: '1.3',
      say: 'kids.task.bishopWhichLight',
      praise: 'kids.praise.colour',
      wrong: 'kids.wrong.colour',
      boards: [
        bishopLights('f1', ['a8', 'h8', 'g3', 'd2'], 'a8', ['f1g2', 'g2a8']),
        bishopLights('c8', ['h1', 'a1', 'f8', 'b4'], 'h1', ['c8b7', 'b7h1']),
        bishopLights('f8', ['a1', 'a4', 'h7', 'd1'], 'a1', ['f8g7', 'g7a1']),
      ],
    },
    {
      kind: 'reach',
      id: '1.4',
      say: 'kids.task.rookAround',
      praise: 'kids.praise.around',
      limit: 3,
      boards: [{ board: place('Ra1 Pa3'), from: 'a1', goals: ['a5'] }],
    },
    {
      kind: 'capture',
      id: '1.5',
      say: 'kids.task.takeOne',
      praise: 'kids.praise.took',
      boards: [
        { board: place('Rd1 Bb1', 'Ng6 Pe7'), good: ['b1g6'] },
        { board: place('Ra4 Bf1', 'Nh4 Pd6'), good: ['a4h4'] },
        { board: place('Rh2 Bc1', 'Ng5 Pb6'), good: ['c1g5'] },
      ],
    },
  ],
  quiz: ['1.3', '1.4', '1.5'],
  done: 'kids.done.rook-bishop',
}

const queenKing: KidStop = {
  id: 'queen-king',
  watch: [
    { say: 'kids.watch.queenStraight', board: place('Qd1 Kg1'), move: ['d1', 'd5'], ms: 2800 },
    { say: 'kids.watch.queenDiagonal', move: ['d5', 'a8'], ms: 2800 },
    { say: 'kids.watch.king', move: ['g1', 'g2'], ms: 2400 },
    { say: 'kids.watch.king', move: ['g2', 'f3'], ms: 2000 },
    { say: 'kids.watch.king', move: ['f3', 'e3'], ms: 2000 },
  ],
  explore: { board: place('Qd1 Kg1'), lights: ['d7', 'a4', 'g2', 'h3'] },
  tasks: [
    {
      kind: 'reach',
      id: '2.1',
      say: 'kids.task.queenToLight',
      praise: 'kids.praise.queen',
      limit: 1,
      boards: [{ board: place('Qd1'), from: 'd1', goals: ['h5'] }],
    },
    {
      kind: 'reach',
      id: '2.2',
      say: 'kids.task.queenAround',
      praise: 'kids.praise.around',
      limit: 2,
      boards: [{ board: place('Qd1 Pd3'), from: 'd1', goals: ['d5'] }],
    },
    {
      kind: 'reach',
      id: '2.3',
      say: 'kids.task.kingToLight',
      praise: 'kids.praise.king',
      limit: 3,
      boards: [{ board: place('Ke1'), from: 'e1', goals: ['g4'] }],
    },
    {
      kind: 'capture',
      id: '2.4',
      say: 'kids.task.queenTakes',
      praise: 'kids.praise.took',
      boards: [
        { board: place('Qd1', 'Nf6 Pc7 Rg4'), good: ['d1g4'] },
        { board: place('Qe4', 'Bb7 Ng5 Pd6'), good: ['e4b7'] },
        { board: place('Qa5', 'Nh5 Rc6 Pd7'), good: ['a5h5'] },
      ],
    },
    {
      kind: 'tap',
      id: '2.5',
      say: 'kids.task.recallBishop',
      praise: 'kids.praise.colour',
      wrong: 'kids.wrong.colour',
      recall: true,
      boards: [
        bishopLights('c1', ['h8', 'h1', 'a8', 'd5'], 'h8', ['c1b2', 'b2h8']),
        bishopLights('f1', ['a1', 'a8', 'h8', 'd4'], 'a8', ['f1g2', 'g2a8']),
        bishopLights('c8', ['h1', 'a1', 'h8', 'e5'], 'h1', ['c8b7', 'b7h1']),
      ],
    },
  ],
  quiz: ['2.2', '2.3', '2.4'],
  done: 'kids.done.queen-king',
}

const knight: KidStop = {
  id: 'knight',
  watch: [
    { say: 'kids.watch.knight', board: place('Nd4'), move: ['d4', 'e6'], ms: 3000 },
    { say: 'kids.watch.knight', move: ['e6', 'c5'], ms: 2600 },
    {
      say: 'kids.watch.jump',
      board: place('Ng1 Pf2 Pg2 Ph2'),
      move: ['g1', 'f3'],
      marks: ['f2', 'g2'],
      ms: 3200,
    },
    { say: 'kids.watch.jumpOn', move: ['f3', 'e5'], ms: 2600 },
  ],
  explore: { board: place('Nd4'), lights: ['e6', 'f4', 'c3', 'b5'] },
  tasks: [
    {
      kind: 'reach',
      id: '3.1',
      say: 'kids.task.knightToLight',
      praise: 'kids.praise.knight',
      limit: 1,
      boards: [{ board: place('Ng1'), from: 'g1', goals: ['f3'] }],
    },
    {
      kind: 'reach',
      id: '3.2',
      say: 'kids.task.knightOverWall',
      praise: 'kids.praise.jumped',
      limit: 2,
      boards: [{ board: place('Nb1 Pa2 Pb2 Pc2 Pd2'), from: 'b1', goals: ['d5'] }],
    },
    {
      kind: 'capture',
      id: '3.3',
      say: 'kids.task.knightTakes',
      praise: 'kids.praise.took',
      boards: [
        { board: place('Ne4', 'Bf6 Pe6 Rc4'), good: ['e4f6'] },
        { board: place('Nc3', 'Pd5 Nc5 Be3'), good: ['c3d5'] },
        { board: place('Nf5', 'Rh4 Bf7 Nd5'), good: ['f5h4'] },
      ],
    },
    {
      kind: 'reach',
      id: '3.4',
      say: 'kids.task.knightTwoJumps',
      praise: 'kids.praise.planned',
      limit: 2,
      boards: [{ board: place('Ng1'), from: 'g1', goals: ['g3'] }],
    },
    {
      kind: 'reach',
      id: '3.5',
      say: 'kids.task.recallRook',
      praise: 'kids.praise.around',
      recall: true,
      limit: 3,
      boards: [{ board: place('Rh1 Ph3'), from: 'h1', goals: ['h6'] }],
    },
    {
      kind: 'reach',
      id: '3.6',
      say: 'kids.task.knightTakesTwo',
      praise: 'kids.praise.tookTwo',
      limit: 2,
      boards: [{ board: place('Ng1', 'Pf3 Be5'), from: 'g1', goals: ['f3', 'e5'] }],
    },
    {
      kind: 'reach',
      id: '3.7',
      say: 'kids.task.knightNear',
      praise: 'kids.praise.planned',
      limit: 3,
      boards: [{ board: place('Ng1'), from: 'g1', goals: ['g4'] }],
    },
  ],
  quiz: ['3.2', '3.3', '3.7'],
  done: 'kids.done.knight',
}

const pawn: KidStop = {
  id: 'pawn',
  watch: [
    { say: 'kids.watch.pawnTwo', board: place('Pe2 Pb6', 'Nd5'), move: ['e2', 'e4'], ms: 3200 },
    { say: 'kids.watch.pawnTakes', move: ['e4', 'd5'], ms: 3000 },
    { say: 'kids.watch.pawnOne', move: ['b6', 'b7'], ms: 2600 },
    { say: 'kids.watch.pawnQueen', move: ['b7', 'b8'], ms: 3200 },
  ],
  explore: { board: place('Pb2 Pd3 Pf2 Ph6'), lights: ['b4', 'd5', 'f4', 'h8'] },
  tasks: [
    {
      kind: 'reach',
      id: '4.1',
      say: 'kids.task.pawnOneMove',
      praise: 'kids.praise.twoSteps',
      limit: 1,
      boards: [{ board: place('Pe2'), from: 'e2', goals: ['e4'] }],
    },
    {
      kind: 'capture',
      id: '4.2',
      say: 'kids.task.pawnTakes',
      praise: 'kids.praise.pawnTook',
      boards: [
        { board: place('Pe4', 'Pe5 Nd5'), good: ['e4d5'] },
        { board: place('Pc4', 'Pc5 Bd5'), good: ['c4d5'] },
        { board: place('Pg4', 'Pg5 Rf5'), good: ['g4f5'] },
      ],
    },
    {
      kind: 'capture',
      id: '4.3',
      say: 'kids.task.pawnTakesWhich',
      praise: 'kids.praise.pawnTook',
      boards: [
        { board: place('Pc4', 'Pb5 Pb4'), good: ['c4b5'] },
        { board: place('Pf4', 'Bg5 Ng4'), good: ['f4g5'] },
        { board: place('Pd5', 'Nc6 Rc5'), good: ['d5c6'] },
      ],
    },
    {
      kind: 'reach',
      id: '4.4',
      say: 'kids.task.pawnQueen',
      praise: 'kids.praise.queened',
      limit: 2,
      boards: [{ board: place('Pa6'), from: 'a6', goals: ['a8'] }],
    },
    {
      kind: 'capture',
      id: '4.5',
      say: 'kids.task.newQueenTakes',
      praise: 'kids.praise.took',
      boards: [
        { board: place('Qa8', 'Rh1 Bg7 Pb6'), good: ['a8h1'] },
        { board: place('Qh8', 'Ba1 Nb7 Pg5'), good: ['h8a1'] },
        { board: place('Qd8', 'Nh4 Rc6 Pg7'), good: ['d8h4'] },
      ],
    },
    {
      kind: 'tap',
      id: '4.6',
      say: 'kids.task.pawnCanQueen',
      praise: 'kids.praise.openWay',
      wrong: 'kids.wrong.pawnBlocked',
      boards: [
        { board: place('Pa5 Pd5 Pg5', 'Pa6 Pg6'), options: ['a5', 'd5', 'g5'], answers: ['d5'] },
        { board: place('Pb4 Pe4 Ph4', 'Pb5 Pe5'), options: ['b4', 'e4', 'h4'], answers: ['h4'] },
        { board: place('Pc5 Pf5 Ph5', 'Pf6 Ph6'), options: ['c5', 'f5', 'h5'], answers: ['c5'] },
      ],
    },
    {
      kind: 'tap',
      id: '4.7',
      say: 'kids.task.pawnCanTwo',
      praise: 'kids.praise.twoSteps',
      wrong: 'kids.wrong.pawnMoved',
      boards: [
        {
          board: place('Pb2 Pe3'),
          options: ['b2', 'e3'],
          answers: ['b2'],
          lights: ['b4', 'e5'],
          show: ['b2b4'],
        },
        {
          board: place('Pd4 Pg2'),
          options: ['d4', 'g2'],
          answers: ['g2'],
          lights: ['d6', 'g4'],
          show: ['g2g4'],
        },
        {
          board: place('Pc3 Pf2'),
          options: ['c3', 'f2'],
          answers: ['f2'],
          lights: ['c5', 'f4'],
          show: ['f2f4'],
        },
      ],
    },
  ],
  quiz: ['4.3', '4.5', '4.6'],
  done: 'kids.done.pawn',
}

export const MEADOW: readonly KidStop[] = [rookBishop, queenKing, knight, pawn]
