import { LESSON_REQUEST_TITLE, lessonRequestUrl, videoIdFromLink } from '../src/core/lessons/videos'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { check as checkFormat, resolveConfig } from 'prettier'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  checkReads,
  findVideos,
  READ_BUDGET_MS,
  readTwice,
  safeMarkdown,
} from '../scripts/lib/curation'
import { startCurationEngine } from '../scripts/lib/curationEngine'
import { changeChannels } from '../scripts/lib/channels'
import { addChannel, CHANNEL_REQUEST_TITLE } from '../src/core/lessons/channels'
import {
  ANSWER_SCHEMA,
  geminiAnswer,
  geminiBody,
  networkCode,
  readVideo,
} from '../scripts/lib/gemini'
import { mockFetch } from '../scripts/lib/mockFetch'
import { slowFetch } from '../scripts/lib/slowFetch'
import {
  NOTHING_TO_TEACH,
  readDraft,
  readLessonIndex,
  readPlanDraft,
} from '../src/core/lessons/schema'
import { isPlan, type VideoLesson } from '../src/core/lessons/types'
import { checkLessonFile } from '../src/core/lessons/verify'
import { readCurationConfig } from '../src/core/lessons/videos'

// Written by hand in the documented response format; no live API was called for them.
const MOCK = 'tests/fixtures/curation'
const NOW = Date.parse('2026-12-24T00:00:00Z')
const readJson = async (path: string) => JSON.parse(await readFile(path, 'utf8')) as unknown
const config = readCurationConfig(await readJson(join(MOCK, 'config.json')))
const quiet = () => {}
const sleep = async () => {}

