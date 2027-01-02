import { useEffect, useState, type FormEvent } from 'react'
import { channels } from '../../config/video-lessons.json'
import { channelRequestUrl, parseChannelLink } from '../core/lessons/channels'
import { readRequests, REQUESTS_URL, type LessonRequestStatus } from '../core/lessons/requests'
import type { LessonEntry } from '../core/lessons/types'
import { lessonRequestUrl, readCurationConfig, videoIdFromLink } from '../core/lessons/videos'
import { readFresh } from '../db/siteData'
import { t } from '../i18n'
import { formatDate } from './format'
import { routeHref } from './router'

const BOX = 'rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm'
const SHOWN_REQUESTS = 5

const STATE_STYLES: Record<LessonRequestStatus['state'], string> = {
  working: 'text-sky-300',
  waiting: 'text-amber-300',
  published: 'text-emerald-300',
  rejected: 'text-slate-400',
}

const openTab = (url: string) => window.open(url, '_blank', 'noopener,noreferrer')

/** True only in the Android build; the website is published again whenever the list changes. */
const inApp = import.meta.env.MODE === 'capacitor'
const CONFIG_URL =
  'https://raw.githubusercontent.com/Mswindler-Mert/Chess-Coach/main/config/video-lessons.json'

/** One text field with a button, for a link of some kind. */
function LinkForm({
  label,
  placeholder,
  button,
  error,
  initial = '',
  onSend,
}: {
  label: string
  placeholder: string
  button: string
  error: string
  initial?: string
  /** Returns whether the link was understood. */
  onSend: (link: string) => boolean
}) {
  const [link, setLink] = useState(initial)
  const [invalid, setInvalid] = useState(false)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setInvalid(!onSend(link))
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <input
          value={link}
          onChange={(e) => {
            setLink(e.target.value)
            setInvalid(false)
          }}
          inputMode="url"
          autoComplete="off"
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={invalid}
          className="min-h-11 min-w-0 flex-1 basis-56 rounded-lg border border-slate-600 bg-slate-950 px-3"
        />
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
        >
          {button}
        </button>
      </div>
      {invalid && (
        <p className="text-rose-400" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}

/**
 * Asks for a lesson from a YouTube link and shows how earlier requests went. Each button opens a
 * prefilled GitHub issue, which starts a workflow there.
 */
export function LessonRequest({
  username,
  videoId,
  lessons,
}: {
  username: string
  /** Filled in by the share sheet. */
  videoId: string | null
  lessons: readonly Pick<LessonEntry, 'id'>[]
}) {
  const [open, setOpen] = useState(videoId !== null)
  const [known, setKnown] = useState<string | null>(null)

  function onSend(link: string): boolean {
    const id = videoIdFromLink(link)
    if (!id) return false
    const lesson = lessons.find((l) => l.id === `yt-${id}`)
    setKnown(lesson?.id ?? null)
    if (!lesson) openTab(lessonRequestUrl(id))
    return true
  }

  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className={BOX}>
      <summary className="cursor-pointer font-semibold select-none">
        {t('lessons.request.title')}
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-slate-400">{t('lessons.request.intro')}</p>
        <LinkForm
          label={t('lessons.request.label')}
          placeholder="https://youtu.be/…"
          button={t('lessons.request.send')}
          error={t('lessons.request.invalid')}
          initial={videoId ? `https://youtu.be/${videoId}` : ''}
          onSend={onSend}
        />
        {known && (
          <a
            href={routeHref({ name: 'videos', username, lesson: known })}
            className="self-start font-semibold text-emerald-300 hover:underline"
          >
            {t('lessons.request.known')} →
          </a>
        )}
        {/* GitHub is only asked when the section is opened. */}
        {open && <RequestList />}
        {open && <ChannelList />}
      </div>
    </details>
  )
}

function RequestList() {
  const [requests, setRequests] = useState<LessonRequestStatus[]>([])

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      const response = await fetch(REQUESTS_URL, { signal: controller.signal })
      if (response.ok) setRequests(readRequests(await response.json()).slice(0, SHOWN_REQUESTS))
    }
    load().catch(() => {
      // Offline or over GitHub's hourly limit: the list is optional.
    })
    return () => controller.abort()
  }, [])

  if (requests.length === 0) return null
  return (
    <section className="flex flex-col gap-2 border-t border-slate-800 pt-3">
      <h2 className="font-semibold">{t('lessons.requests.title')}</h2>
      <ul className="flex flex-col gap-1">
        {requests.map(({ videoId, state, url, createdAt }) => (
          <li key={videoId}>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 flex-wrap items-center gap-x-3 hover:underline"
            >
              <span className="text-slate-400">{formatDate(Date.parse(createdAt))}</span>
              <span className="font-mono">{videoId}</span>
              <span className={`font-semibold ${STATE_STYLES[state]}`}>
                {t(`lessons.requests.${state}`)}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

function useFollowedChannels() {
  const [list, setList] = useState(channels)

  useEffect(() => {
    if (!inApp) return
    let active = true
    readFresh(CONFIG_URL, (json) => readCurationConfig(json).channels).then(
      (fresh) => {
        if (active && fresh) setList(fresh)
      },
      () => {
        // The built-in list stays.
      },
    )
    return () => {
      active = false
    }
  }, [])

  return list.filter((c) => c.enabled)
}

function ChannelList() {
  const followed = useFollowedChannels()

  function onAdd(link: string): boolean {
    const channel = parseChannelLink(link)
    if (channel) openTab(channelRequestUrl({ action: 'add', channel }))
    return channel !== null
  }

  return (
    <section className="flex flex-col gap-2 border-t border-slate-800 pt-3">
      <h2 className="font-semibold">{t('lessons.channels.title')}</h2>
      <p className="text-slate-400">{t('lessons.channels.intro')}</p>
      <ul className="flex flex-col">
        {followed.map(({ name, channelId }) => (
          <li key={channelId} className="flex min-h-11 items-center justify-between gap-3">
            <span className="min-w-0 truncate">{name}</span>
            <button
              type="button"
              onClick={() =>
                openTab(channelRequestUrl({ action: 'remove', channel: { id: channelId } }))
              }
              aria-label={t('lessons.channels.removeLabel', { name })}
              className="min-h-11 shrink-0 px-2 font-semibold text-slate-300 hover:text-rose-300"
            >
              {t('lessons.channels.remove')}
            </button>
          </li>
        ))}
      </ul>
      <LinkForm
        label={t('lessons.channels.label')}
        placeholder="https://www.youtube.com/@…"
        button={t('lessons.channels.add')}
        error={t('lessons.channels.invalid')}
        onSend={onAdd}
      />
    </section>
  )
}
