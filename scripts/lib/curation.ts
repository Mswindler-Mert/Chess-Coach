import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { curateLesson } from '../../src/core/lessons/curate'
import type { CuratedLesson, CurationEngine } from '../../src/core/lessons/draft'
import { readAnyLesson } from '../../src/core/lessons/schema'
import { isPlan, type Lesson, type LessonVideo } from '../../src/core/lessons/types'
import {
  branchFor,
  idsInBranches,
  parseFeed,
  plainTitle,
  selectVideos,
  videoIdFromLink,
  type CurationConfig,
} from '../../src/core/lessons/videos'
import { explainRejection } from '../../src/core/lessons/requests'
import { PROMPT_VERSION, readVideo } from './gemini'
import { readLessonFiles, writeJson, writeLessonIndex } from './lessonFiles'
import {
  addTry,
  exhaustedReader,
  finishedIds,
  loadQuotaDays,
  loadReadLog,
  markQuotaDay,
  readToday,
  saveReadLog,
  utcDay,
} from './readLog'

// The steps of the pipeline. Each one only reads what the step before left in `work`, so they can
// run as separate jobs with separate rights: find → read (key) → check → open the PR (write).

export type Log = (line: string) => void

/** Why a request gave no lesson, for the comment on its issue. */
export const ANSWER = 'answer.md'
export const writeAnswer = async (work: string, errors: readonly string[]): Promise<void> => {
  await mkdir(work, { recursive: true })
  await writeFile(join(work, ANSWER), `${explainRejection(errors)}\n`)
}

const VIDEOS = 'videos.json'
/** Kept between runs by the workflow; see `readLog.ts`. */
export const READ_LOG = 'read-log.json'
const readsFile = (id: string) => `reads-${id}.json`

const readJson = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8'))
const readVideos = async (work: string) => (await readJson(join(work, VIDEOS))) as LessonVideo[]

const feedUrl = (query: string) => `https://www.youtube.com/feeds/videos.xml?${query}`

async function channelVideos(
  { name, channelId }: CurationConfig['channels'][number],
  fetcher: typeof fetch,
  log: Log,
): Promise<LessonVideo[]> {
  // The UULF list is the channel's uploads without Shorts and streams. It is not documented, so
  // fall back to the plain feed when it is missing.
  for (const query of [`playlist_id=UULF${channelId.slice(2)}`, `channel_id=${channelId}`]) {
    try {
      const response = await fetcher(feedUrl(query))
      if (response.ok) return parseFeed(await response.text(), name)
      log(`${name}: feed answered HTTP ${response.status}`)
    } catch {
      log(`${name}: feed could not be reached`)
    }
  }
  return []
}

export interface FindOptions {
  work: string
  config: CurationConfig
  fetch: typeof fetch
  now: number
  log: Log
  lessonsDir?: string
  /** A pasted link: read just this video instead of looking at the channels. */
  link?: string
  /** Output of `git ls-remote --heads`: videos that already had a PR, merged or not. */
  branches?: string
  /** Branches of the open PRs: a video waiting there is not read again, not even on request. */
  openBranches?: string
}

/** Step 1: decides which videos to read. Needs no key and no rights. */
export async function findVideos(options: FindOptions): Promise<LessonVideo[]> {
  const { work, config, log, link } = options
  const lessons = await readLessonFiles(options.lessonsDir)
  const published = new Set(lessons.map((l) => l.file.replace(/^yt-|\.json$/g, '')))
  let videos: LessonVideo[]
  if (link) {
    const id = videoIdFromLink(link)
    if (!id) throw new Error('that is not a link to a YouTube video')
    if (published.has(id)) throw new Error(`video ${id} already has a lesson`)
    if (idsInBranches(options.openBranches ?? '').has(id)) {
      throw new Error(`video ${id} already waits in a pull request`)
    }
    const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)
    const response = await options.fetch(`https://www.youtube.com/oembed?format=json&url=${watch}`)
    if (!response.ok) throw new Error(`video ${id} is not public (HTTP ${response.status})`)
    const about = (await response.json()) as { title?: string; author_name?: string }
    videos = [
      {
        id,
        title: plainTitle(about.title ?? ''),
        channel: plainTitle(about.author_name ?? '', 90),
        publishedAt: null,
      },
    ]
  } else {
    const found: LessonVideo[] = []
    for (const channel of config.channels.filter((c) => c.enabled)) {
      found.push(...(await channelVideos(channel, options.fetch, log)))
    }
    const readLogPath = join(work, READ_LOG)
    const [readLog, quota] = await Promise.all([
      loadReadLog(readLogPath),
      loadQuotaDays(readLogPath),
    ])
    const blocked = exhaustedReader(quota, config.readers, options.now)
    if (blocked) {
      videos = []
      log(`quota already exhausted today for ${blocked}; skipping channel scan`)
    } else {
      const waiting = [options.branches, options.openBranches].flatMap((text) => [
        ...idsInBranches(text ?? ''),
      ])
      const known = new Set([...published, ...waiting, ...finishedIds(readLog)])
      const left = config.maxVideosPerDay - readToday(readLog, options.now)
      videos = selectVideos(found, config, known, options.now, left)
      log(`${found.length} videos in the feeds, ${videos.length} to read`)
    }
  }
  await mkdir(work, { recursive: true })
  await writeFile(join(work, VIDEOS), JSON.stringify(videos, null, 2))
  return videos
}

