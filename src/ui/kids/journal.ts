import { createContext, useContext, useEffect, useState } from 'react'
import type { GameResult, Log, Visit } from '../../core/kids/visits'
import {
  finish,
  goTo,
  markHint,
  markLight,
  markResult,
  markRight,
  markSkip,
  markUndo,
  markWrong,
  openLog,
  rest,
  touch,
  type WrongTry,
} from '../../core/kids/visits'
import { saveKidVisit } from '../../db/kids'
import { isTrial } from './trial'

/** Takes notes for the grown-up's page while the child plays. Nothing of it is shown here. */
export interface Journal {
  /** `watch`, `explore`, `game` or a question comes on screen. */
  at: (place: string) => void
  right: () => void
  wrong: (fast: boolean, tried?: WrongTry) => void
  hint: () => void
  skip: () => void
  light: () => void
  undo: () => void
  done: () => void
  result: (result: GameResult, last: boolean) => void
  /** The child plays the same game once more, without having to. */
  again: () => void
}

const SILENT: Journal = {
  at: () => undefined,
  right: () => undefined,
  wrong: () => undefined,
  hint: () => undefined,
  skip: () => undefined,
  light: () => undefined,
  undo: () => undefined,
  done: () => undefined,
  result: () => undefined,
  again: () => undefined,
}

export const JournalContext = createContext<Journal>(SILENT)
export const useJournal = (): Journal => useContext(JournalContext)

/** One visit, from coming in to leaving. Kept outside of React: notes never draw anything. */
class Recorder implements Journal {
  private readonly stopId: string
  private readonly kind: Visit['kind']
  private log: Log

  constructor(stopId: string, kind: Visit['kind'], replay: boolean) {
    this.stopId = stopId
    this.kind = kind
    this.log = openLog(stopId, kind, replay, Date.now())
  }

  /** Looking in and leaving again is no visit. */
  private save() {
    if (this.log.visit.at === null) return
    // No database (private window): the child plays on all the same.
    void saveKidVisit(this.log.visit).catch(() => undefined)
  }

  private note(log: Log) {
    this.log = log
    this.save()
  }

  readonly touched = () => {
    this.log = touch(this.log, Date.now())
  }
  readonly left = () => this.note(rest(this.log, Date.now()))

  readonly at = (place: string) => this.note(goTo(this.log, place, Date.now()))
  readonly right = () => this.note(markRight(this.log, Date.now()))
  readonly wrong = (fast: boolean, tried?: WrongTry) =>
    this.note(markWrong(this.log, Date.now(), fast, tried))
  readonly hint = () => this.note(markHint(this.log, Date.now()))
  readonly skip = () => this.note(markSkip(this.log))
  readonly light = () => this.note(markLight(this.log))
  readonly undo = () => this.note(markUndo(this.log))
  readonly done = () => this.note(finish(this.log, Date.now()))
  readonly result = (result: GameResult, last: boolean) =>
    this.note(markResult(this.log, Date.now(), result, last))
  readonly again = () => {
    this.left()
    this.log = openLog(this.stopId, this.kind, true, Date.now())
  }
}

/** Starts the notes of a visit and follows when the child is there. */
export function useRecorder(stopId: string, kind: Visit['kind'], replay: boolean): Journal {
  const [recorder] = useState(() => (isTrial() ? null : new Recorder(stopId, kind, replay)))
  useEffect(() => {
    if (!recorder) return
    const onVisible = () =>
      document.visibilityState === 'hidden' ? recorder.left() : recorder.touched()
    recorder.touched()
    document.addEventListener('pointerdown', recorder.touched)
    document.addEventListener('keydown', recorder.touched)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', recorder.left)
    return () => {
      document.removeEventListener('pointerdown', recorder.touched)
      document.removeEventListener('keydown', recorder.touched)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', recorder.left)
      recorder.left()
    }
  }, [recorder])
  return recorder ?? SILENT
}
