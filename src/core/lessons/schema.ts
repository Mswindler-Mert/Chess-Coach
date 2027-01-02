import type { Color } from '../games/model'
import type { BilingualText } from '../openings/guides'
import {
  LESSON_SCHEMA_VERSION,
  otherColor,
  type LessonBranch,
  type Lesson,
  type LessonDraft,
  type LessonEntry,
  type LessonIndex,
  type LessonMove,
  type LessonVerification,
  type LessonVideo,
  type PlanLesson,
  type Soundness,
  type VideoLesson,
} from './types'

export const LIMITS = {
  title: 90,
  text: 500,
  note: 320,
  setupPlies: 30,
  branchPlies: 16,
  branches: 3,
  nextSteps: 4,
  timestampSec: 6 * 60 * 60,
} as const

export type ReadResult<T> = { ok: true; value: T } | { ok: false; errors: string[] }

const VIDEO_ID = /^[\w-]{11}$/
const LESSON_ID = /^(?:yt-[\w-]{11}|club-[a-z0-9]+(?:-[a-z0-9]+)*)$/
const BRANCH_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const SAN = /^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$/

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export const isVideoId = (v: unknown): v is string => typeof v === 'string' && VIDEO_ID.test(v)
export const isLessonId = (v: unknown): v is string => typeof v === 'string' && LESSON_ID.test(v)

/**
 * Reads untrusted JSON field by field. Everything is copied into fresh objects, so unknown keys
 * never travel on; problems are collected instead of thrown.
 */
class Reader {
  readonly errors: string[] = []

  fail(path: string, problem: string): void {
    this.errors.push(`${path}: ${problem}`)
  }

  object(v: unknown, path: string): Record<string, unknown> {
    if (isObject(v)) return v
    this.fail(path, 'must be an object')
    return {}
  }

  list(v: unknown, path: string, min: number, max: number): unknown[] {
    if (!Array.isArray(v)) {
      this.fail(path, 'must be a list')
      return []
    }
    if (v.length < min || v.length > max) this.fail(path, `must have ${min}–${max} items`)
    return v.slice(0, max)
  }

  match(v: unknown, path: string, pattern: RegExp): string {
    if (typeof v === 'string' && pattern.test(v)) return v
    this.fail(path, 'has an invalid value')
    return ''
  }

  oneOf<T extends string>(v: unknown, path: string, allowed: readonly T[]): T {
    if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T
    this.fail(path, `must be one of ${allowed.join(', ')}`)
    return allowed[0]!
  }

  int(v: unknown, path: string, min: number, max: number): number {
    if (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max) return v
    this.fail(path, `must be a whole number from ${min} to ${max}`)
    return min
  }

  /** Plain text only: no markup and no links, because the source may be a stranger's video. */
  text(v: unknown, path: string, max: number): string {
    if (typeof v !== 'string' || v.trim() === '') {
      this.fail(path, 'must not be empty')
      return ''
    }
    if (v.length > max) this.fail(path, `is longer than ${max} characters`)
    if (/[<>]|https?:|www\./i.test(v)) this.fail(path, 'must be plain text without links')
    return v.trim()
  }

  bilingual(v: unknown, path: string, max: number): BilingualText {
    const o = this.object(v, path)
    return { tr: this.text(o.tr, `${path}.tr`, max), en: this.text(o.en, `${path}.en`, max) }
  }

  move(v: unknown, path: string): LessonMove {
    const o = this.object(v, path)
    const move: LessonMove = {
      san: this.match(o.san, `${path}.san`, SAN),
      note: this.bilingual(o.note, `${path}.note`, LIMITS.note),
    }
    if (o.timestampSec !== undefined) {
      move.timestampSec = this.int(o.timestampSec, `${path}.timestampSec`, 0, LIMITS.timestampSec)
    }
    if (o.acceptAlso !== undefined) {
      move.acceptAlso = this.list(o.acceptAlso, `${path}.acceptAlso`, 1, 6).map((s, i) =>
        this.match(s, `${path}.acceptAlso[${i}]`, SAN),
      )
    }
    if (o.wrongMoves !== undefined) {
      const wrong: Record<string, BilingualText> = {}
      for (const [san, text] of Object.entries(this.object(o.wrongMoves, `${path}.wrongMoves`))) {
        const key = this.match(san, `${path}.wrongMoves key`, SAN)
        if (key) wrong[key] = this.bilingual(text, `${path}.wrongMoves.${key}`, LIMITS.note)
      }
      move.wrongMoves = wrong
    }
    return move
  }

