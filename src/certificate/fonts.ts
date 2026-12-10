// Self-hosted static fonts (Latin) for the certificate. WOFF (not WOFF2) because the PDF library reads it.
import serif from '@fontsource/fraunces/files/fraunces-latin-600-normal.woff?url'
import serifItalic from '@fontsource/fraunces/files/fraunces-latin-400-italic.woff?url'
import sans from '@fontsource/geist/files/geist-latin-400-normal.woff?url'
import sansBold from '@fontsource/geist/files/geist-latin-600-normal.woff?url'
import type { FontKey } from './layout'

export const FONT_URLS: Record<FontKey, string> = { serif, serifItalic, sans, sansBold }
/** Family names used on the canvas (distinct from the app's variable fonts). */
export const FAMILY: Record<FontKey, string> = { serif: 'CertSerif', serifItalic: 'CertSerifItalic', sans: 'CertSans', sansBold: 'CertSansBold' }

const bytes = new Map<FontKey, Promise<ArrayBuffer>>()
export function fontBytes(k: FontKey) {
  if (!bytes.has(k)) bytes.set(k, fetch(FONT_URLS[k]).then((r) => { if (!r.ok) throw new Error('font'); return r.arrayBuffer() }))
  return bytes.get(k)!
}

let loaded: Promise<void> | null = null
/** Register the four faces with the document so the canvas can use them. */
export function loadCanvasFonts() {
  loaded ??= Promise.all((Object.keys(FONT_URLS) as FontKey[]).map(async (k) => {
    const face = new FontFace(FAMILY[k], await fontBytes(k))
    await face.load()
    document.fonts.add(face)
  })).then(() => undefined).catch((e) => { loaded = null; throw e })
  return loaded
}
