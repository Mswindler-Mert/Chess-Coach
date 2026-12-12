import { useEffect, useState, type FormEvent } from 'react'
import { summarizeImport } from '../../core/games/importReview'
import {
  confirmImport,
  prepareImport,
  type ImportPrepareResult,
  type ImportPreview,
} from '../../db/importGame'
import { locale, t } from '../../i18n'
import { navigate, routeHref } from '../router'

export interface ImportPageProps {
  gameId?: string
  url?: string
  username?: string
  pgn?: string
  tcn?: string
  headers?: string
  timestamps?: string
  analyze?: boolean
}

export function ImportPage(props: ImportPageProps) {
  const [activeUsername, setActiveUsername] = useState(props.username)
  const [attempt, setAttempt] = useState(0)

  const handleSubmitUsername = (username: string) => {
    setActiveUsername(username)
    setAttempt((n) => n + 1)
  }

  const handleRetry = () => {
    setAttempt((n) => n + 1)
  }

  return (
    <ImportRunner
      key={`${activeUsername ?? ''}:${attempt}`}
      {...props}
      username={activeUsername}
      onSubmitUsername={handleSubmitUsername}
      onRetry={handleRetry}
    />
  )
}

function ImportRunner(
  props: ImportPageProps & {
    onSubmitUsername: (username: string) => void
    onRetry: () => void
  },
) {
  const [result, setResult] = useState<ImportPrepareResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [manualUser, setManualUser] = useState(props.username ?? '')

  useEffect(() => {
    let cancelled = false

    void prepareImport({
      ...(props.gameId ? { gameId: props.gameId } : {}),
      ...(props.url ? { url: props.url } : {}),
      ...(props.username ? { username: props.username } : {}),
      ...(props.pgn ? { pgn: props.pgn } : {}),
      ...(props.tcn ? { tcn: props.tcn } : {}),
      ...(props.headers ? { headers: props.headers } : {}),
      ...(props.timestamps ? { timestamps: props.timestamps } : {}),
    })
      .then((res) => {
        if (cancelled) return
        if (res.status === 'existing') {
          // Already stored: nothing to save, just open it.
          navigate({
            name: 'game',
            username: res.game.username,
            id: res.game.id,
            ...(props.analyze !== false ? { analyze: true } : {}),
          })
          return
        }
        setResult(res)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : String(err))
      })

    return () => {
      cancelled = true
    }
  }, [
    props.gameId,
    props.url,
    props.username,
    props.pgn,
    props.tcn,
    props.headers,
    props.timestamps,
    props.analyze,
  ])

  const handleConfirm = (preview: ImportPreview) => {
    setSaving(true)
    confirmImport(preview)
      .then((game) => {
        navigate({
          name: 'game',
          username: game.username,
          id: game.id,
          ...(props.analyze !== false ? { analyze: true } : {}),
        })
      })
      .catch((err: unknown) => {
        setSaving(false)
        setError(err instanceof Error ? err.message : String(err))
      })
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = manualUser.trim()
    if (!trimmed) return
    props.onSubmitUsername(trimmed)
  }

  return (
    <section className="mx-auto flex w-full max-w-lg flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
      <div className="flex items-center gap-2.5">
        <span className="text-2xl" aria-hidden="true">
          ♞
        </span>
        <h1 className="font-serif text-xl font-bold text-slate-100">{t('import.title')}</h1>
      </div>

      {result?.status === 'preview' && !error && (
        <ImportConfirm
          preview={result}
          saving={saving}
          onConfirm={() => handleConfirm(result)}
          onCancel={() => navigate({ name: 'home' })}
        />
      )}

      {result?.status === 'too-large' && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-amber-200" role="alert">
            {t('import.tooLarge')}
          </p>
          <a
            href={routeHref({ name: 'home' })}
            className="self-start text-sm text-emerald-400 hover:underline"
          >
            ← {t('import.backHome')}
          </a>
        </div>
      )}

      {!result && !error && (
        <div className="flex items-center gap-3 text-sm text-slate-300" role="status">
          <span className="inline-block size-4 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
          <span>{t('import.loading')}</span>
        </div>
      )}

      {result?.status === 'needs-username' && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <p className="text-sm text-slate-300">{t('import.needsUsername')}</p>
          <label className="flex flex-col gap-1.5 text-xs text-slate-400">
            <span>{t('import.usernameLabel')}</span>
            <input
              type="text"
              value={manualUser}
              onChange={(e) => setManualUser(e.target.value)}
              placeholder={t('import.usernamePlaceholder')}
              autoFocus
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-emerald-500"
            />
          </label>
          <button
            type="submit"
            className="min-h-10 self-start rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            {t('import.submit')}
          </button>
        </form>
      )}

      {result?.status === 'not-found-in-api' && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-amber-200">
            {t('import.notFound', { username: result.username, gameId: result.gameId })}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={props.onRetry}
              className="min-h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              {t('import.retry')}
            </button>
            <a
              href={routeHref({ name: 'home' })}
              className="flex min-h-10 items-center rounded-lg border border-slate-700 px-4 text-sm text-slate-300 hover:bg-slate-800"
            >
              {t('import.backHome')}
            </a>
          </div>
        </div>
      )}

      {error && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-rose-400" role="alert">
            {t('import.error', { message: error })}
          </p>
          <a
            href={routeHref({ name: 'home' })}
            className="self-start text-sm text-emerald-400 hover:underline"
          >
            ← {t('import.backHome')}
          </a>
        </div>
      )}
    </section>
  )
}