  branch(v: unknown, path: string): LessonBranch {
    const o = this.object(v, path)
    const branch: LessonBranch = {
      id: this.match(o.id, `${path}.id`, BRANCH_ID),
      title: this.bilingual(o.title, `${path}.title`, LIMITS.title),
      moves: this.list(o.moves, `${path}.moves`, 1, LIMITS.branchPlies).map((m, i) =>
        this.move(m, `${path}.moves[${i}]`),
      ),
    }
    if (o.fromPly !== undefined) {
      branch.fromPly = this.int(o.fromPly, `${path}.fromPly`, 1, LIMITS.setupPlies)
    }
    return branch
  }

  branches(v: unknown, path: string): LessonBranch[] {
    return this.list(v, path, 1, LIMITS.branches).map((b, i) => this.branch(b, `${path}[${i}]`))
  }

  video(v: unknown, path: string): LessonVideo | null {
    if (v === null) return null
    const o = this.object(v, path)
    return {
      id: this.match(o.id, `${path}.id`, VIDEO_ID),
      title: this.text(o.title, `${path}.title`, 200),
      channel: this.text(o.channel, `${path}.channel`, LIMITS.title),
      publishedAt:
        o.publishedAt === null ? null : this.match(o.publishedAt, `${path}.publishedAt`, DATE),
    }
  }

  verification(v: unknown, path: string): LessonVerification {
    const o = this.object(v, path)
    return {
      engine: this.text(o.engine, `${path}.engine`, LIMITS.title),
      depth: this.int(o.depth, `${path}.depth`, 1, 60),
      promptVersion: this.int(o.promptVersion, `${path}.promptVersion`, 0, 10_000),
      checkedAt: this.match(o.checkedAt, `${path}.checkedAt`, DATE),
      contentHash: this.match(o.contentHash, `${path}.contentHash`, /^[0-9a-f]{16}$/),
    }
  }

  result<T>(value: T): ReadResult<T> {
    return this.errors.length === 0 ? { ok: true, value } : { ok: false, errors: this.errors }
  }
}

const COLORS: readonly Color[] = ['white', 'black']
const SOUNDNESS: readonly Soundness[] = ['sound', 'risky', 'unsound']
/** A trap may be rotten and still be worth knowing; nobody should learn a rotten plan. */
const PLAN_SOUNDNESS: readonly Soundness[] = ['sound', 'risky']

/** The id says where a lesson comes from. */
function checkSource(r: Reader, { id, video }: Pick<Lesson, 'id' | 'video'>): void {
  if (video ? id !== `yt-${video.id}` : id.startsWith('yt-')) {
    r.fail('id', 'must match the source video')
  }
}

/** Checks the shape of a lesson file of either kind. */
export const readAnyLesson = (input: unknown): ReadResult<Lesson> =>
  isObject(input) && input.kind !== undefined ? readPlan(input) : readLesson(input)

