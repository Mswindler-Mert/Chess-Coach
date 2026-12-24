import { expandLesson } from '../core/lessons/expand'
import { isLessonId, readLesson, readLessonIndex } from '../core/lessons/schema'
import type { LessonIndexEntry, VideoLesson } from '../core/lessons/types'

/** `settings` key of the finished lesson lines ("<lesson>:<role>:<line>"). */
export const LESSON_PROGRESS_KEY = 'lessonProgress'

async function fetchJson(file: string): Promise<unknown> {
  const response = await fetch(`${import.meta.env.BASE_URL}lessons/${file}`)
  if (!response.ok) throw new Error(`lessons/${file}: HTTP ${response.status}`)
  return response.json()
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

const loadIndexFile = memoize(async (file): Promise<LessonIndexEntry[]> => {
  const read = readLessonIndex(await fetchJson(file))
  if (!read.ok) throw new Error(read.errors.join('; '))
  return read.value.lessons
})

/** All lessons, newest first. */
export const loadLessonIndex = () => loadIndexFile('index.json')

/** One lesson; checked again here, so a damaged file shows an error instead of a broken board. */
export const loadLesson = memoize(async (id): Promise<VideoLesson> => {
  if (!isLessonId(id)) throw new Error('unknown lesson')
  const read = readLesson(await fetchJson(`${id}.json`))
  if (!read.ok) throw new Error(read.errors.join('; '))
  const expanded = expandLesson(read.value)
  if (!expanded.ok) throw new Error(expanded.errors.join('; '))
  return read.value
})