describe('curation pipeline with recorded answers', { timeout: 60_000 }, () => {
  let engine: Awaited<ReturnType<typeof startCurationEngine>>
  let work: string
  beforeAll(async () => {
    // Shallower than the real run (16) to keep the suite quick.
    engine = await startCurationEngine(12)
    work = await mkdtemp(join(tmpdir(), 'curation-test-'))
  })
  afterAll(async () => {
    engine.terminate()
    await rm(work, { recursive: true })
  })

  const check = (dir: string) =>
    checkReads({
      work: dir,
      out: join(dir, 'lessons'),
      engine,
      today: '2026-12-24',
      run: '7',
      log: quiet,
    })

  it('goes from the feeds to a checked lesson and a report', async () => {
    const calls: string[] = []
    const fetcher = mockFetch(MOCK, calls)
    const videos = await findVideos({ work, config, fetch: fetcher, now: NOW, log: quiet })
    expect(videos.map((v) => v.id)).toEqual(['elephantAAA', 'disagreeBBB', 'inventedCCC'])
    expect(await readTwice({ work, config, fetch: fetcher, apiKey: 'k', sleep, log: quiet })).toBe(
      3,
    )
    expect(calls.filter((url) => url.includes('generativelanguage'))).toHaveLength(6)

    const summary = await check(work)
    expect(summary.accepted).toEqual(['yt-elephantAAA'])
    expect(summary.branch).toBe('video-ders/elephantAAA/7')
    expect(summary.rejected.map((r) => [r.id, r.errors[0]])).toEqual([
      ['disagreeBBB', expect.stringContaining('disagree on the setup')],
      ['inventedCCC', expect.stringContaining('not a real mistake')],
    ])

    const out = join(work, 'lessons')
    expect((await readdir(out)).sort()).toEqual(['index.json', 'report.md', 'yt-elephantAAA.json'])
    const file = checkLessonFile(await readJson(join(out, 'yt-elephantAAA.json')))
    expect(file.errors).toEqual([])
    const lesson = file.lesson as VideoLesson
    expect(lesson.soundness).toBe('sound')
    expect(lesson.attack).toHaveLength(1)
    // The recorded note claims a knight on e5 that is not there.
    expect(lesson.attack[0]!.moves[2]!.note.tr).toBe('Fil, d8 karesinde taş alır (Bxd8).')
    const index = readLessonIndex(await readJson(join(out, 'index.json')))
    expect(index.ok && index.value.lessons.map((l) => l.id)).toContain('yt-elephantAAA')
    expect(index.ok && index.value.lessons.length).toBeGreaterThan(3)
    // Publishing a trap must not push the plans out of the list.
    expect(index.ok && index.value.lessons.some(isPlan)).toBe(true)

    const report = await readFile(join(out, 'report.md'), 'utf8')
    expect(report).not.toMatch(/@everyone|evil\.example|<img/)
    expect(report).toContain('Elenenler')
  })

  it('reads one pasted link; a video without a trap gives no pull request', async () => {
    const dir = await mkdtemp(join(work, 'manual-'))
    const options = { work: dir, config, fetch: mockFetch(MOCK), now: NOW, log: quiet }
    const [video] = await findVideos({ ...options, link: 'https://youtu.be/notrapDDDDD' })
    expect(video).toMatchObject({ id: 'notrapDDDDD', publishedAt: null })
    await readTwice({ ...options, apiKey: 'k', sleep })
    const summary = await check(dir)
    expect(summary).toMatchObject({ accepted: [], branch: null })
    expect(await readdir(join(dir, 'lessons'))).toEqual(['report.md'])
    await expect(findVideos({ ...options, link: 'https://evil.example/x' })).rejects.toThrow('link')
    await expect(findVideos({ ...options, link: 'privateEEEE' })).rejects.toThrow('not public')
    // What the workflow tells the person who asked.
    expect(await readFile(join(dir, 'answer.md'), 'utf8')).toMatch(/tek ve net bir açılış tuzağı/)
  })

  it('turns a video about an opening into a plan', async () => {
    const dir = await mkdtemp(join(work, 'plan-'))
    const options = { work: dir, config, fetch: mockFetch(MOCK), now: NOW, log: quiet }
    await findVideos({ ...options, link: 'https://youtu.be/scotchEEEEE' })
    await readTwice({ ...options, apiKey: 'k', sleep })
    expect((await check(dir)).accepted).toEqual(['yt-scotchEEEEE'])

    const out = join(dir, 'lessons')
    const { lesson, errors } = checkLessonFile(await readJson(join(out, 'yt-scotchEEEEE.json')))
    expect(errors).toEqual([])
    if (!lesson || !isPlan(lesson)) throw new Error('not a plan')
    expect(lesson).toMatchObject({ side: 'white', soundness: 'sound' })
    expect(lesson.setup.map((m) => m.san).join(' ')).toBe('e4 e5 Nf3 Nc6 d4 exd4 Nxd4')
    // The second reading stops the 4…Bc5 line a move earlier.
    expect(lesson.lines.map((l) => [l.moves[0]!.san, l.moves.length])).toEqual([
      ['Nf6', 12],
      ['Bc5', 6],
      ['Nxd4', 10],
    ])
    expect(lesson.lines[1]!.moves[1]!.note.en).not.toContain('e5')
    const index = readLessonIndex(await readJson(join(out, 'index.json')))
    expect(index.ok && index.value.lessons.find((l) => l.id === 'yt-scotchEEEEE')).toMatchObject({
      kind: 'plan',
    })
    const report = await readFile(join(out, 'report.md'), 'utf8')
    expect(report).toContain('### Plan: ')
    // No engine can judge the advice, so the person who approves the lesson must see it.
    expect(report).toContain('Sonra ne yapacaksın')
  })

  it('skips videos that already wait in a pull request', async () => {
    const dir = await mkdtemp(join(work, 'known-'))
    const branches = '1\trefs/heads/video-ders/elephantAAA_disagreeBBB/3'
    const options = { work: dir, config, fetch: mockFetch(MOCK), now: NOW, log: quiet, branches }
    expect((await findVideos(options)).map((v) => v.id)).toEqual(['inventedCCC'])
  })

  it('survives a failed or tampered reading', async () => {
    const dir = await mkdtemp(join(work, 'broken-'))
    const ids = ['httpfailed1', 'tamperedXXX', 'missingXXXX']
    const videos = ids.map((id) => ({ id, title: 't', channel: 'c', publishedAt: null }))
    await writeFile(join(dir, 'videos.json'), JSON.stringify(videos.slice(0, 1)))
    const read = { work: dir, config, fetch: mockFetch(MOCK), apiKey: 'k', sleep, log: quiet }
    expect(await readTwice(read)).toBe(0)
    await writeFile(join(dir, 'videos.json'), JSON.stringify(videos))
    await writeFile(join(dir, 'reads-tamperedXXX.json'), '{"reads":[{"found":true},"rm -rf"]}')
    const summary = await check(dir)
    expect(summary.accepted).toEqual([])
    expect(summary.rejected.map((r) => r.errors[0])).toEqual([
      expect.stringContaining('HTTP 404'),
      expect.stringContaining('reading 1'),
      'was not read',
    ])
  })
})

