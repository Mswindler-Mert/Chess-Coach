import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { format, resolveConfig } from 'prettier'
import { buildLessonIndex } from '../../src/core/lessons/expand'
import type { VideoLesson } from '../../src/core/lessons/types'

export const LESSONS_DIR = fileURLToPath(new URL('../../public/lessons', import.meta.url))
export const INDEX_FILE = 'index.json'

export interface LessonFile {
  file: string
  json: unknown
}

/** Raw contents of every lesson file (not the index), by file name. */
export async function readLessonFiles(dir = LESSONS_DIR): Promise<LessonFile[]> {
  const names = (await readdir(dir)).filter((f) => f.endsWith('.json') && f !== INDEX_FILE).sort()
  return Promise.all(
    names.map(async (file) => ({
      file,
      json: JSON.parse(await readFile(join(dir, file), 'utf8')) as unknown,
    })),
  )
}

/** Writes JSON the way `prettier --check` wants it. */
export async function writeJson(path: string, value: unknown): Promise<void> {
  const config = await resolveConfig(path)
  await writeFile(path, await format(JSON.stringify(value), { ...config, filepath: path }))
}

export async function writeLessonIndex(
  lessons: readonly VideoLesson[],
  dir = LESSONS_DIR,
): Promise<void> {
  await writeJson(join(dir, INDEX_FILE), buildLessonIndex(lessons))
}
