import { isVideoId } from './schema'
import { LESSON_REQUEST_TITLE } from './videos'

/**
 * Where a requested lesson stands. The workflow answers every request with a comment: it stays open
 * with a finished lesson that waits for approval, and is closed as "not planned" without one.
 */
export type RequestState = 'working' | 'waiting' | 'published' | 'rejected'

export interface LessonRequestStatus {
  videoId: string
  state: RequestState
  /** The issue, with the reason or the link to the pull request. */
  url: string
  createdAt: string
}

const OWNER = 'Mswindler-Mert'

/** Public list of the owner's requests; needs no key. */
export const REQUESTS_URL = `https://api.github.com/repos/${OWNER}/Chess-Coach/issues?state=all&creator=${OWNER}&per_page=50`

/** Lesson requests in GitHub's list of issues, newest first, one per video. */
export function readRequests(input: unknown): LessonRequestStatus[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const requests: LessonRequestStatus[] = []
  for (const item of input) {
    const issue = (item ?? {}) as Record<string, unknown>
    const { title, html_url: url, created_at: createdAt } = issue
    if (typeof title !== 'string' || typeof url !== 'string' || typeof createdAt !== 'string') {
      continue
    }
    if (!title.startsWith(LESSON_REQUEST_TITLE)) continue
    const videoId = title.slice(LESSON_REQUEST_TITLE.length).trim()
    if (!isVideoId(videoId) || seen.has(videoId)) continue
    if (!url.startsWith(`https://github.com/${OWNER}/Chess-Coach/issues/`)) continue
    seen.add(videoId)
    const state: RequestState =
      issue.state === 'closed'
        ? issue.state_reason === 'completed'
          ? 'published'
          : 'rejected'
        : typeof issue.comments === 'number' && issue.comments > 0
          ? 'waiting'
          : 'working'
    requests.push({ videoId, state, url, createdAt })
  }
  return requests
}

const REASONS: readonly [RegExp, string][] = [
  [/HTTP 429/, 'Günlük ücretsiz okuma hakkı doldu. Yarın yeniden gönder.'],
  [
    /HTTP 5\d\d|could not be reached|no answer in time|no time left/,
    'Videoyu okuyan servis cevap vermedi. Biraz sonra yeniden gönder.',
  ],
  [/already has a lesson/, 'Bu videonun dersi zaten var.'],
  [/already waits in/, 'Bu videonun dersi hazır, GitHub’da onayını bekliyor.'],
  [/is not public/, 'Video herkese açık değil ya da silinmiş.'],
  [/not a link/, 'Bu bir YouTube video linki değil.'],
  [
    /does not show one clear trap or plan/,
    'Videoda tek ve net bir açılış tuzağı ya da planı bulunamadı.',
  ],
  [/disagree on the lesson/, 'İki okuma videonun tuzak mı plan mı öğrettiğinde anlaşamadı.'],
  [
    /disagree on who plays the plan|share no whole line/,
    'İki okuma açılışın aynı hamlelerini vermedi.',
  ],
  [
    /readings disagree|share no correct answer/,
    'İki okuma aynı hamleleri vermedi. Videoda birden çok tuzak olabilir.',
  ],
  [
    /plan has a better move/,
    'Videoda öğretilen hamlelerden biri Stockfish’e göre yeterince iyi değil.',
  ],
  [/plan ends badly/, 'Videodaki plan Stockfish’e göre kötü bir konumla bitiyor.'],
  [
    /(?:setup|lines)\S* \S+: the other side blunders/,
    'Videodaki plan ancak rakip büyük bir hata yaparsa işliyor.',
  ],
  [/refute: must have/, 'Video tuzağa karşı doğru cevabı göstermiyor.'],
  [/bait is not a real mistake/, 'Tuzağa düşüren hamle Stockfish’e göre gerçek bir hata değil.'],
  [/punishment/, 'Videodaki ceza Stockfish’e göre en iyi devam değil ya da bir şey kazandırmıyor.'],
  [
    /answer is not the best move|other side blunders/,
    'Videodaki savunma Stockfish’e göre yeterli değil.',
  ],
  [/not legal/, 'Okunan hamlelerden biri tahtada mümkün değil.'],
]

/** Why there is no lesson, in the owner's language, for the comment on the request. */
export function explainRejection(errors: readonly string[]): string {
  const text = errors.join('\n')
  return REASONS.find(([pattern]) => pattern.test(text))?.[1] ?? 'Video derse çevrilemedi.'
}