/** Checks the shape of one plan. Says nothing about the chess in it (see `expandPlan`). */
export function readPlan(input: unknown): ReadResult<PlanLesson> {
  const r = new Reader()
  const o = r.object(input, 'lesson')
  if (o.schemaVersion !== LESSON_SCHEMA_VERSION) {
    r.fail('schemaVersion', `must be ${LESSON_SCHEMA_VERSION}`)
  }
  const plan: PlanLesson = {
    schemaVersion: LESSON_SCHEMA_VERSION,
    kind: r.oneOf(o.kind, 'kind', ['plan']),
    id: r.match(o.id, 'id', LESSON_ID),
    addedAt: r.match(o.addedAt, 'addedAt', DATE),
    video: r.video(o.video, 'video'),
    title: r.bilingual(o.title, 'title', LIMITS.title),
    opening: r.bilingual(o.opening, 'opening', LIMITS.title),
    idea: r.bilingual(o.idea, 'idea', LIMITS.text),
    takeaway: r.bilingual(o.takeaway, 'takeaway', LIMITS.text),
    side: r.oneOf(o.side, 'side', COLORS),
    setup: r.list(o.setup, 'setup', 2, LIMITS.setupPlies).map((m, i) => r.move(m, `setup[${i}]`)),
    lines: r.branches(o.lines, 'lines'),
    next: r
      .list(o.next, 'next', 1, LIMITS.nextSteps)
      .map((text, i) => r.bilingual(text, `next[${i}]`, LIMITS.note)),
    soundness: r.oneOf(o.soundness, 'soundness', PLAN_SOUNDNESS),
    verification: r.verification(o.verification, 'verification'),
  }
  checkSource(r, plan)
  if (new Set(plan.lines.map((b) => b.id)).size !== plan.lines.length) {
    r.fail('lines', 'ids must be unique')
  }
  return r.result(plan)
}

/** Checks the shape of one trap. Says nothing about the chess in it (see `expandLesson`). */
export function readLesson(input: unknown): ReadResult<VideoLesson> {
  const r = new Reader()
  const o = r.object(input, 'lesson')
  if (o.schemaVersion !== LESSON_SCHEMA_VERSION) {
    r.fail('schemaVersion', `must be ${LESSON_SCHEMA_VERSION}`)
  }
  const lesson: VideoLesson = {
    schemaVersion: LESSON_SCHEMA_VERSION,
    id: r.match(o.id, 'id', LESSON_ID),
    addedAt: r.match(o.addedAt, 'addedAt', DATE),
    video: r.video(o.video, 'video'),
    title: r.bilingual(o.title, 'title', LIMITS.title),
    opening: r.bilingual(o.opening, 'opening', LIMITS.title),
    idea: r.bilingual(o.idea, 'idea', LIMITS.text),
    takeaway: r.bilingual(o.takeaway, 'takeaway', LIMITS.text),
    trapSide: r.oneOf(o.trapSide, 'trapSide', COLORS),
    setup: r.list(o.setup, 'setup', 2, LIMITS.setupPlies).map((m, i) => r.move(m, `setup[${i}]`)),
    attack: r.branches(o.attack, 'attack'),
    refute: r.branches(o.refute, 'refute'),
    soundness: r.oneOf(o.soundness, 'soundness', SOUNDNESS),
    verification: r.verification(o.verification, 'verification'),
  }
  checkSource(r, lesson)
  const branchIds = [...lesson.attack, ...lesson.refute].map((b) => b.id)
  if (new Set(branchIds).size !== branchIds.length) r.fail('branches', 'ids must be unique')
  return r.result(lesson)
}

/** "4. Nf3!" → "Nf3", "0-0" → "O-O": the ways a model writes a move that is otherwise fine. */
function tidySan(v: unknown): unknown {
  if (typeof v !== 'string') return v
  return v
    .trim()
    .replace(/^\d+\s*\.+\s*/, '')
    .replace(/[!?]+$/, '')
    .replace(/^0-0-0/, 'O-O-O')
    .replace(/^0-0/, 'O-O')
}

