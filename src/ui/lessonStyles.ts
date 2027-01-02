import type { LessonPart, Soundness } from '../core/lessons/types'
import type { BilingualText } from '../core/openings/guides'
import { getLanguage } from '../i18n'
import { routeHref } from './router'

export const SOUNDNESS_STYLES: Record<Soundness, string> = {
  sound: 'border-lime-500/60 bg-lime-500/15 text-lime-200',
  risky: 'border-amber-500/70 bg-amber-500/20 text-amber-200',
  unsound: 'border-rose-500/70 bg-rose-500/20 text-rose-200',
}

/** Link to one part of a lesson. A plan has a single part, so its address names none. */
export const lessonHref = (username: string, lesson: string, part: LessonPart): string =>
  routeHref({ name: 'videos', username, lesson, ...(part === 'plan' ? {} : { role: part }) })

export const localText = (text: BilingualText): string =>
  getLanguage() === 'en' ? text.en : text.tr
