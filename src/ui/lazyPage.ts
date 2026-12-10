import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

const RELOAD_FLAG = 'chess-coach:chunk-reload'

export type PreloadablePage<P extends object> = LazyExoticComponent<ComponentType<P>> & {
  preload: () => Promise<ComponentType<P> | null>
}

/**
 * A page loaded on demand, with a `preload()` helper that shares the same import promise as
 * `React.lazy`. After a new deploy the old chunk files are gone; a tab still running the old
 * version then fails to load a page, so it reloads once to pick up the new version.
 */
export function lazyPage<P extends object>(
  load: () => Promise<ComponentType<P>>,
): PreloadablePage<P> {
  let cached: Promise<ComponentType<P>> | null = null

  const loadOnce = (): Promise<ComponentType<P>> => {
    if (!cached) {
      cached = load().catch((error) => {
        cached = null
        throw error
      })
    }
    return cached
  }

  const Component = lazy(async () => {
    try {
      const component = await loadOnce()
      safeSession(() => sessionStorage.removeItem(RELOAD_FLAG))
      return { default: component }
    } catch (error) {
      const reloaded = safeSession(() => sessionStorage.getItem(RELOAD_FLAG)) === '1'
      if (!reloaded) {
        safeSession(() => sessionStorage.setItem(RELOAD_FLAG, '1'))
        window.location.reload()
        // Keep Suspense waiting while the page reloads.
        return new Promise<never>(() => {})
      }
      throw error
    }
  }) as PreloadablePage<P>

  Component.preload = () => loadOnce().catch(() => null)
  return Component
}

function safeSession<T>(action: () => T): T | null {
  try {
    return action()
  } catch {
    return null // storage blocked (private mode, settings)
  }
}
