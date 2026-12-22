import { lazy, type ComponentType } from 'react'
import { report } from './errors'

/**
 * Loading code files safely (items 27 and 27b).
 *
 * After a deploy, or on a phone whose cache or connection drops one file, a dynamic import can fail. Two things went
 * wrong before: main.tsx cancelled Vite's "vite:preloadError", which makes the import resolve to `undefined` (crash:
 * "Cannot read properties of undefined (reading 'default')"), and the failure was never logged, so we could not see
 * which file failed on which phone. Now every page, roadmap and the animation code load through loadModule():
 *   1. an import that fails or gives no module is tried again (3 tries in all);
 *   2. before the last try, that file is dropped from the service worker's cache and fetched fresh (cache: 'reload');
 *      a JavaScript file is then also imported from a fresh address, past anything the browser kept from the failure;
 *   3. still failing: the failure is logged (file, message, browser, service worker yes/no), every cache is
 *      deleted, the service worker is unregistered and the page reloads once (never in a loop);
 *   4. after that reload it is shown as an error ("A new version is ready" + Reload), never as a crash.
 * A failed stylesheet never blocks a page: on the last try the page opens without it.
 */
export const CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Unable to preload CSS/i
const CSS_ERROR = /Unable to preload CSS/i
const KEY = 'chunk-recovered-at'
const LOOP_MS = 60_000

const msgOf = (e: unknown) => String((e as { message?: string })?.message ?? e ?? '')
export const isChunkError = (e: unknown) => CHUNK_ERROR.test(msgOf(e))

/** The /assets/… address a load error is about, if it names one. */
export function failedFile(e: unknown): string | null {
  const m = msgOf(e).match(/(https?:\/\/[^\s'"]+|\/assets\/[^\s'"]+)\.(js|css|mjs)\b/)
  return m ? `${m[1]}.${m[2]}` : null
}

const logged = new Set<string>()
/** One line per file and stage in client_errors: which file, what the browser said, service worker, browser. */
export function logLoadFailure(e: unknown, stage: string) {
  const file = failedFile(e)?.replace(/^https?:\/\/[^/]+/, '') ?? 'unknown file'
  const key = `${stage}|${file}`
  if (logged.has(key)) return
  logged.add(key)
  const sw = typeof navigator !== 'undefined' && navigator.serviceWorker?.controller ? 'yes' : 'no'
  const said = msgOf(e).replace(/https?:\/\/[^\s'"]+/g, '').trim().slice(0, 70)
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '?'
  report(`Load failed (${stage}): ${file} | ${said || '?'} | sw:${sw} | ${ua}`.slice(0, 300), 'error')
}

// Set only for the last try of an import whose stylesheet keeps failing (main.tsx's vite:preloadError handler reads it).
let allowMissingCss = false
export const missingCssAllowed = () => allowMissingCss

/** Drop one file from every cache (the service worker's assets-v1 included) and fetch it fresh from the server. */
async function refetchFresh(url: string) {
  try { if ('caches' in window) for (const k of await caches.keys()) await (await caches.open(k)).delete(url, { ignoreSearch: true }) } catch { /* ignore */ }
  try { await fetch(url, { cache: 'reload', credentials: 'same-origin' }) } catch { /* ignore */ }
}

/** Delete every cache, unregister the service worker and reload once. False when it should not (offline, just did). */
export async function recoverFromStaleChunk(): Promise<boolean> {
  if (typeof window === 'undefined' || !navigator.onLine) return false
  const w = window as { __chunkReload?: boolean }
  let last = 0
  try { last = Number(sessionStorage.getItem(KEY) ?? 0) } catch { /* storage off: the window flag still guards */ }
  if (Date.now() - last < LOOP_MS || w.__chunkReload) return false
  w.__chunkReload = true
  try { sessionStorage.setItem(KEY, String(Date.now())) } catch { /* ignore */ }
  try { if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k))) } catch { /* ignore */ }
  try { await Promise.all(((await navigator.serviceWorker?.getRegistrations()) ?? []).map((r) => r.unregister())) } catch { /* ignore */ }
  window.location.reload()
  return true
}

const valid = (m: unknown): boolean => !!m && typeof m === 'object' && 'default' in m && (m as { default: unknown }).default != null
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A dynamic import that never resolves to nothing: retries, bypasses stale caches, logs, recovers (see above). */
export async function loadModule<M extends { default: unknown }>(load: () => Promise<M>, what: string, recover = true): Promise<M> {
  let last: unknown
  for (let i = 0; i < 3; i++) {
    try {
      if (i === 2 && CSS_ERROR.test(msgOf(last))) allowMissingCss = true
      const m = await load()
      if (valid(m)) return m
      last = new Error(`ChunkLoadError: ${what} loaded empty`)
    } catch (e) {
      last = e
    } finally {
      allowMissingCss = false
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) break // offline: retrying will not help
    if (i === 1) {
      const url = failedFile(last)
      if (url) {
        await refetchFresh(url)
        if (/\.m?js$/.test(url)) {
          // A fresh address: browsers that remember a failed module would otherwise fail again without asking.
          try { const m = (await import(/* @vite-ignore */ `${url}${url.includes('?') ? '&' : '?'}retry=${Date.now()}`)) as M; if (valid(m)) return m } catch (e) { last = e }
        }
      }
    } else if (i === 0) await wait(400)
  }
  logLoadFailure(last, what)
  if (recover && (await recoverFromStaleChunk())) return new Promise<M>(() => {}) // keep the loader up while reloading
  throw isChunkError(last) ? last : Object.assign(new Error(`ChunkLoadError: ${what}: ${msgOf(last)}`), { cause: last })
}

/** lazy() for pages, through loadModule(). */
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>, what = 'page') {
  return lazy(() => loadModule(load, what))
}
