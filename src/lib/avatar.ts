import { storage, supabase } from './supabase'
import { HumanError } from './errors'

/**
 * Profile photos. One square image per person in the private "avatars" bucket, named by user id.
 * Egress rules: the app shrinks every photo to 256 px (~10–30 KB) before upload, and each version is
 * downloaded once per device and kept in the Cache API; a new version (profiles.avatar_version) is the
 * only thing that triggers a new download.
 */
export const AVATAR_PX = 256
export const MAX_INPUT_BYTES = 2 * 1024 * 1024
const TARGET_BYTES = 40 * 1024
const CACHE = 'avatars-v1'
const BUCKET = 'avatars'

/** Visible square of the source image, in source pixels. */
export interface Crop { sx: number; sy: number; size: number }

function toBlob(canvas: HTMLCanvasElement, type: string, q: number) {
  return new Promise<Blob | null>((res) => canvas.toBlob(res, type, q))
}

/** Crop + resize to 256 px WebP (JPEG where the browser cannot encode WebP), aiming for ≤40 KB. */
export async function renderAvatar(img: HTMLImageElement, crop: Crop): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = AVATAR_PX
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, crop.sx, crop.sy, crop.size, crop.size, 0, 0, AVATAR_PX, AVATAR_PX)
  let blob: Blob | null = null
  for (const q of [0.82, 0.72, 0.6, 0.5]) {
    blob = await toBlob(canvas, 'image/webp', q)
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', q)
    if (blob && blob.size <= TARGET_BYTES) break
  }
  if (!blob) throw new HumanError('Could not process this image.')
  return blob
}

/** Read a picked file into an <img>, after checking type and size. */
export function loadImage(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/')) return Promise.reject(new HumanError('Please pick an image file.'))
  if (file.size > MAX_INPUT_BYTES) return Promise.reject(new HumanError('That photo is over 2 MB. Please pick a smaller one.'))
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => { URL.revokeObjectURL(url); reject(new HumanError('Could not read this image.')) }
    img.src = url
  })
}

const cacheKey = (id: string, v: number) => `${location.origin}/__avatar/${id}?v=${v}`

async function openCache() {
  try { return 'caches' in window ? await caches.open(CACHE) : null } catch { return null }
}

/** Object URL for a user's photo version: from the device cache, else one download. */
export async function loadAvatar(id: string, v: number): Promise<string> {
  const cache = await openCache()
  const key = cacheKey(id, v)
  const hit = await cache?.match(key)
  if (hit) return URL.createObjectURL(await hit.blob())
  const { data, error } = await (await storage()).from(BUCKET).download(id)
  if (error || !data) throw error ?? new Error('No photo')
  if (cache) {
    // Drop older versions of this person's photo, then keep this one.
    for (const req of await cache.keys()) if (req.url.includes(`/__avatar/${id}?`)) await cache.delete(req)
    await cache.put(key, new Response(data, { headers: { 'content-type': data.type } }))
  }
  return URL.createObjectURL(data)
}

/** Upload (or replace) and bump the version. Returns the new version. */
export async function uploadAvatar(id: string, blob: Blob): Promise<number> {
  const up = await (await storage()).from(BUCKET).upload(id, blob, { upsert: true, contentType: blob.type, cacheControl: '31536000' })
  if (up.error) throw up.error
  const { data, error } = await supabase.rpc('set_avatar', { p_user: id, p_present: true })
  if (error) throw error
  const v = data as number
  const cache = await openCache()
  await cache?.put(cacheKey(id, v), new Response(blob, { headers: { 'content-type': blob.type } }))
  return v
}

/** Delete the stored object (Storage API, so the file itself is gone) and clear the version. */
export async function removeAvatar(id: string, clearVersion = true) {
  const { error } = await (await storage()).from(BUCKET).remove([id])
  if (error) throw error
  if (clearVersion) {
    const r = await supabase.rpc('set_avatar', { p_user: id, p_present: false })
    if (r.error) throw r.error
  }
}
