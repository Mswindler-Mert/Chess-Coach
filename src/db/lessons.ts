import { expandAny } from '../core/lessons/expand'
import { isLessonId, readAnyLesson, readLessonIndex } from '../core/lessons/schema'
import type { Lesson, LessonEntry } from '../core/lessons/types'
import { readFresh } from './siteData'

/** `settings` key of the finished lesson lines ("<lesson>:<role>:<line>"). */
export const LESSON_PROGRESS_KEY = 'lessonProgress'

/** True only in the Android build; the website drops what depends on it. */
const inApp = import.meta.env.MODE === 'capacitor'
const SITE_LESSONS = 'https://mswindler-mert.github.io/Chess-Coach/lessons/'

/** Reads a lesson file with `read`, which throws when it is not one the app understands. */
async function readFile<T>(file: string, read: (json: unknown) => T): Promise<T> {
  if (inApp) {
    // The website has the lessons published after this APK was built.
    const fresh = await readFresh(SITE_LESSONS + file, read)
    if (fresh !== null) return fresh
  }
  const response = await fetch(`${import.meta.env.BASE_URL}lessons/${file}`)
  if (!response.ok) throw new Error(`lessons/${file}: HTTP ${response.status}`)
  return read(await response.json())
}

/** Shares one request per key; a failed one is forgotten so the next visit tries again. */
function memoize<T>(load: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const cache = new Map<string, Promise<T>>()
  return (key) => {
    let promise = cache.get(key)
    if (!promise) {
      promise = load(key)
      cache.set(key, promise)
      promise.catch(() => cache.delete(key))
    }
    return promise
  }
}

function readIndex(json: unknown): LessonEntry[] {
  const read = readLessonIndex(json)
  if (!read.ok) throw new Error(read.errors.join('; '))
  return read.value.lessons
}

const loadIndexFile = memoize((file) => readFile(file, readIndex))

/** All lessons, newest first. */
export const loadLessonIndex = () => loadIndexFile('index.json')

function readLesson(json: unknown): Lesson {
  const read = readAnyLesson(json)
  if (!read.ok) throw new Error(read.errors.join('; '))
  const expanded = expandAny(read.value)
  if (!expanded.ok) throw new Error(expanded.errors.join('; '))
  return read.value
}

/** One lesson; checked again here, so a damaged file shows an error instead of a broken board. */
export const loadLesson = memoize(async (id): Promise<Lesson> => {
  if (!isLessonId(id)) throw new Error('unknown lesson')
  return readFile(`${id}.json`, readLesson)
})
