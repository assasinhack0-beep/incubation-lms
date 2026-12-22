import { lazy, type ComponentType } from 'react'

/**
 * Item 27: after a deploy, a tab (or the service worker's cache) can still point at code files that no longer
 * exist. The import then fails, or (when something swallowed the error) resolves to nothing, and React's lazy()
 * crashed with "Cannot read properties of undefined (reading 'default')". Every page goes through lazyPage():
 * a missing page module clears the service worker's caches, asks for the new worker and reloads once.
 * A second failure within a minute is not retried (no reload loops): the error screen offers a reload instead.
 */
const KEY = 'chunk-recovered-at'
const LOOP_MS = 60_000

export const CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Unable to preload CSS/i

export function isChunkError(e: unknown): boolean {
  return CHUNK_ERROR.test(String((e as { message?: string })?.message ?? e ?? ''))
}

/** Clear the cached app files and reload once. False when it should not (offline, or just tried). */
export async function recoverFromStaleChunk(): Promise<boolean> {
  if (typeof window === 'undefined' || !navigator.onLine) return false
  let last = 0
  try { last = Number(sessionStorage.getItem(KEY) ?? 0) } catch { /* storage off: still guarded by the flag below */ }
  if (Date.now() - last < LOOP_MS || (window as { __chunkReload?: boolean }).__chunkReload) return false
  ;(window as { __chunkReload?: boolean }).__chunkReload = true
  try { sessionStorage.setItem(KEY, String(Date.now())) } catch { /* ignore */ }
  try { if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k))) } catch { /* ignore */ }
  try { await (await navigator.serviceWorker?.getRegistration())?.update() } catch { /* ignore */ }
  window.location.reload()
  return true
}

/** lazy() that never hands React an empty module, and recovers from stale code files. */
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const m = await load()
      if (!m || typeof m !== 'object' || !('default' in m) || !m.default) throw new Error('ChunkLoadError: the page code did not load')
      return m
    } catch (e) {
      if (await recoverFromStaleChunk()) return new Promise<{ default: T }>(() => {}) // keep the loader up while reloading
      throw isChunkError(e) ? e : Object.assign(new Error(`ChunkLoadError: ${String((e as Error)?.message ?? e)}`), { cause: e })
    }
  })
}
