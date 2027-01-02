// Turns YouTube videos into lesson drafts. See .github/workflows/video-lessons.yml.
//   node --import ./scripts/ts-hooks.mjs scripts/curate.ts find|read|check
//   npm run curate:mock     all steps from recorded answers, without network or key
// Everything comes from the environment, so nothing a user typed ever becomes part of a command.
import { appendFile, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { readCurationConfig } from '../src/core/lessons/videos'
import { checkReads, findVideos, readTwice } from './lib/curation'
import { startCurationEngine } from './lib/curationEngine'
import { mockFetch } from './lib/mockFetch'
import { slowFetch } from './lib/slowFetch'

const { env } = process
const step = process.argv[2]
const mock = step === 'mock' ? 'tests/fixtures/curation' : null
const work = mock ? await mkdtemp(join(tmpdir(), 'curate-')) : (env.WORK_DIR ?? 'curation')
const out = join(work, 'lessons')
const log = console.log

const readConfig = async (path: string) =>
  readCurationConfig(JSON.parse(await readFile(path, 'utf8')))
const config = await readConfig(mock ? join(mock, 'config.json') : 'config/video-lessons.json')
const fetcher = mock ? mockFetch(mock) : fetch

const output = async (values: Record<string, string>) => {
  if (!env.GITHUB_OUTPUT) return
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}\n`)
  await appendFile(env.GITHUB_OUTPUT, lines.join(''))
}

async function find() {
  const videos = await findVideos({
    work,
    config,
    fetch: fetcher,
    now: mock ? Date.parse('2026-12-24T00:00:00Z') : Date.now(),
    log,
    link: env.VIDEO_LINK?.trim() || undefined,
    branches: env.KNOWN_BRANCHES,
  })
  await output({ count: String(videos.length) })
}

async function read() {
  const apiKey = mock ? 'mock' : env.GEMINI_API_KEY
  if (!apiKey) {
    console.error('GEMINI_API_KEY is not set (Settings → Secrets and variables → Actions).')
    process.exit(1)
  }
  const done = await readTwice({
    work,
    config,
    fetch: mock ? fetcher : slowFetch,
    apiKey,
    sleep: async (ms) => {
      await sleep(ms)
    },
    log,
  })
  // Nothing at all came back: most likely the key, the quota or a model name. Make it visible.
  if (done === 0) {
    console.error('No video could be read; see the reasons above.')
    process.exit(1)
  }
}

async function check() {
  const engine = await startCurationEngine()
  try {
    const summary = await checkReads({
      work,
      out,
      engine,
      today: new Date().toISOString().slice(0, 10),
      run: env.GITHUB_RUN_ID ?? 'local',
      log,
    })
    await output({ count: String(summary.accepted.length), branch: summary.branch ?? '' })
    if (env.GITHUB_STEP_SUMMARY) {
      await appendFile(env.GITHUB_STEP_SUMMARY, await readFile(join(out, 'report.md'), 'utf8'))
    }
  } finally {
    engine.terminate()
  }
}

if (step === 'find') await find()
else if (step === 'read') await read()
else if (step === 'check') await check()
else if (step === 'mock') {
  await find()
  await read()
  await check()
  log(`\nResult in ${out} (public/lessons is untouched).`)
} else {
  console.error('Use: find, read, check or mock')
  process.exit(1)
}
