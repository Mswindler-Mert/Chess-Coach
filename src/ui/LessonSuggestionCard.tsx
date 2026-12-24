import { useEffect, useState } from 'react'
import { roleColor } from '../core/lessons/compile'
import { startedLessons, suggestLesson, type LessonSuggestion } from '../core/lessons/progress'
import { LESSON_PROGRESS_KEY, loadLessonIndex } from '../db/lessons'
import { getGuideProgress } from '../db/openings'
import { listPuzzleProgress } from '../db/puzzles'
import { t } from '../i18n'
import { localText, SOUNDNESS_STYLES } from './lessonStyles'
import { MiniBoard } from './MiniBoard'
import { routeHref } from './router'

/** Today screen: one new trap lesson, or one whose review is due. Nothing when there is neither. */
export function LessonSuggestionCard({ username, now }: { username: string; now: number }) {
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

  if (!suggestion) return null
  const { kind, lesson, role } = suggestion
  return (
    <a
      href={routeHref({ name: 'videos', username, lesson: lesson.id, role })}
      className="group flex items-center gap-4 rounded-2xl border border-slate-800 border-l-[3px] border-l-red-400 bg-slate-900/95 p-4 transition-colors hover:border-red-400/70"
    >
      <span className="w-20 shrink-0 sm:w-24">
        <MiniBoard fen={lesson.entryFen} orientation={roleColor(lesson.trapSide, role)} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-mono text-[11px] font-semibold tracking-[0.14em] text-red-300 uppercase">
          {t(`lessons.card.${kind}`)}
        </span>
        <span className="text-sm font-semibold text-slate-100 sm:text-base">
          {localText(lesson.title)}
        </span>
        <span className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span
            className={`rounded-md border px-2 py-0.5 font-semibold ${SOUNDNESS_STYLES[lesson.soundness]}`}
          >
            {t(`lessons.soundness.${lesson.soundness}`)}
          </span>
          {t(`lessons.role.${role}`)}
        </span>
        <span className="text-sm font-semibold text-red-300 sm:hidden">
          {t('lessons.card.cta')} →
        </span>
      </span>
      <span className="hidden min-h-11 shrink-0 items-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors group-hover:bg-emerald-500 sm:inline-flex">
        {t('lessons.card.cta')} →
      </span>
    </a>
  )
}
