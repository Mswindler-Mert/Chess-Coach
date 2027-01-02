import { place, type Placement } from '../board'
import type { KidStop, MoveBoard } from '../types'

const moves = (board: Placement, ...good: string[]): MoveBoard => ({ board, good })

const giveCheck: KidStop = {
  id: 'give-check',
  cover: place('Ra3', 'Kf7'),
  watch: [
    { say: 'kids.watch.check', board: place('Ra3', 'Kf7'), move: ['a3', 'f3'], ms: 4400 },
    { say: 'kids.watch.kings', board: place('Ke2', 'Ke7'), move: ['e2', 'e3'], ms: 2600 },
    { say: 'kids.watch.kings', move: ['e7', 'e6'], ms: 2400 },
    { say: 'kids.watch.kingsApart', move: ['e3', 'e4'], ms: 4200 },
  ],
  tasks: [
    {
      kind: 'move',
      aim: 'check',
      id: '10.1',
      say: 'kids.task.rookChecks',
      praise: 'kids.praise.check',
      boards: [
        moves(place('Rb2', 'Ke7'), 'b2e2', 'b2b7'),
        moves(place('Rg2', 'Kd8'), 'g2d2', 'g2g8'),
      ],
    },
    {
      kind: 'move',
      aim: 'check',
      id: '10.2',
      say: 'kids.task.bishopChecks',
      praise: 'kids.praise.check',
      boards: [moves(place('Bc1', 'Ke7 Pf6'), 'c1a3'), moves(place('Ba2', 'Kb7 Pc5'), 'a2d5')],
    },
    {
      kind: 'move',
      aim: 'check',
      id: '10.3',
      say: 'kids.task.queenChecks',
      praise: 'kids.praise.check',
      boards: [
        moves(place('Qd2', 'Kg8 Ng7 Pf7'), 'd2d8'),
        moves(place('Qe1', 'Kc8 Bc6 Pe7'), 'e1e6'),
      ],
    },
    {
      kind: 'move',
      aim: 'check',
      id: '10.4',
      say: 'kids.task.knightChecks',
      praise: 'kids.praise.knightCheck',
      boards: [
        moves(place('Nc6', 'Kg8 Pg7 Ph7'), 'c6e7'),
        moves(place('Nb3', 'Kd7 Pa7 Pd5'), 'b3c5'),
      ],
    },
    {
      kind: 'move',
      aim: 'check',
      id: '10.5',
      say: 'kids.task.pawnChecks',
      praise: 'kids.praise.pawnCheck',
      boards: [
        moves(place('Pc4 Pd4 Pf2 Pg4', 'Ke6'), 'd4d5'),
        moves(place('Pa4 Pb4 Pe3 Pg3', 'Kc6'), 'b4b5'),
      ],
    },
    {
      kind: 'move',
      aim: 'king',
      id: '10.6',
      say: 'kids.task.kingSteps',
      praise: 'kids.praise.ran',
      boards: [
        moves(place('Ke4', 'Rd8 Bh6 Kg6'), 'e4e5', 'e4f3'),
        moves(place('Kc5', 'Ke7 Qb3 Bg5'), 'c5c6', 'c5d4'),
      ],
    },
    {
      kind: 'move',
      aim: 'kingTake',
      id: '10.7',
      say: 'kids.task.kingTakes',
      praise: 'kids.praise.free',
      boards: [
        moves(place('Ke4', 'Rd3 Bb5 Ne5 Pd6 Pf4'), 'e4f4'),
        moves(place('Ke4', 'Rf5 Ne5 Nb6 Pf4 Pc7'), 'e4f5'),
      ],
    },
    {
      // The biggest one is a trap.
      kind: 'move',
      aim: 'take',
      id: '10.8',
      say: 'kids.task.recallWhichFree',
      praise: 'kids.praise.free',
      recall: true,
      boards: [
        moves(place('Qd3', 'Rh7 Nf8 Pa6 Nc2 Rc8'), 'd3a6'),
        moves(place('Qc2', 'Qd8 Rc8 Nd3 Ng2 Pa6'), 'c2g2'),
      ],
    },
  ],
  quiz: ['10.3', '10.6', '10.7'],
  done: 'kids.done.give-check',
}

/** One check, three ways out. */
const THREE_WAYS = place('Kg1 Pf2 Ph2 Bd3 Ra1', 'Re1')