describe('Gemini client', () => {
  const request = { videoId: 'abcdefghijk', model: 'm', maxSeconds: 1200 }
  const rest = { apiKey: 'secret-key', sleep, log: quiet, deadline: Infinity }
  const ok = (text: string) =>
    Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] })

  it('sends the video, a time limit and the answer schema', () => {
    const body = geminiBody(request)
    expect(body.contents[0]!.parts[0]).toEqual({
      fileData: { fileUri: 'https://www.youtube.com/watch?v=abcdefghijk' },
      videoMetadata: { startOffset: '0s', endOffset: '1200s' },
    })
    expect(body.generationConfig.responseJsonSchema).toBe(ANSWER_SCHEMA)
  })

  it('leaves the model no field to skip, except the time of a move', () => {
    const optional: string[] = []
    const visit = (schema: unknown, path: string) => {
      const { properties, required, items } = schema as {
        properties?: Record<string, unknown>
        required?: string[]
        items?: unknown
      }
      if (items) visit(items, `${path}[]`)
      for (const [name, child] of Object.entries(properties ?? {})) {
        if (!required?.includes(name)) optional.push(`${path}.${name}`)
        visit(child, `${path}.${name}`)
      }
    }
    visit(ANSWER_SCHEMA, '')
    expect(optional).toEqual([
      '.setup[].timestampSec',
      '.attack[].moves[].timestampSec',
      '.refute[].moves[].timestampSec',
      '.lines[].moves[].timestampSec',
    ])
  })

  it('takes an answer full of empty fields as "nothing to teach"', () => {
    const none = { tr: '', en: '' }
    const empty = { title: none, opening: none, idea: none, takeaway: none }
    const lists = { side: 'white', setup: [], attack: [], refute: [], lines: [], next: [] }
    const answer = { kind: 'none', ...empty, ...lists }
    for (const read of [readDraft(answer), readPlanDraft(answer)]) {
      expect(read).toEqual({ ok: false, errors: [NOTHING_TO_TEACH] })
    }
  })

  it('keeps the key out of addresses and error messages', async () => {
    const fetcher = vi.fn<() => Promise<Response>>(
      async () => new Response('key secret-key is bad', { status: 400 }),
    )
    const deps = { ...rest, fetch: fetcher as unknown as typeof fetch }
    const error = await readVideo(request, deps).catch((e: Error) => e)
    expect(String(error)).toContain('HTTP 400')
    expect(String(error)).not.toContain('secret-key')
    expect(JSON.stringify(fetcher.mock.calls.map((call: unknown[]) => call[0]))).not.toContain(
      'secret-key',
    )
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('waits and tries again when the service is busy, but not forever', async () => {
    const answers = [new Response('', { status: 429 }), new Response('', { status: 503 }), ok('{}')]
    const waits: number[] = []
    const busy = {
      ...rest,
      fetch: (async () => answers.shift()!) as unknown as typeof fetch,
      sleep: async (ms: number) => void waits.push(ms),
    }
    expect(await readVideo(request, busy)).toEqual({})
    expect(waits).toEqual([15_000, 45_000])
    const full = (async () => new Response('', { status: 429 })) as unknown as typeof fetch
    await expect(readVideo(request, { ...busy, fetch: full })).rejects.toThrow('HTTP 429')
  })

  it('tries again after a network error and logs only its code', async () => {
    // What Node's fetch throws when the headers do not come within 300 seconds.
    const broken = new TypeError('fetch failed', {
      cause: Object.assign(new Error('secret-key at 10.0.0.1'), {
        code: 'UND_ERR_HEADERS_TIMEOUT',
      }),
    })
    const reset = Object.assign(new Error('read with secret-key'), { code: 'ECONNRESET' })
    const cutOff = new Response(new ReadableStream({ start: (c) => c.error(reset) }))
    const answers = [() => Promise.reject(broken), async () => cutOff, async () => ok('{}')]
    const lines: string[] = []
    const log = (line: string) => void lines.push(line)
    const flaky = (() => answers.shift()!()) as unknown as typeof fetch
    expect(await readVideo(request, { ...rest, log, fetch: flaky })).toEqual({})
    expect(lines).toEqual([
      'abcdefghijk: Gemini could not be reached for m: UND_ERR_HEADERS_TIMEOUT; trying again in 15 s',
      'abcdefghijk: Gemini could not be reached for m: ECONNRESET; trying again in 45 s',
    ])

    const down = vi.fn<() => Promise<Response>>(() => Promise.reject(broken))
    const error = await readVideo(request, {
      ...rest,
      fetch: down as unknown as typeof fetch,
    }).catch((e: Error) => e.message)
    expect(error).toBe('Gemini could not be reached for m: UND_ERR_HEADERS_TIMEOUT')
    expect(down).toHaveBeenCalledTimes(3)
    expect(networkCode(new Error('secret-key'))).toBe('unknown network error')
  })

  it('stops at the deadline instead of waiting for another try', async () => {
    const silent = vi.fn<typeof fetch>(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason as Error))
        }),
    )
    const deps = { ...rest, fetch: silent, deadline: Date.now() + 50 }
    await expect(readVideo(request, deps)).rejects.toThrow('for m: no answer in time')
    await expect(readVideo(request, deps)).rejects.toThrow('no time left')
    expect(silent).toHaveBeenCalledTimes(1)
  })

  it('says which quota ran out or what was wrong with the request, without the key', async () => {
    const refuse = (status: number, error: unknown) =>
      readVideo(request, {
        ...rest,
        fetch: (async () => Response.json({ error }, { status })) as unknown as typeof fetch,
      }).catch((e: Error) => e.message)
    const quotaId = 'GenerateRequestsPerDayPerProjectPerModel-FreeTier'
    expect(
      await refuse(429, {
        status: 'RESOURCE_EXHAUSTED',
        message: 'You exceeded your current quota',
        details: [{ violations: [{ quotaId, quotaValue: '0' }] }, { retryDelay: '30s' }],
      }),
    ).toBe(`Gemini answered HTTP 429 for m: RESOURCE_EXHAUSTED, ${quotaId} (limit 0)`)
    expect(
      await refuse(400, {
        status: 'INVALID_ARGUMENT',
        message: 'bad field\nin project 123456789 with secret-key',
      }),
    ).toBe('Gemini answered HTTP 400 for m: INVALID_ARGUMENT, bad field in project … with ***')
  })

  it('refuses blocked, cut off and unreadable answers', () => {
    expect(() => geminiAnswer({ promptFeedback: { blockReason: 'SAFETY' } })).toThrow('SAFETY')
    expect(() => geminiAnswer({ candidates: [{ finishReason: 'MAX_TOKENS' }] })).toThrow('early')
    const parts = [{ text: 'thinking', thought: true }, { text: '{"found":' }]
    expect(() => geminiAnswer({ candidates: [{ content: { parts } }] })).toThrow('not valid JSON')
  })

  it('makes strangers’ text harmless in the report', () => {
    expect(safeMarkdown('@all [x](y)\n<b>|`')).not.toMatch(/[@[\]()<>|`\n]/)
  })
})

describe('slowFetch', () => {
  const serve = async (listener: RequestListener, run: (url: string) => Promise<void>) => {
    const server = createServer(listener)
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    try {
      await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`)
    } finally {
      server.closeAllConnections()
      server.close()
    }
  }

  it('sends the request and gives back the status and the text', () =>
    serve(
      (request, response) => {
        let body = ''
        request.on('data', (chunk) => (body += chunk))
        request.on('end', () => {
          response.statusCode = 503
          response.end(`${request.method} ${request.headers['x-goog-api-key']} ${body}`)
        })
      },
      async (url) => {
        const headers = { 'x-goog-api-key': 'k' }
        const response = await slowFetch(url, { method: 'POST', headers, body: 'tuzağı' })
        expect(response.status).toBe(503)
        expect(await response.text()).toBe('POST k tuzağı')
      },
    ))

  it('ends with an error when the line breaks or the caller gives up', async () => {
    const code = (promise: Promise<unknown>) => promise.then(() => 'answered', networkCode)
    await serve(
      (_, response) => {
        response.write('{"half":')
        setTimeout(() => response.destroy(), 20)
      },
      async (url) => expect(await code(slowFetch(url))).toBe('ECONNRESET'),
    )
    await serve(
      () => {},
      async (url) =>
        expect(await code(slowFetch(url, { signal: AbortSignal.timeout(30) }))).toBe('ABORT_ERR'),
    )
  })
})

