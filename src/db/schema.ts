import { Dexie, type EntityTable } from 'dexie'
import type { GameAnalysis } from '../core/analysis/types'
import type { Game } from '../core/games/model'
import type { KidProgress } from '../core/kids/progress'
import type { Visit } from '../core/kids/visits'
import type { StoredDiagnosis } from '../core/stats/diagnosisPersistence'
import type { PuzzleProgress } from '../core/training/leitner'
import type { StoredTrainingData } from '../core/training/trainingPersistence'

export interface ArchiveRecord {
  username: string
  url: string
  /** ms since epoch of the last successful fetch */
  fetchedAt: number
  /** Number of raw games in the month (including skipped variants). */
  rawGameCount: number
}

export interface SettingRecord {
  key: string
  value: unknown
}

/** Engine analysis of one game. A game is analysed once and never again. */
export interface AnalysisRecord extends GameAnalysis {
  gameId: string
  username: string
  /** ms since epoch */
  analyzedAt: number
  engine: string
  depth: number
  /** Bumped when the analysis format changes, so old records can be told apart. */
  version: number
}

export type DiagnosisRecord = StoredDiagnosis

/** Per-game motifs, puzzles and hanging drills (P7); key `gameId`, version inside the record. */
export type TrainingRecord = StoredTrainingData

export class ChessCoachDb extends Dexie {
  declare games: EntityTable<Game, 'id'>
  declare archives: Dexie.Table<ArchiveRecord, [string, string]>
  declare settings: EntityTable<SettingRecord, 'key'>
  declare analyses: EntityTable<AnalysisRecord, 'gameId'>
  declare puzzleProgress: EntityTable<PuzzleProgress, 'puzzleId'>
  declare diagnoses: EntityTable<DiagnosisRecord, 'gameId'>
  declare trainingData: EntityTable<TrainingRecord, 'gameId'>
  /** Kids mode, apart from everything the grown-up's training stores. */
  declare kidProgress: EntityTable<KidProgress, 'stopId'>
  /** How each visit to a stop went, for the grown-up's page. */
  declare kidVisits: EntityTable<Visit, 'id'>

  constructor(name = 'chess-coach') {
    super(name)
    this.version(1).stores({
      games: 'id, username, [username+endTime], [username+timeClass]',
      archives: '[username+url], username',
      settings: 'key',
    })
    this.version(2).stores({
      analyses: 'gameId, username',
    })
    this.version(3).stores({
      puzzleProgress: 'puzzleId, username',
    })
    this.version(4).stores({
      diagnoses: 'gameId, username',
    })
    this.version(5).stores({
      trainingData: 'gameId, username',
    })
    // A new table only; everything stored so far stays as it is.
    this.version(6).stores({
      kidProgress: 'stopId',
    })
    // Again only a new table.
    this.version(7).stores({
      kidVisits: 'id, startedAt',
    })
  }
}

export const db = new ChessCoachDb()
