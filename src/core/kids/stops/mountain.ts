import type { Square } from 'chess.js'
import { place, type Placement } from '../board'
import type { KidStop, MoveBoard, RescueBoard } from '../types'

const moves = (board: Placement, ...good: string[]): MoveBoard => ({ board, good })

/** Without answers it is over: mate or stalemate. */
const rescue = (board: Placement, ...answers: Square[]): RescueBoard => ({ board, answers })

/** Mate in two: the first move, the lynx's answer, the last move. */
const ladder = (board: Placement, first: string, reply: string, last: string): MoveBoard => ({
  board,
  good: [first],
  then: { reply, good: [last] },
})

// In the "can the lynx get away?" tasks the two positions always end differently, so that pressing
// the same button again does not help.
const checkOrMate: KidStop = {
  id: 'check-or-mate',
  cover: place('Ra1', 'Kg8 Pf7 Pg7 Ph6'),
  watch: [
    {
      say: 'kids.watch.canRun',
      board: place('Ra1', 'Kg8 Pf7 Pg7 Ph6'),
      move: ['a1', 'a8'],
      ms: 3200,
    },
    { say: 'kids.watch.ranAway', move: ['g8', 'h7'], ms: 2400 },
    {
      say: 'kids.watch.mate',
      board: place('Ra1', 'Kg8 Pf7 Pg7 Ph7'),
      move: ['a1', 'a8'],
      ms: 3800,
    },
    {
      say: 'kids.watch.tapWay',
      board: place('Ra8', 'Kg8 Pf7 Pg7 Ph6'),
      marks: ['h7'],
      ms: 2700,
    },
    { say: 'kids.watch.pressMate', board: place('Ra8', 'Kg8 Pf7 Pg7 Ph7'), ms: 2700 },
  ],
  tasks: [
    {
      kind: 'rescue',
      ending: 'mate',
      id: '13.1',
      say: 'kids.task.canEscape',
      praise: 'kids.rescue.saved',
      boards: [
        rescue(place('Re8', 'Kg8 Pf7 Pg7 Ph7 Ba5')),
        rescue(place('Rc8', 'Kg8 Pf7 Pg7 Ph7 Nb6'), 'b6', 'c8'),
      ],
    },
    {
      kind: 'rescue',
      ending: 'mate',
      id: '13.2',
      say: 'kids.task.canEscape',
      praise: 'kids.rescue.saved',
      boards: [
        rescue(place('Re8', 'Kg8 Pf7 Pg7 Ph6'), 'h7'),
        rescue(place('Rd8 Bd3', 'Kg8 Pf7 Pg7 Ph6')),
      ],
    },
    {
      kind: 'rescue',
      ending: 'mate',
      id: '13.3',
      say: 'kids.task.canEscape',
      praise: 'kids.rescue.saved',
      boards: [
        rescue(place('Re8', 'Kg8 Pf7 Pg7 Ph7 Bb5'), 'b5', 'e8'),
        rescue(place('Rd8', 'Kg8 Pf7 Pg7 Ph7 Bb7')),
      ],
    },
    {
      kind: 'rescue',
      ending: 'mate',
      id: '13.4',
      say: 'kids.task.canEscape',
      praise: 'kids.rescue.saved',
      boards: [
        rescue(place('Qg7 Bf6', 'Kg8 Pf7 Rf8')),
        rescue(place('Qh7 Bd3', 'Kg8 Pf7 Pg7 Rd8'), 'f8'),
      ],
    },
    {
      kind: 'rescue',
      ending: 'mate',
      id: '13.5',
      say: 'kids.task.canEscape',
      praise: 'kids.rescue.saved',
      boards: [
        rescue(place('Ra8', 'Kg8 Pf7 Pg7 Ph7 Nc6'), 'c6', 'b8', 'd8'),
        rescue(place('Ra8', 'Kg8 Pf7 Pg7 Ph7 Nf4')),
      ],
    },
    {
      kind: 'rescue',
      ending: 'mate',
      id: '13.6',
      say: 'kids.task.canEscape',
      praise: 'kids.rescue.saved',
      boards: [
        rescue(place('Qg7 Bd2', 'Kg8 Pf7 Rf8'), 'g7'),
        rescue(place('Qg7 Pf6', 'Kg8 Pf7 Re8')),
      ],
    },
    {
      kind: 'rescue',
      ending: 'mate',
      id: '13.7',
      say: 'kids.task.canEscape',
      praise: 'kids.rescue.saved',
      boards: [
        rescue(place('Nf7', 'Kh8 Pg7 Ph7 Rg8')),
        rescue(place('Nf7', 'Kh8 Pg7 Ph7 Rf8'), 'g8', 'f8', 'f7'),
      ],
    },
    {
      kind: 'move',
      aim: 'check',
      ask: 'kids.ask.safeCheck',
      id: '13.8',
      say: 'kids.task.recallSafeCheck',
      praise: 'kids.praise.safeCheck',
      recall: true,
      boards: [
        moves(place('Ra8 Nf3', 'Kf7 Rf5 Ph6 Pg7'), 'a8a7'),
        moves(place('Rd4 Nf3', 'Kc6 Nh7 Pg7 Pd6'), 'd4c4'),
      ],
    },
  ],
  quiz: ['13.3', '13.4', '13.7'],
  done: 'kids.done.check-or-mate',
}

