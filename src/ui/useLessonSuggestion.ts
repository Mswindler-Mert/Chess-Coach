import { useEffect, useState } from 'react'
import { startedLessons, suggestLesson, type LessonSuggestion } from '../core/lessons/progress'
import { LESSON_PROGRESS_KEY, loadLessonIndex } from '../db/lessons'
import { getGuideProgress } from '../db/openings'
import { listPuzzleProgress } from '../db/puzzles'

/** The lesson to offer on the first screen, wide or phone. Null while loading or without one. */
export function useLessonSuggestion(username: string, now: number): LessonSuggestion | null {
  const [suggestion, setSuggestion] = useState<LessonSuggestion | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      loadLessonIndex(),
      getGuideProgress(LESSON_PROGRESS_KEY),
      listPuzzleProgress(username),
    ]).then(
      ([lessons, lines, progress]) => {
        if (!active) return
        const started = startedLessons(Object.keys(lines), progress)
        setSuggestion(suggestLesson(lessons, started, progress, now))
      },
      () => {
        // Offline before the first visit: the card is optional.
      },
    )
    return () => {
      active = false
    }
  }, [username, now])

  return suggestion
}
