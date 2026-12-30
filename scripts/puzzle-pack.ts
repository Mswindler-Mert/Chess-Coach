// Generates offline Lichess puzzle pack JSON files from an unpacked lichess_db_puzzle.csv.
//   npm run puzzles -- <path/to/lichess_db_puzzle.csv> [--out <dir>]
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import {
  buildPackIndex,
  createBandCollector,
  formatBandJson,
  parseCandidateRow,
  parseCsvLine,
  parseHeader,
  type CsvColumns,
} from '../src/core/pack/build'
import { PACK_THEMES } from '../src/core/pack/types'

const DEFAULT_OUT_DIR = fileURLToPath(new URL('../public/puzzles', import.meta.url))

function parseArgs(argv: readonly string[]): { csvPath: string; outDir: string } {
  let csvPath: string | null = null
  let outDir = DEFAULT_OUT_DIR
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '--out') {
      const next = argv[i + 1]
      if (!next) throw new Error('missing value for --out')
      outDir = next
      i++
    } else if (!arg.startsWith('--') && !csvPath) {
      csvPath = arg
    }
  }
  if (!csvPath) {
    throw new Error('Usage: npm run puzzles -- <lichess_db_puzzle.csv> [--out <dir>]')
  }
  if (!existsSync(csvPath)) {
    throw new Error(`CSV file not found: ${csvPath}`)
  }
  return { csvPath, outDir }
}

async function main(): Promise<void> {
  const { csvPath, outDir } = parseArgs(process.argv.slice(2))
  const collector = createBandCollector()

  const input = createReadStream(csvPath, { encoding: 'utf8' })
  const rl = createInterface({ input, crlfDelay: Infinity })

  let cols: CsvColumns | null = null
  let scanned = 0

  for await (const line of rl) {
    if (!line) continue
    if (!cols) {
      cols = parseHeader(line)
      continue
    }
    scanned++
    const candidate = parseCandidateRow(parseCsvLine(line), cols)
    if (candidate) collector.add(candidate)
  }

  if (!cols) throw new Error('CSV file is empty')

  const result = collector.finalize()
  await mkdir(outDir, { recursive: true })

  let totalWritten = 0
  for (const [band, rows] of result.bands) {
    totalWritten += rows.length
    await writeFile(join(outDir, `${band}.json`), formatBandJson(rows), 'utf8')
  }

  const index = buildPackIndex(result.bands, new Date().toISOString())
  await writeFile(join(outDir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8')

  console.log(
    `Scanned ${scanned} rows, ${result.passedFilter} matched filters, ` +
      `${result.rejected} failed chess.js checks, wrote ${totalWritten} puzzles to ${outDir}.`,
  )
  console.log('\nBands:')
  for (const { band, count } of index.bands) {
    console.log(`  ${band}–${band + 99}: ${count}`)
  }
  console.log('\nThemes:')
  for (const theme of PACK_THEMES) {
    console.log(`  ${theme}: ${result.themeCounts[theme] ?? 0}`)
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