const giveMate: KidStop = {
  id: 'give-mate',
  cover: place('Ra5 Rb4', 'Kd6'),
  watch: [
    { say: 'kids.watch.ladder', board: place('Ra5 Rb4', 'Kd6'), move: ['b4', 'b6'], ms: 3600 },
    { say: 'kids.watch.ladder', move: ['d6', 'd7'], ms: 1900 },
    { say: 'kids.watch.ladderNext', move: ['a5', 'a7'], ms: 2800 },
    { say: 'kids.watch.ladderNext', move: ['d7', 'e8'], ms: 1900 },
    { say: 'kids.watch.ladderMate', move: ['b6', 'b8'], ms: 3800 },
  ],
  tasks: [
    {
      kind: 'move',
      aim: 'mate',
      id: '14.1',
      say: 'kids.task.rooksMate',
      praise: 'kids.praise.mate',
      boards: [
        moves(place('Ra7 Rb1 Kg1', 'Ke8'), 'b1b8'),
        moves(place('Rh7 Ra2 Kg1', 'Kd8'), 'a2a8'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      ask: 'kids.ask.ladder',
      id: '14.2',
      say: 'kids.task.ladderUp',
      praise: 'kids.praise.mate',
      boards: [
        ladder(place('Ra6 Rb1', 'Ke7'), 'b1b7', 'e7e8', 'a6a8'),
        ladder(place('Rh6 Ra1', 'Kd7'), 'a1a7', 'd7d8', 'h6h8'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      ask: 'kids.ask.ladder',
      id: '14.3',
      say: 'kids.task.ladderSide',
      praise: 'kids.praise.mate',
      boards: [
        ladder(place('Rc8 Rh1 Pg2', 'Kb4'), 'h1b1', 'b4a4', 'c8a8'),
        ladder(place('Ra8 Rf1 Pb2', 'Kg4'), 'a8g8', 'g4h4', 'f1h1'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      id: '14.4',
      say: 'kids.task.mate',
      praise: 'kids.praise.mate',
      boards: [
        moves(place('Re1 Bc4', 'Kg8 Pf7 Pg7 Ph7'), 'e1e8'),
        moves(place('Qd2 Nf3', 'Kg8 Pf7 Pg7 Ph7'), 'd2d8'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      id: '14.5',
      say: 'kids.task.kingHelps',
      praise: 'kids.praise.mate',
      boards: [
        moves(place('Kg6 Qb1', 'Kh8 Pa7'), 'b1b8'),
        moves(place('Kf6 Ra1', 'Kf8 Pb6'), 'a1a8'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      id: '14.6',
      say: 'kids.task.queenMate',
      praise: 'kids.praise.mate',
      boards: [
        moves(place('Qh5 Bd3', 'Kg8 Pf7 Pg7 Rf8'), 'h5h7'),
        moves(place('Qh6 Bb2', 'Kg8 Pf7 Pg6 Ph7 Rf8'), 'h6g7'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      id: '14.7',
      say: 'kids.task.whichMate',
      praise: 'kids.praise.mate',
      boards: [
        moves(place('Qg5 Rh4 Nc8', 'Ke8 Pg7 Pg6 Bd5'), 'g5e7'),
        moves(place('Qc7 Rh5 Bf3', 'Ke8 Ba7 Pg7 Pd6'), 'h5h8'),
      ],
    },
    {
      kind: 'rescue',
      ending: 'mate',
      id: '14.8',
      say: 'kids.task.recallCanEscape',
      praise: 'kids.rescue.saved',
      recall: true,
      boards: [
        rescue(place('Rd8', 'Kg8 Pf7 Pg7 Ph7 Be7'), 'd8', 'e7', 'f8'),
        rescue(place('Rd8', 'Kg8 Pf7 Pg7 Ph7 Ba6')),
      ],
    },
  ],
  quiz: ['14.2', '14.6', '14.7'],
  done: 'kids.done.give-mate',
}

const stalemate: KidStop = {
  id: 'stalemate',
  cover: place('Qe6 Ka1', 'Kh8'),
  watch: [
    {
      say: 'kids.watch.noMove',
      board: place('Qe6 Ka1', 'Kh8'),
      move: ['e6', 'f7'],
      ms: 4200,
    },
    {
      say: 'kids.watch.noCheck',
      board: place('Qf7 Ka1', 'Kh8'),
      marks: ['g8', 'g7', 'h7'],
      ms: 4600,
    },
    { say: 'kids.watch.stalemate', ms: 4200 },
  ],
  tasks: [
    {
      kind: 'rescue',
      ending: 'stalemate',
      id: '15.1',
      say: 'kids.task.canMove',
      praise: 'kids.rescue.plays',
      boards: [rescue(place('Qf7 Ka1', 'Kh8')), rescue(place('Qe7 Ka1', 'Kh8'), 'g8')],
    },
    {
      kind: 'rescue',
      ending: 'stalemate',
      id: '15.2',
      say: 'kids.task.canMove',
      praise: 'kids.rescue.plays',
      boards: [
        rescue(place('Qc7 Kh1', 'Ka8 Ph7'), 'h7', 'h6', 'h5'),
        rescue(place('Qb6 Kh1', 'Ka8')),
      ],
    },
    {
      // A pawn that is stuck does not help.
      kind: 'rescue',
      ending: 'stalemate',
      id: '15.3',
      say: 'kids.task.canMove',
      praise: 'kids.rescue.plays',
      boards: [
        rescue(place('Qf2 Pa4 Kc6', 'Kh1 Pa5')),
        rescue(place('Qf2 Pa4 Kc6', 'Kh1 Pb5'), 'b5', 'b4', 'a4'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      ask: 'kids.ask.noStalemate',
      id: '15.4',
      say: 'kids.task.mateNoStalemate',
      praise: 'kids.praise.mate',
      boards: [moves(place('Qf4 Ka6', 'Ka8'), 'f4f8'), moves(place('Qe6 Kc1', 'Ka1'), 'e6a6')],
    },
    {
      kind: 'move',
      aim: 'mate',
      ask: 'kids.ask.noStalemate',
      id: '15.5',
      say: 'kids.task.takeAndMate',
      praise: 'kids.praise.mate',
      boards: [
        moves(place('Qe4 Rh6', 'Kh8 Ph7'), 'e4h7'),
        moves(place('Qg4 Rh3', 'Kh8 Ph4'), 'h3h4'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      ask: 'kids.ask.noStalemate',
      id: '15.6',
      say: 'kids.task.mateNotKnight',
      praise: 'kids.praise.mate',
      boards: [
        moves(place('Qg6 Rd6 Ka5', 'Kh8 Pa6 Nd2'), 'd6d8'),
        moves(place('Qg6 Rd1 Ka5', 'Kh8 Pa6 Nd6'), 'd1h1'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      id: '15.7',
      say: 'kids.task.recallMate',
      praise: 'kids.praise.mate',
      recall: true,
      boards: [
        moves(place('Rb1 Rh2 Kg1', 'Ka5 Pc5'), 'h2a2'),
        moves(place('Rg2 Rc3 Ka4', 'Kh8 Pc6'), 'c3h3'),
      ],
    },
  ],
  quiz: ['15.3', '15.4', '15.6'],
  done: 'kids.done.stalemate',
}

/** Region 4, the mountain: mate, and what only looks like it. */
export const MOUNTAIN: readonly KidStop[] = [checkOrMate, giveMate, stalemate]