const escapeCheck: KidStop = {
  id: 'escape-check',
  cover: THREE_WAYS,
  watch: [
    { say: 'kids.watch.inCheck', board: THREE_WAYS, ms: 2600 },
    { say: 'kids.watch.kingRuns', move: ['g1', 'g2'], ms: 3200 },
    { say: 'kids.watch.stepBetween', board: THREE_WAYS, move: ['d3', 'f1'], ms: 3600 },
    { say: 'kids.watch.takeChecker', board: THREE_WAYS, move: ['a1', 'e1'], ms: 3600 },
  ],
  tasks: [
    {
      kind: 'move',
      aim: 'escape',
      id: '11.1',
      say: 'kids.task.kingRuns',
      praise: 'kids.praise.ran',
      boards: [
        moves(place('Kg1 Pf2 Ph2', 'Re1'), 'g1g2'),
        moves(place('Kg1 Pf2 Pg2', 'Rd1'), 'g1h2'),
      ],
    },
    {
      kind: 'move',
      aim: 'escape',
      id: '11.2',
      say: 'kids.task.checkBetween',
      praise: 'kids.praise.blocked',
      boards: [
        moves(place('Kb1 Pa2 Pb2 Pc2 Rf3 Be2', 'Rh1'), 'f3f1', 'e2f1'),
        moves(place('Kb1 Pa2 Pb2 Pc2 Rf2 Bd2', 'Rh1'), 'd2c1'),
      ],
    },
    {
      kind: 'move',
      aim: 'escape',
      id: '11.3',
      say: 'kids.task.takeChecker',
      praise: 'kids.praise.tookChecker',
      boards: [
        moves(place('Kg1 Pf2 Pg2 Ph2 Bb4 Ra6', 'Re1 Ph7'), 'b4e1'),
        moves(place('Kh1 Pf2 Ph2 Rc8 Bb4', 'Rc1 Ph7'), 'c8c1'),
      ],
    },
    {
      kind: 'move',
      aim: 'escape',
      id: '11.4',
      say: 'kids.task.queenNear',
      praise: 'kids.praise.guardSeen',
      boards: [
        moves(place('Kb1 Pa2 Pc2', 'Qb2 Bf8 Rg8'), 'b1b2'),
        moves(place('Kd1 Pa2 Pb2', 'Qc1 Rg8 Bc6'), 'd1c1'),
      ],
    },
    {
      // The way of a knight cannot be blocked.
      kind: 'move',
      aim: 'escape',
      id: '11.5',
      say: 'kids.task.knightChecked',
      praise: 'kids.praise.ran',
      boards: [
        moves(place('Ke1 Pd2 Pe2 Pf2 Rh1 Bb2', 'Nc2'), 'e1f1', 'e1d1'),
        moves(place('Ka1 Pd2 Pc3 Pa3 Rh1 Bb2', 'Nc2'), 'a1a2', 'a1b1'),
      ],
    },
    {
      kind: 'move',
      aim: 'escape',
      id: '11.6',
      say: 'kids.task.rookNear',
      praise: 'kids.praise.guardSeen',
      boards: [
        moves(place('Kg1 Pf2 Ph2', 'Rf1 Ba6 Pb7'), 'g1g2'),
        moves(place('Ke1 Pa3 Pe3', 'Rf1 Ba6 Pb7'), 'e1d2'),
      ],
    },
    {
      kind: 'move',
      aim: 'best',
      id: '11.7',
      say: 'kids.task.bestEscape',
      praise: 'kids.praise.tookChecker',
      boards: [
        moves(place('Ke1 Pd2 Pf2 Nc3 Bb5', 'Re8 Pg7'), 'b5e8'),
        moves(place('Ke1 Bd2 Nc3 Ph4 Pe3', 'Rc1 Pg7'), 'd2c1'),
      ],
    },
    {
      kind: 'move',
      aim: 'check',
      id: '11.8',
      say: 'kids.task.recallCheck',
      praise: 'kids.praise.check',
      recall: true,
      boards: [
        moves(place('Rb3 Be2', 'Kg8 Pb7 Pf7'), 'b3g3'),
        moves(place('Rc1 Bh3', 'Kh8 Pd5 Pg6'), 'c1c8'),
      ],
    },
  ],
  quiz: ['11.2', '11.4', '11.6'],
  done: 'kids.done.escape-check',
}

