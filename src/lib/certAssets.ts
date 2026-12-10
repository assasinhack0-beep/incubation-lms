import { storage } from './supabase'
import { HumanError } from './errors'

/**
 * Logo and signature images for certificates: small PNGs in the private "cert-assets" bucket, named
 * <slot>-<version>.png and never overwritten, so each version is downloaded once per device (Cache API)
 * and old certificates keep the signature they were issued with.
 */
export type AssetSlot = 'logo' | 'director' | 'boys' | 'girls'
const BUCKET = 'cert-assets'
const CACHE = 'cert-assets-v1'
const MAX_BYTES = 140 * 1024

export const assetName = (slot: AssetSlot, v: number) => `${slot}-${v}.png`

/** PNG bytes of an asset version (from the device cache, else one download). */
export async function loadAsset(slot: AssetSlot, v: number): Promise<Uint8Array> {
  const key = `${location.origin}/__cert/${assetName(slot, v)}`
  const cache = 'caches' in window ? await caches.open(CACHE).catch(() => null) : null
  const hit = await cache?.match(key)
  if (hit) return new Uint8Array(await hit.arrayBuffer())
  const { data, error } = await (await storage()).from(BUCKET).download(assetName(slot, v))
  if (error || !data) throw error ?? new Error('Missing certificate image')
  await cache?.put(key, new Response(data, { headers: { 'content-type': 'image/png' } }))
  return new Uint8Array(await data.arrayBuffer())
}

/**
 * Picked image → small transparent PNG. Signatures photographed on white paper: near-white pixels become
 * transparent and the ink is darkened, so it sits cleanly on the ivory certificate.
 */
export async function processImage(file: File, kind: 'logo' | 'signature'): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new HumanError('Please pick an image file (PNG or JPG).')
  if (file.size > 4 * 1024 * 1024) throw new HumanError('That image is over 4 MB. Please pick a smaller one.')
  const bmp = await createImageBitmap(file).catch(() => { throw new HumanError('Could not read this image.') })
  const [maxW, maxH] = kind === 'logo' ? [400, 400] : [600, 220]
  let scale = Math.min(1, maxW / bmp.width, maxH / bmp.height)
  for (let i = 0; i < 4; i++) {
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(bmp.width * scale))
    c.height = Math.max(1, Math.round(bmp.height * scale))
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, 0, c.width, c.height)
    if (kind === 'signature') {
      const img = ctx.getImageData(0, 0, c.width, c.height)
      const d = img.data
      for (let p = 0; p < d.length; p += 4) {
        const lum = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]
        // 0 at paper white (≥ 215), 255 at ink (≤ 120), smooth in between.
        const a = Math.max(0, Math.min(1, (215 - lum) / 95))
        d[p + 3] = Math.round(d[p + 3] * a)
        const k = lum < 160 ? 0.55 : 0.8
        d[p] *= k; d[p + 1] *= k; d[p + 2] *= k
      }
      ctx.putImageData(img, 0, 0)
    }
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
    if (blob && blob.size <= MAX_BYTES) return blob
    scale *= 0.75
  }
  throw new HumanError('This image is too detailed to keep small. Try a simpler or smaller one.')
}

export async function uploadAsset(slot: AssetSlot, v: number, blob: Blob) {
  const { error } = await (await storage()).from(BUCKET).upload(assetName(slot, v), blob, { contentType: 'image/png', cacheControl: '31536000', upsert: false })
  if (error) throw error
}