/** All readings of a run together; the job itself is stopped after 45 minutes. */
export const READ_BUDGET_MS = 40 * 60_000

export interface ReadOptions {
  work: string
  config: CurationConfig
  fetch: typeof fetch
  apiKey: string
  sleep: (ms: number) => Promise<void>
  log: Log
  /** For the day written into the log; tests set it. */
  clock?: () => number
}

/**
 * Step 2: two independent readings per video. The only step that sees the key. Returns how many
 * videos could be read.
 */
export async function readTwice(options: ReadOptions): Promise<number> {
  let done = 0
  const failures: string[] = []
  const { work, config, log } = options
  const now = () => (options.clock ?? Date.now)()
  const end = Date.now() + READ_BUDGET_MS
  const readLogPath = join(work, READ_LOG)
  // Saved after every video, so a run that is cut off still remembers what it did.
  let [readLog, quota] = await Promise.all([loadReadLog(readLogPath), loadQuotaDays(readLogPath)])
  const remember = async (id: string, read: boolean) => {
    const timestamp = now()
    readLog = addTry(readLog, id, read, timestamp)
    const today = utcDay(timestamp)
    const active = Object.fromEntries(Object.entries(quota).filter(([, d]) => d === today))
    await saveReadLog(readLogPath, readLog, active)
  }
  const videos = await readVideos(work)
  const blocked = exhaustedReader(quota, config.readers, now())
  if (blocked) {
    const message = `Gemini answered HTTP 429 for ${blocked}: quota already exhausted today`
    for (const { id } of videos) {
      await writeFile(join(work, readsFile(id)), JSON.stringify({ error: message }))
    }
    failures.push(message)
    log(`stopped: ${message}`)
    await writeAnswer(work, failures)
    return 0
  }
  for (const [i, { id }] of videos.entries()) {
    // An even share of the time that is left, so one slow video cannot use up the others' turn.
    const deadline = Date.now() + Math.floor((end - Date.now()) / (videos.length - i))
    let activeModel: string = config.readers[0]
    try {
      const reads: unknown[] = []
      for (const model of config.readers) {
        activeModel = model
        const started = Date.now()
        const request = { videoId: id, model, maxSeconds: config.maxVideoSeconds }
        reads.push(await readVideo(request, { ...options, deadline }))
        log(`${id}: ${model} took ${Math.round((Date.now() - started) / 1000)} s`)
      }
      await writeFile(join(work, readsFile(id)), JSON.stringify({ reads }, null, 2))
      await remember(id, true)
      log(`${id}: read twice`)
      done++
    } catch (error) {
      // One bad video must not stop the others, except when the daily quota is used up.
      const message = error instanceof Error ? error.message : 'unknown problem'
      await writeFile(join(work, readsFile(id)), JSON.stringify({ error: message }))
      failures.push(message)
      log(`${id}: ${message}`)
      if (message.includes('HTTP 429')) {
        // Stop before burning quota on more videos, and leave every skipped video with a reads file
        // (and no logged try) so downstream steps still work cleanly.
        for (const rest of videos.slice(i + 1)) {
          await writeFile(join(work, readsFile(rest.id)), JSON.stringify({ error: message }))
        }
        quota = markQuotaDay(quota, activeModel, now())
        await saveReadLog(readLogPath, readLog, quota)
        break
      }
      await remember(id, false)
    }
  }
  if (done === 0) await writeAnswer(work, failures)
  return done
}

export interface CheckOptions {
  work: string
  /** Where the finished lessons, the new index and the PR texts go. */
  out: string
  engine: CurationEngine & { newGame: () => Promise<void> }
  today: string
  run: string
  log: Log
  lessonsDir?: string
}

export interface CheckSummary {
  accepted: string[]
  rejected: { id: string; errors: string[] }[]
  branch: string | null
}

