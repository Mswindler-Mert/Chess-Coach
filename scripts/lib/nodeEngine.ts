import { createRequire } from 'node:module'
import { UciEngine, type EngineTransport } from '../../src/engine/engine'

// The same Stockfish build the app ships (lite, single-threaded WASM), run through Node.
interface NodeStockfish {
  processCommand(command: string): void
  terminate(): void
}

const require = createRequire(import.meta.url)

function nodeTransport(): EngineTransport {
  const loadStockfish = require('stockfish') as (
    flavor: string,
    onMessage: (line: string) => void,
  ) => NodeStockfish
  let listener: (line: string) => void = () => {}
  const engine = loadStockfish('lite-single', (line) => listener(line))
  return {
    send: (command) => engine.processCommand(command),
    onLine: (l) => {
      listener = l
    },
    terminate: () => engine.terminate(),
  }
}

/** Starts a real Stockfish for scripts and tests. The caller must `terminate()` it. */
export async function startNodeEngine(): Promise<UciEngine> {
  const engine = new UciEngine(nodeTransport())
  await engine.init({ Hash: 32 })
  return engine
}
