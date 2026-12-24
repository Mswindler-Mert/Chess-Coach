// Checks every lesson in public/lessons with Stockfish, stamps the result and rebuilds the index.
//   npm run lessons            re-check changed lessons, write stamps + index.json
//   npm run lessons -- --all   re-check all of them
import { join } from 'node:path'
import { checkWithEngine, engineErrors } from '../src/core/lessons/engineCheck'
import { expandLesson, lessonContentHash } from '../src/core/lessons/expand'
import { readLesson } from '../src/core/lessons/schema'
import { checkNotes } from '../src/core/lessons/textCheck'
import type { VideoLesson } from '../src/core/lessons/types'
import { LESSONS_DIR, readLessonFiles, writeJson, writeLessonIndex } from './lib/lessonFiles'
import { startNodeEngine } from './lib/nodeEngine'
import { ENGINE_DEPTH, ENGINE_NAME } from './lib/engineInfo'

const all = process.argv.includes('--all')
const engine = await startNodeEngine()
const lessons: VideoLesson[] = []
let failed = false

for (const { file, json } of await readLessonFiles()) {
  const read = readLesson(json)
  const expanded = read.ok ? expandLesson(read.value) : read
  if (!read.ok || !expanded.ok) {
    failed = true
    console.error(`✗ ${file}\n  ${(expanded.ok ? [] : expanded.errors).join('\n  ')}`)
    continue
  }
  const lesson = read.value
  const errors = checkNotes(expanded.value).map((p) => `${p.path}: ${p.message}`)
  if (`${lesson.id}.json` !== file) errors.push(`file name must be ${lesson.id}.json`)
  if (all || lesson.verification.contentHash !== lessonContentHash(lesson)) {
    await engine.newGame()
    const check = await checkWithEngine(expanded.value, lesson.trapSide, (request) =>
      engine.evaluate(request, { depth: ENGINE_DEPTH }),
    )
    errors.push(...engineErrors(check))
    lesson.soundness = check.soundness
    if (errors.length === 0) {
      lesson.verification = {
        ...lesson.verification,
        engine: ENGINE_NAME,
        depth: ENGINE_DEPTH,
        checkedAt: new Date().toISOString().slice(0, 10),
        contentHash: lessonContentHash(lesson),
      }
      await writeJson(join(LESSONS_DIR, file), lesson)
    }
  }
  if (errors.length > 0) {
    failed = true
    console.error(`✗ ${file}\n  ${errors.join('\n  ')}`)
  } else {
    lessons.push(lesson)
    console.log(`✓ ${file} (${lesson.soundness})`)
  }
}
engine.terminate()
if (!failed) await writeLessonIndex(lessons)
process.exit(failed ? 1 : 0)
