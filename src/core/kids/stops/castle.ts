import type { Square } from 'chess.js'
import { place, type Placement } from '../board'
import type { CastleBoard, KidStop, MoveBoard } from '../types'

const castle = (board: Placement, ...good: string[]): CastleBoard => ({ board, good })

/** Castling is not possible because of the piece on `spoiler`. */
const barred = (board: Placement, spoiler: Square): CastleBoard => ({ board, good: [], spoiler })

const moves = (board: Placement, ...good: string[]): MoveBoard => ({ board, good })

// Where castling may be impossible, the positions of a task take turns: possible, not possible.
const setUp: KidStop = {
  id: 'set-up',
  setup: true,
  cover: place('Pa2 Pb2 Pc2 Pd2 Pe2 Pf2 Pg2 Ph2', 'Pa7 Pb7 Pc7 Pd7 Pe7 Pf7 Pg7 Ph7'),
  watch: [
    {
      say: 'kids.watch.castleShort',
      board: place('Ke1 Ra1 Rh1 Pa2 Pb2 Pc2 Pf2 Pg2 Ph2'),
      move: ['e1', 'g1'],
      ms: 2900,
    },
    {
      say: 'kids.watch.castleLong',
      board: place('Ke1 Ra1 Rh1 Pa2 Pb2 Pc2 Pf2 Pg2 Ph2'),
      move: ['e1', 'c1'],
      ms: 2900,
    },
    {
      say: 'kids.watch.castleBetween',
      board: place('Ke1 Rh1 Bf1 Pf2 Pg2 Ph2'),
      marks: ['f1'],
      ms: 2000,
    },
    {
      say: 'kids.watch.castleCheck',
      board: place('Ke1 Rh1 Pf2 Pg2 Ph2', 'Re8'),
      marks: ['e1'],
      ms: 2000,
    },
    {
      say: 'kids.watch.castleThrough',
      board: place('Ke1 Rh1 Pg2 Ph2', 'Rf8'),
      marks: ['f1'],
      ms: 2400,
    },
    {
      say: 'kids.watch.castleMoved',
      board: place('Ke2 Rh1 Pf2 Pg2 Ph2'),
      move: ['e2', 'e1'],
      ms: 2800,
    },
  ],
  tasks: [
    {
      kind: 'castle',
      id: '16.1',
      say: 'kids.task.castle',
      ask: 'kids.ask.castle',
      praise: 'kids.praise.castle',
      boards: [
        castle(place('Ke1 Rh1 Bc4 Nf3 Pe4 Pf2 Pg2 Ph2', 'Kg8 Rf8 Nc6 Pf7 Pg7 Ph7 Pe5'), 'e1g1'),
        castle(place('Ke1 Rh1 Be2 Nf3 Pd4 Pf2 Pg2 Ph2', 'Kg8 Rf8 Nf6 Pd5 Pf7 Pg7 Ph7'), 'e1g1'),
      ],
    },
    {
      kind: 'castle',
      id: '16.2',
      say: 'kids.task.castleLong',
      ask: 'kids.ask.castleLong',
      praise: 'kids.praise.castle',
      boards: [
        castle(place('Ke1 Qd2 Ra1 Be3 Nc3 Pa2 Pb2 Pc2', 'Kg8 Rf8 Be6 Pf7 Pg7 Ph7'), 'e1c1'),
        castle(place('Ke1 Qe2 Ra1 Bd2 Nc3 Pa2 Pb2 Pc2', 'Kg8 Rf8 Bb7 Pf7 Pg7 Ph7'), 'e1c1'),
      ],
    },
    {
      kind: 'castle',
      id: '16.3',
      find: true,
      say: 'kids.task.castleOr',
      ask: 'kids.ask.castleBetween',
      praise: 'kids.praise.castle',
      boards: [
        barred(place('Ke1 Rh1 Be2 Ng1 Pf2 Pg2 Ph2', 'Kg8 Rd8 Pf7 Pg7 Ph7'), 'g1'),
        castle(place('Ke1 Rh1 Be2 Nf3 Pf2 Pg2 Ph2', 'Kg8 Rd8 Pf7 Pg7 Ph7'), 'e1g1'),
        // The king's own way is free here, the rook's is not.
        barred(place('Ke1 Ra1 Nb1 Be3 Pa2 Pb2 Pc2', 'Kg8 Rf8 Pf7 Pg7 Ph7'), 'b1'),
      ],
    },
    {
      kind: 'castle',
      id: '16.4',
      find: true,
      say: 'kids.task.castleOr',
      ask: 'kids.ask.castleCheck',
      praise: 'kids.praise.castle',
      boards: [
        barred(place('Ke1 Rh1 Nb3 Pf2 Pg2 Ph2', 'Kg8 Re8 Pf7 Pg7 Ph7'), 'e8'),
        castle(place('Ke1 Rh1 Be2 Nb3 Pf2 Pg2 Ph2', 'Kg8 Re8 Pf7 Pg7 Ph7'), 'e1g1'),
        barred(place('Ke1 Ra1 Pa2 Pb2 Pc2 Pf2', 'Kg8 Bb4 Pf7 Pg7 Ph7'), 'b4'),
      ],
    },
    {
      kind: 'castle',
      id: '16.5',
      find: true,
      say: 'kids.task.castleOr',
      ask: 'kids.ask.castleThrough',
      praise: 'kids.praise.castle',
      boards: [
        barred(place('Ke1 Rh1 Pa2 Pb2 Pf2 Pg2 Ph2', 'Kg8 Rd8 Ba6 Pf7 Pg7 Ph7'), 'a6'),
        castle(place('Ke1 Rh1 Pa2 Pb2 Pe2 Pf2 Pg2 Ph2', 'Kg8 Rd8 Ba6 Pf7 Pg7 Ph7'), 'e1g1'),
        barred(place('Ke1 Ra1 Pa2 Pb2 Pc2', 'Kg8 Bg4 Pf7 Pg7 Ph7'), 'g4'),
      ],
    },
    {
      // The lynx may look at the rook; only the king's way counts.
      kind: 'castle',
      id: '16.6',
      find: true,
      say: 'kids.task.castleOr',
      ask: 'kids.ask.castleWay',
      praise: 'kids.praise.castle',
      boards: [
        castle(place('Ke1 Rh1 Ne5 Pf2 Ph2 Pg3', 'Kg8 Rd8 Bb7 Pf7 Pg7 Ph7'), 'e1g1'),
        barred(place('Ke1 Rh1 Ne5 Pf2 Ph2 Pg3', 'Kg8 Rd8 Bh3 Pf7 Pg7 Ph7'), 'h3'),
        castle(place('Ke1 Ra1 Pa2 Pc2 Pf2', 'Kg8 Rb8 Pf7 Pg7 Ph7'), 'e1c1'),
      ],
    },
    {
      kind: 'castle',
      id: '16.7',
      say: 'kids.task.castleSide',
      ask: 'kids.ask.castleThrough',
      praise: 'kids.praise.castle',
      boards: [
        castle(place('Ke1 Ra1 Rh1 Pa2 Pb2 Pc2 Pg2 Ph2', 'Kg8 Rf8 Pa7 Pg7 Ph7'), 'e1c1'),
        castle(place('Ke1 Ra1 Rh1 Pa2 Pb2 Pf2 Pg2 Ph2', 'Kg8 Rd8 Pa7 Pf7 Pg7 Ph7'), 'e1g1'),
      ],
    },
    {
      kind: 'move',
      aim: 'mate',
      id: '16.8',
      fixed: true,
      recall: true,
      say: 'kids.task.recallCastledMate',
      praise: 'kids.praise.mate',
      boards: [
        moves(place('Qh6 Bf6 Kg1 Pf2 Pg2 Ph2', 'Kg8 Rf8 Pf7 Pg6 Ph7'), 'h6g7'),
        moves(place('Qh5 Ng5 Kg1 Pf2 Pg2 Ph2', 'Kg8 Rf8 Pf7 Pg7 Ph7'), 'h5h7'),
      ],
    },
  ],
  quiz: ['16.5', '16.6', '16.7'],
  done: 'kids.done.set-up',
}

/** Region 5, the castle: the army, castling and the first real game. */
export const CASTLE: readonly KidStop[] = [setUp]