/** Shortens a text that is a little too long at a word, instead of losing the lesson over it. */
function clip(v: unknown, max: number): unknown {
  if (typeof v !== 'string' || v.trim().length <= max) return v
  const cut = v.trim().slice(0, max - 1)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).trimEnd()}…`
}

/**
 * Reads a model's answer about a video. Only the expected fields are kept, in the lesson's own
 * shape; whether the moves are possible or any good is not decided here.
 */
export function readDraft(input: unknown): ReadResult<LessonDraft> {
  const r = new Reader()
  const o = r.object(input, 'draft')
  if (o.found !== true) return { ok: false, errors: ['the video does not show one clear trap'] }

  const text = (v: unknown, path: string, max: number): BilingualText => {
    const b = r.object(v, path)
    return {
      tr: r.text(clip(b.tr, max), `${path}.tr`, max),
      en: r.text(clip(b.en, max), `${path}.en`, max),
    }
  }
  const moves = (v: unknown, path: string, min: number, max: number) =>
    r.list(v, path, min, max).map((item, i): LessonMove => {
      const m = r.object(item, `${path}[${i}]`)
      const second = m.timestampSec
      return {
        san: r.match(tidySan(m.san), `${path}[${i}].san`, SAN),
        note: text(m.note, `${path}[${i}].note`, LIMITS.note),
        // A wrong or missing time is no reason to lose the move.
        ...(typeof second === 'number' && second >= 0 && second <= LIMITS.timestampSec
          ? { timestampSec: Math.round(second) }
          : {}),
      }
    })
  const trapSide = r.oneOf(o.trapSide, 'trapSide', COLORS)
  const setup = moves(o.setup, 'setup', 2, LIMITS.setupPlies)
  const branches = (v: unknown, name: 'attack' | 'refute') =>
    r.list(v, name, 1, LIMITS.branches).map((item, i): LessonBranch => {
      const path = `${name}[${i}]`
      const b = r.object(item, path)
      const branch: LessonBranch = {
        id: `${name}-${i + 1}`,
        title: text(b.title, `${path}.title`, LIMITS.title),
        moves: moves(b.moves, `${path}.moves`, 1, LIMITS.branchPlies),
      }
      if (name === 'refute') {
        const move = r.int(b.fromMove, `${path}.fromMove`, 1, LIMITS.setupPlies)
        const fromPly = (move - 1) * 2 + (otherColor(trapSide) === 'black' ? 1 : 0)
        if (fromPly !== setup.length) branch.fromPly = fromPly
      }
      return branch
    })
  return r.result({
    title: text(o.title, 'title', LIMITS.title),
    opening: text(o.opening, 'opening', LIMITS.title),
    idea: text(o.idea, 'idea', LIMITS.text),
    takeaway: text(o.takeaway, 'takeaway', LIMITS.text),
    trapSide,
    setup,
    attack: branches(o.attack, 'attack'),
    refute: branches(o.refute, 'refute'),
  })
}

/** Checks `index.json`. */
export function readLessonIndex(input: unknown): ReadResult<LessonIndex> {
  const r = new Reader()
  const o = r.object(input, 'index')
  if (o.schemaVersion !== LESSON_SCHEMA_VERSION) {
    r.fail('schemaVersion', `must be ${LESSON_SCHEMA_VERSION}`)
  }
  const sans = (v: unknown, path: string, min: number, max: number) =>
    r.list(v, path, min, max).map((s, i) => r.match(s, `${path}[${i}]`, SAN))
  const lessons = r.list(o.lessons, 'lessons', 0, 2000).map((item, i): LessonEntry => {
    const path = `lessons[${i}]`
    const e = r.object(item, path)
    const common = {
      id: r.match(e.id, `${path}.id`, LESSON_ID),
      addedAt: r.match(e.addedAt, `${path}.addedAt`, DATE),
      title: r.bilingual(e.title, `${path}.title`, LIMITS.title),
      opening: r.bilingual(e.opening, `${path}.opening`, LIMITS.title),
      channel: e.channel === null ? null : r.text(e.channel, `${path}.channel`, LIMITS.title),
      entryFen: r.text(e.entryFen, `${path}.entryFen`, 100),
    }
    if (e.kind !== undefined) {
      return {
        kind: r.oneOf(e.kind, `${path}.kind`, ['plan']),
        ...common,
        side: r.oneOf(e.side, `${path}.side`, COLORS),
        soundness: r.oneOf(e.soundness, `${path}.soundness`, PLAN_SOUNDNESS),
      }
    }
    return {
      ...common,
      trapSide: r.oneOf(e.trapSide, `${path}.trapSide`, COLORS),
      soundness: r.oneOf(e.soundness, `${path}.soundness`, SOUNDNESS),
      entryPly: r.int(e.entryPly, `${path}.entryPly`, 1, LIMITS.setupPlies),
      setupSans: sans(e.setupSans, `${path}.setupSans`, 2, LIMITS.setupPlies),
      baitSans: sans(e.baitSans, `${path}.baitSans`, 1, LIMITS.branches),
    }
  })
  return r.result({ schemaVersion: LESSON_SCHEMA_VERSION, lessons })
}