const safeCheck: KidStop = {
  id: 'safe-check',
  cover: place('Qh2 Pd4', 'Ke6'),
  watch: [
    { say: 'kids.watch.queenNear', board: place('Qh2', 'Ke6'), move: ['h2', 'e5'], ms: 3400 },
    { say: 'kids.watch.kingTakes', move: ['e6', 'e5'], ms: 2800 },
    {
      say: 'kids.watch.queenGuarded',
      board: place('Qh2 Pd4', 'Ke6'),
      move: ['h2', 'e5'],
      ms: 3800,
    },
    { say: 'kids.watch.kingMustRun', move: ['e6', 'f7'], ms: 3200 },
  ],
  tasks: [
    {
      kind: 'move',
      aim: 'check',
      ask: 'kids.ask.safeCheck',
      id: '12.1',
      say: 'kids.task.rookSafeCheck',
      praise: 'kids.praise.safeCheck',
      boards: [
        moves(place('Ra6', 'Kf8 Re3 Pg7 Pe7'), 'a6a8'),
        moves(place('Rb2', 'Kd8 Be3 Pg7 Pg5'), 'b2b8'),
      ],
    },
    {
      kind: 'move',
      aim: 'check',
      ask: 'kids.ask.safeCheck',
      id: '12.2',
      say: 'kids.task.knightSafeCheck',
      praise: 'kids.praise.safeCheck',
      boards: [
        moves(place('Nb5', 'Kc8 Bd4 Pf6 Rh7'), 'b5d6'),
        moves(place('Nd3', 'Kd7 Bc8 Bf8 Pa4'), 'd3e5'),
      ],
    },
    {
      kind: 'move',
      aim: 'check',
      ask: 'kids.ask.safeCheck',
      id: '12.3',
      say: 'kids.task.queenSafeCheck',
      praise: 'kids.praise.safeCheck',
      boards: [
        moves(place('Qf8', 'Kb7 Pa5 Be6 Nd5'), 'f8g7'),
        moves(place('Qa4', 'Kb7 Bd8 Bf7 Pc6'), 'a4b4'),
      ],
    },
    {
      // The king may not take a guarded piece.
      kind: 'move',
      aim: 'check',
      ask: 'kids.ask.safeCheck',
      id: '12.4',
      say: 'kids.task.guardedCheck',
      praise: 'kids.praise.guarded',
      boards: [
        moves(place('Qd6 Nb5', 'Kb7 Re5 Nf8'), 'd6c7'),
        moves(place('Qf6 Ng5', 'Kg8 Re8 Nf8'), 'f6f7'),
      ],
    },
    {
      kind: 'move',
      aim: 'checkTake',
      id: '12.5',
      say: 'kids.task.checkAndTake',
      praise: 'kids.praise.twoJobs',
      boards: [
        moves(place('Pe6 Rf4', 'Kc8 Nc4 Bf3 Rg2 Pf7'), 'f4c4'),
        moves(place('Pe6 Rf4', 'Kg8 Rc8 Rc4 Bb7 Pf7'), 'e6f7'),
      ],
    },
    {
      kind: 'move',
      aim: 'check',
      ask: 'kids.ask.safeCheck',
      id: '12.6',
      say: 'kids.task.whichSafeCheck',
      praise: 'kids.praise.safeCheck',
      boards: [
        moves(place('Rc5 Bg6', 'Kd7 Bb3 Pf3'), 'g6f5'),
        moves(place('Ra8 Ba2', 'Kd7 Bb5 Pf7'), 'a8a7'),
      ],
    },
    {
      kind: 'move',
      aim: 'escape',
      id: '12.7',
      say: 'kids.task.recallEscape',
      praise: 'kids.praise.kingSaved',
      recall: true,
      boards: [
        moves(place('Kh1 Pf2 Ph2 Nf4', 'Bb7 Pa6'), 'h1g1', 'f4g2'),
        moves(place('Kh1 Ng1 Pg3 Pe2', 'Bb7 Pc3'), 'g1f3', 'h1h2'),
      ],
    },
  ],
  quiz: ['12.1', '12.4', '12.6'],
  done: 'kids.done.safe-check',
}

/** Region 3, the forest: check, and out of it. */
export const FOREST: readonly KidStop[] = [giveCheck, escapeCheck, safeCheck]