function ImportConfirm({
  preview,
  saving,
  onConfirm,
  onCancel,
}: {
  preview: ImportPreview
  saving: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const summary = summarizeImport(preview.game)
  const date = new Date(summary.endTime).toLocaleString(locale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const player = (p: { username: string; rating: number }) =>
    p.rating > 0 ? `${p.username} (${p.rating})` : p.username

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-300">{t('import.confirmIntro')}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm">
        <dt className="text-slate-400">{t('import.summary.white')}</dt>
        <dd className="min-w-0 break-words text-slate-100">{player(summary.white)}</dd>
        <dt className="text-slate-400">{t('import.summary.black')}</dt>
        <dd className="min-w-0 break-words text-slate-100">{player(summary.black)}</dd>
        <dt className="text-slate-400">{t('import.summary.result')}</dt>
        <dd className="font-mono text-slate-100">{summary.result}</dd>
        {summary.moves !== null && (
          <>
            <dt className="text-slate-400">{t('import.summary.moves')}</dt>
            <dd className="text-slate-100">{summary.moves}</dd>
          </>
        )}
        <dt className="text-slate-400">{t('import.summary.date')}</dt>
        <dd className="text-slate-100">{date}</dd>
        <dt className="text-slate-400">{t('import.summary.timeClass')}</dt>
        <dd className="text-slate-100">{t(`timeClass.${summary.timeClass}`)}</dd>
        {summary.opening && (
          <>
            <dt className="text-slate-400">{t('import.summary.opening')}</dt>
            <dd className="min-w-0 break-words text-slate-100">{summary.opening}</dd>
          </>
        )}
      </dl>

      {preview.match === 'none' ? (
        <p
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200"
          role="alert"
        >
          {t('import.foreignWarning', { owner: preview.game.username })}
        </p>
      ) : (
        <p className="text-sm text-slate-300">
          {t(preview.match === 'known' ? 'import.account' : 'import.newAccount', {
            username: preview.game.username,
          })}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={saving}
          autoFocus
          className="min-h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
        >
          {saving ? t('import.saving') : t('import.confirm')}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="min-h-10 rounded-lg border border-slate-700 px-4 text-sm text-slate-300 hover:bg-slate-800"
        >
          {t('import.cancel')}
        </button>
      </div>
    </div>
  )
}
