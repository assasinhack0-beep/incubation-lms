import type { Certificate } from '../lib/types'
import { loadAsset, type AssetSlot } from '../lib/certAssets'
import type { CertData, ImageKey } from './layout'
import { qrPath } from './qr'
import { drawToCanvas } from './canvas'

/**
 * Certificate renderer. Loaded on demand (dynamic import) so pdf-lib, the QR encoder and the four
 * certificate fonts never touch the main bundle.
 */
export const verifyUrl = (id: string) => `${location.origin}/verify/${id}`

interface Prepared { data: CertData; png: Partial<Record<ImageKey, Uint8Array>>; bitmaps: Partial<Record<ImageKey, ImageBitmap>> }

async function prepare(cert: Certificate): Promise<Prepared> {
  const want: [ImageKey, AssetSlot, number | null | undefined][] = [
    ['logo', 'logo', cert.org.logo],
    ['director', 'director', cert.signers.director?.sig],
    ['trainer', cert.signers.trainer?.slot === 'girls' ? 'girls' : 'boys', cert.signers.trainer?.sig],
  ]
  const png: Prepared['png'] = {}
  const bitmaps: Prepared['bitmaps'] = {}
  const images: CertData['images'] = {}
  await Promise.all(want.map(async ([key, slot, v]) => {
    if (!v) return
    try {
      const bytes = await loadAsset(slot, v)
      const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/png' }))
      png[key] = bytes
      bitmaps[key] = bmp
      images[key] = { w: bmp.width, h: bmp.height }
    } catch {
      // A missing image leaves the space empty (the name and title are still printed).
    }
  }))
  const url = verifyUrl(cert.id)
  return { data: { cert, verifyUrl: url, images, qr: qrPath(url) }, png, bitmaps }
}

const fileBase = (c: Certificate) => `Certificate-${c.full_name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')}-${c.id}`

function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export async function pdfBlob(cert: Certificate) {
  const p = await prepare(cert)
  const { makePdf } = await import('./pdf') // pdf-lib + fontkit: only when a PDF is asked for
  return new Blob([(await makePdf(p.data, p.png)) as BlobPart], { type: 'application/pdf' })
}

export async function downloadPdf(cert: Certificate) {
  save(await pdfBlob(cert), `${fileBase(cert)}.pdf`)
}

export async function pngBlob(cert: Certificate, scale = 2.5) {
  const p = await prepare(cert)
  const canvas = document.createElement('canvas')
  await drawToCanvas(canvas, p.data, p.bitmaps, scale)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) throw new Error('Could not make the image.')
  return blob
}

export async function downloadPng(cert: Certificate) {
  save(await pngBlob(cert), `${fileBase(cert)}.png`)
}

/** Draw a preview into an on-screen canvas (sized by CSS; drawn at the device pixel ratio). */
export async function renderPreview(canvas: HTMLCanvasElement, cert: Certificate) {
  const p = await prepare(cert)
  const cssW = canvas.clientWidth || 800
  await drawToCanvas(canvas, p.data, p.bitmaps, (cssW / 841.89) * Math.min(2, window.devicePixelRatio || 1))
}
