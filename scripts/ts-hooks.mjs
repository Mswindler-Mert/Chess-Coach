// Lets plain `node` run this repo's TypeScript (Node strips the types itself): resolves the
// extensionless relative imports the app uses (`./guides` → `./guides.ts`). No dependency needed.
// Usage: node --import ./scripts/ts-hooks.mjs scripts/lessons.ts
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/^\.\.?\//.test(specifier) && !/\.[cm]?[jt]s$|\.json$/.test(specifier)) {
      const url = new URL(`${specifier}.ts`, context.parentURL)
      if (existsSync(fileURLToPath(url))) return nextResolve(url.href, context)
    }
    return nextResolve(specifier, context)
  },
})