describe('video-lessons workflow', async () => {
  const yaml = await readFile('.github/workflows/video-lessons.yml', 'utf8')
  const jobs = new Map(
    [...yaml.slice(yaml.indexOf('\njobs:')).matchAll(/^ {2}(\w+):\n((?: {4}.*\n| *\n)+)/gm)].map(
      (m) => [m[1]!, m[2]!],
    ),
  )

  it('never gives one job both the key and the right to write', () => {
    expect([...jobs.keys()]).toEqual(['find', 'read', 'check', 'propose', 'answer'])
    const having = (pattern: RegExp) => [...jobs].filter(([, j]) => pattern.test(j)).map(([n]) => n)
    expect(having(/secrets\./)).toEqual(['read'])
    expect(having(/: write/)).toEqual(['propose', 'answer'])
    expect(having(/contents: write/)).toEqual(['propose'])
    for (const job of ['propose', 'answer']) expect(having(/npm |node /)).not.toContain(job)
    expect(yaml).toMatch(/^permissions: \{\}$/m)
  })

  it('runs every day and hands the list of read videos from run to run', () => {
    expect(yaml).toContain("cron: '17 5 * * *'")
    for (const name of ['find', 'read']) {
      const job = jobs.get(name)!
      expect(job.indexOf('actions/cache/restore')).toBeGreaterThan(0)
      expect(job.indexOf('actions/cache/restore')).toBeLessThan(job.indexOf('curate.ts'))
      expect(job).toContain('restore-keys: video-reads-')
    }
    const read = jobs.get('read')!
    expect(read).toContain("if: needs.find.outputs.count != '0'")
    expect(read.indexOf('actions/cache/save')).toBeGreaterThan(read.indexOf('curate.ts read'))
  })

  it('stops reading well before the job runs out of time', () => {
    const minutes = Number(/timeout-minutes: (\d+)/.exec(jobs.get('read')!)![1])
    expect(READ_BUDGET_MS / 60_000).toBeLessThanOrEqual(minutes - 5)
  })

  it('runs for an issue only when the owner opened it from the app', () => {
    const condition = /if: >-\n([\s\S]*?)\n {4}runs-on/.exec(jobs.get('find')!)![1]!
    expect(condition).toContain("github.event_name != 'issues' ||")
    expect(condition).toContain("github.event.issue.author_association == 'OWNER' &&")
    expect(condition).toContain(`startsWith(github.event.issue.title, '${LESSON_REQUEST_TITLE}')`)
    const url = new URL(lessonRequestUrl('abcdefghijk'))
    expect(url.searchParams.get('title')).toMatch(LESSON_REQUEST_TITLE)
    expect(videoIdFromLink(url.searchParams.get('body')!)).toBe('abcdefghijk')
  })

  it('never pastes outside text into a shell command', () => {
    for (const job of jobs.values()) {
      for (const [, script] of job.matchAll(/run: (\|\n(?: {10}.*\n)+|.*\n)/g)) {
        expect(script).not.toContain('${{')
      }
    }
  })
})

