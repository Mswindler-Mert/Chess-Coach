import { useState } from 'react'
import { partColor } from '../../core/lessons/compile'
import { t } from '../../i18n'
import { lessonHref, localText } from '../lessonStyles'
import { MiniBoard } from '../MiniBoard'
import { useLessonSuggestion } from '../useLessonSuggestion'

/** The newest video lesson, or one whose review is due, on top of the phone's first screen. */
export function LessonCard({ username }: { username: string }) {
  const [now] = useState(() => Date.now())
  const suggestion = useLessonSuggestion(username, now)
  if (!suggestion) return null
  const { kind, lesson, part } = suggestion
  return (
    <a
      href={lessonHref(username, lesson.id, part)}
      className="ph-card ph-lesson flex items-center gap-3.5"
    >
      <span className="ph-lesson-board shrink-0">
        <MiniBoard fen={lesson.entryFen} orientation={partColor(lesson, part)} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-5 font-bold text-(--ph-main)">
          {t(`lessons.card.${kind}`)}
        </span>
        <span className="ph-lesson-title text-lg leading-6 font-bold">
          {localText(lesson.title)}
        </span>
      </span>
    </a>
  )
}