/** Step 3: the validation lock. Needs no key and no rights, and trusts nothing it reads. */
export async function checkReads(options: CheckOptions): Promise<CheckSummary> {
  const { work, out, engine, today, log } = options
  await mkdir(out, { recursive: true })
  const accepted: CuratedLesson[] = []
  const rejected: { video: LessonVideo; errors: string[] }[] = []
  for (const video of await readVideos(work)) {
    let answer: { reads?: unknown[]; error?: string }
    try {
      answer = (await readJson(join(work, readsFile(video.id)))) as typeof answer
    } catch {
      answer = { error: 'was not read' }
    }
    await engine.newGame()
    const result = answer.error
      ? { ok: false as const, errors: [answer.error] }
      : await curateLesson(video, answer.reads ?? [], engine, {
          promptVersion: PROMPT_VERSION,
          today,
        })
    if (result.ok) {
      accepted.push(result.value)
      await writeJson(join(out, `${result.value.lesson.id}.json`), result.value.lesson)
      log(`✓ ${video.id} (${result.value.lesson.soundness})`)
    } else {
      rejected.push({ video, errors: result.errors })
      log(`✗ ${video.id}: ${result.errors.join('; ')}`)
    }
  }
  if (accepted.length > 0) {
    const current = (await readLessonFiles(options.lessonsDir)).flatMap(({ json }): Lesson[] => {
      const read = readAnyLesson(json)
      return read.ok ? [read.value] : []
    })
    await writeLessonIndex([...current, ...accepted.map((a) => a.lesson)], out)
  }
  await writeFile(join(out, 'report.md'), report(accepted, rejected))
  if (accepted.length === 0) {
    await writeAnswer(
      work,
      rejected.flatMap((r) => r.errors),
    )
  }
  return {
    accepted: accepted.map((a) => a.lesson.id),
    rejected: rejected.map(({ video, errors }) => ({ id: video.id, errors })),
    branch:
      accepted.length > 0
        ? branchFor(
            accepted.map((a) => a.lesson.video!.id),
            options.run,
          )
        : null,
  }
}

/** Makes a stranger's text harmless in Markdown: no links, mentions, tables or HTML. */
export const safeMarkdown = (text: string): string =>
  text.replace(/[\r\n]+/g, ' ').replace(/[\\`*_{}[\]()<>#|~!@:&]/g, (c) => `&#${c.charCodeAt(0)};`)

function report(
  accepted: readonly CuratedLesson[],
  rejected: readonly { video: LessonVideo; errors: string[] }[],
): string {
  const link = (video: LessonVideo) =>
    `[${safeMarkdown(video.title)}](https://www.youtube.com/watch?v=${video.id}) · ${safeMarkdown(video.channel)}`
  const list = (items: readonly string[]) => items.map((i) => `  - ${safeMarkdown(i)}`).join('\n')
  const sections = accepted.map(({ lesson, moves, dropped, replaced }) => {
    const rows = moves.map(
      (m) =>
        `| ${m.path.replace(/[[\]]/g, ' ').trim()} | ${m.san} | ${m.side} | ${m.loss.toFixed(0)} | ${m.trapWin.toFixed(0)} |`,
    )
    return [
      `### ${isPlan(lesson) ? 'Plan' : 'Tuzak'}: ${safeMarkdown(lesson.title.tr)} (${lesson.soundness})`,
      link(lesson.video!),
      `- **Fikir:** ${safeMarkdown(lesson.idea.tr)}`,
      `- **Kural:** ${safeMarkdown(lesson.takeaway.tr)}`,
      isPlan(lesson)
        ? `- **Sonra ne yapacaksın:**\n${list(lesson.next.map((step) => step.tr))}`
        : '',
      dropped.length > 0 ? `- **Atılan hatlar:**\n${list(dropped)}` : '',
      replaced.length > 0
        ? `- **Tahtaya uymadığı için değiştirilen notlar:**\n${list(replaced)}`
        : '',
      '',
      '<details><summary>Motor tablosu (kazanma şansı kaybı, %)</summary>',
      '',
      '| Yer | Hamle | Taraf | Kayıp | Öğreten tarafın şansı |',
      '| --- | --- | --- | --- | --- |',
      ...rows,
      '',
      '</details>',
    ]
      .filter((l, i) => l !== '' || i > 6)
      .join('\n')
  })
  return [
    `## Video dersleri: ${accepted.length} yeni, ${rejected.length} elendi`,
    '',
    'Hamleler iki bağımsız okumada aynı çıktı ve Stockfish kontrolünden geçti. **Metinlere sen bak:** ' +
      'fikir, kural ve “sonra ne yapacaksın” cümlelerini motor denetleyemez.',
    '',
    ...sections.flatMap((s) => [s, '']),
    ...(rejected.length > 0
      ? ['### Elenenler', ...rejected.map((r) => `- ${link(r.video)}\n${list(r.errors)}`), '']
      : []),
  ].join('\n')
}