describe('video-channels workflow', async () => {
  const yaml = await readFile('.github/workflows/video-channels.yml', 'utf8')

  it('runs only for the owner, without the key, and writes only without npm', () => {
    expect(yaml).toMatch(/^permissions: \{\}$/m)
    expect(yaml).toContain("github.event.issue.author_association == 'OWNER' &&")
    expect(yaml).toContain(`startsWith(github.event.issue.title, '${CHANNEL_REQUEST_TITLE}')`)
    expect(yaml).not.toContain('secrets.')
    const [resolve, rest] = yaml.split('\n  propose:')
    expect(resolve).not.toMatch(/: write/)
    expect(rest).not.toMatch(/npm |node /)
    for (const [, script] of yaml.matchAll(/run: (\|\n(?: {10}.*\n)+|.*\n)/g)) {
      expect(script).not.toContain('${{')
    }
  })

  it('looks up a handle and keeps the config in the form Prettier writes', async () => {
    const id = `UC${'a'.repeat(22)}`
    const pages: Record<string, string> = {
      'https://www.youtube.com/@Some.One': `<link rel="canonical" href="https://www.youtube.com/channel/${id}">`,
      [`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`]: `<author>\n <name>${'Long "name" '.repeat(9)}</name>`,
    }
    const fetcher = (async (url: string) =>
      new Response(pages[url] ?? '', { status: pages[url] ? 200 : 404 })) as unknown as typeof fetch
    const before = await readFile('config/video-lessons.json', 'utf8')
    const after = await changeChannels(before, 'add https://youtube.com/@Some.One', fetcher)
    expect(readCurationConfig(JSON.parse(after)).channels.at(-1)).toMatchObject({
      channelId: id,
      enabled: true,
    })
    const options = { ...(await resolveConfig('package.json')), filepath: 'config/x.json' }
    expect(await checkFormat(after, options)).toBe(true)
    // Names around the line limit, where the form changes.
    for (let length = 20; length <= 28; length++) {
      expect(await checkFormat(addChannel(before, id, 'x'.repeat(length)), options)).toBe(true)
    }
    expect(await changeChannels(after, `remove ${id}`, fetcher)).toBe(before)
    await expect(changeChannels(after, `add ${id}`, fetcher)).rejects.toThrow('followed already')
    await expect(changeChannels(before, 'add @nobody-here', fetcher)).rejects.toThrow('HTTP 404')
    await expect(changeChannels(before, 'add @x; rm -rf', fetcher)).rejects.toThrow('request')
  })
})
