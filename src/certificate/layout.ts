import type { Certificate, CertSigner } from '../lib/types'

/**
 * The certificate, drawn once through a small "pen" interface so the PDF (vector, real text) and the PNG
 * (canvas) come out identical. Units are PDF points on A4 landscape, y grows downwards from the top.
 * Look: Ajrak block-print border in indigo and madder on ivory, Fraunces for the title and name.
 */
export const W = 841.89
export const H = 595.28

export const C = {
  ivory: '#F7F3EC',
  indigo: '#1E3A8A',
  indigoDeep: '#172C69',
  madder: '#B23A2E',
  ink: '#1C1A17',
  muted: '#5E574D',
}

export type FontKey = 'serif' | 'serifItalic' | 'sans' | 'sansBold'
export type ImageKey = 'logo' | 'director' | 'trainer'
export interface Paint { fill?: string; stroke?: string; lw?: number; opacity?: number }
export interface TextOpts { font: FontKey; size: number; color: string; align?: 'left' | 'center' | 'right'; spacing?: number }

export interface Pen {
  rect(x: number, y: number, w: number, h: number, p: Paint): void
  /** SVG path data in local units, placed at (x, y), scaled by s. */
  path(d: string, x: number, y: number, s: number, p: Paint): void
  /** y is the text baseline. */
  text(s: string, x: number, y: number, o: TextOpts): void
  width(s: string, font: FontKey, size: number, spacing?: number): number
  image(key: ImageKey, x: number, y: number, w: number, h: number): void
}

export interface CertImages { logo?: { w: number; h: number }; director?: { w: number; h: number }; trainer?: { w: number; h: number } }

export interface CertData {
  cert: Certificate
  /** Full verify address, encoded in the QR code. */
  verifyUrl: string
  images: CertImages
  /** Dark modules of the QR code as path data in module units, and its size in modules. */
  qr: { d: string; n: number }
}

// ---------------------------------------------------------------- motifs (unit size, centred on 0,0)
/** n-pointed star, outer radius 1. */
export function star(points = 8, inner = 0.42) {
  let d = ''
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : 1
    const a = (Math.PI * i) / points - Math.PI / 2
    d += `${i ? 'L' : 'M'}${(r * Math.cos(a)).toFixed(3)} ${(r * Math.sin(a)).toFixed(3)}`
  }
  return d + 'Z'
}
export function circle(r = 1) {
  return `M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0Z`
}
const diamond = 'M0 -1L1 0L0 1L-1 0Z'
/** Four-petal Ajrak flower (quatrefoil) built from four circles around a centre. */
const quatrefoil = [[0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]].map(([x, y]) => `M${x - 0.5} ${y}A0.5 0.5 0 1 0 ${x + 0.5} ${y}A0.5 0.5 0 1 0 ${x - 0.5} ${y}Z`).join('')
const STAR8 = star(8, 0.42)
const STAR4 = star(4, 0.35)

export const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Fonts are Latin only: keep accented letters as their base letter, drop anything else unprintable. */
export const printable = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^ -~ -ÿ–—‘’“”·]/g, '').trim()

// ---------------------------------------------------------------- drawing
function border(pen: Pen) {
  const o = 16, band = 30
  pen.rect(0, 0, W, H, { fill: C.ivory })
  // Faint block-print field: quatrefoils on a diamond grid.
  const step = 34
  for (let y = o + band + 22, row = 0; y < H - o - band - 10; y += step / 2, row++) {
    for (let x = o + band + 22 + (row % 2 ? step / 2 : 0); x < W - o - band - 10; x += step) {
      pen.path(quatrefoil, x, y, 5.2, { fill: C.indigo, opacity: 0.05 })
    }
  }
  // Indigo band with ivory stars and madder hearts, like a printed Ajrak border.
  pen.rect(o, o, W - 2 * o, band, { fill: C.indigo })
  pen.rect(o, H - o - band, W - 2 * o, band, { fill: C.indigo })
  pen.rect(o, o, band, H - 2 * o, { fill: C.indigo })
  pen.rect(W - o - band, o, band, H - 2 * o, { fill: C.indigo })
  const mid = o + band / 2
  const along = (len: number) => {
    const n = Math.floor((len - 2 * band) / 30)
    const gap = (len - 2 * band) / n
    return Array.from({ length: n }, (_, i) => band + gap * (i + 0.5))
  }
  const motif = (x: number, y: number) => {
    pen.path(STAR8, x, y, 9.5, { fill: C.ivory })
    pen.path(circle(), x, y, 3, { fill: C.madder })
  }
  const between = (x: number, y: number) => pen.path(diamond, x, y, 2.4, { fill: C.ivory, opacity: 0.85 })
  const xs = along(W - 2 * o).map((v) => v + o)
  const ys = along(H - 2 * o).map((v) => v + o)
  xs.forEach((x, i) => { motif(x, mid); motif(x, H - mid); if (i) { between(x - (xs[1] - xs[0]) / 2, mid); between(x - (xs[1] - xs[0]) / 2, H - mid) } })
  ys.forEach((y, i) => { motif(mid, y); motif(W - mid, y); if (i) { between(mid, y - (ys[1] - ys[0]) / 2); between(W - mid, y - (ys[1] - ys[0]) / 2) } })
  // Corner blocks: madder square with an ivory four-point star.
  for (const [x, y] of [[mid, mid], [W - mid, mid], [mid, H - mid], [W - mid, H - mid]]) {
    pen.rect(x - band / 2, y - band / 2, band, band, { fill: C.madder })
    pen.path(STAR4, x, y, 11, { fill: C.ivory })
    pen.path(circle(), x, y, 2.6, { fill: C.indigo })
  }
  // Inner rules: madder then indigo hairline.
  const i1 = o + band + 6, i2 = o + band + 10
  pen.rect(i1, i1, W - 2 * i1, H - 2 * i1, { stroke: C.madder, lw: 1.1 })
  pen.rect(i2, i2, W - 2 * i2, H - 2 * i2, { stroke: C.indigo, lw: 0.45 })
  for (const [x, y] of [[i2, i2], [W - i2, i2], [i2, H - i2], [W - i2, H - i2]]) pen.path(diamond, x, y, 4, { fill: C.madder })
}

function mark(pen: Pen, cx: number, top: number, size: number) {
  pen.path('M0.19 0H0.81A0.19 0.19 0 0 1 1 0.19V0.81A0.19 0.19 0 0 1 0.81 1H0.19A0.19 0.19 0 0 1 0 0.81V0.19A0.19 0.19 0 0 1 0.19 0Z', cx - size / 2, top, size, { fill: C.indigo })
  pen.path(STAR8, cx, top + size / 2, size * 0.33, { fill: C.ivory })
  pen.path(circle(), cx, top + size / 2, size * 0.086, { fill: C.madder })
}

function fit(pen: Pen, s: string, font: FontKey, size: number, max: number, min: number) {
  let z = size
  while (z > min && pen.width(s, font, z) > max) z -= 1
  return z
}

/** Centred line made of runs in different fonts. */
function runs(pen: Pen, parts: [string, FontKey, string][], cx: number, y: number, size: number) {
  const ws = parts.map(([s, f]) => pen.width(s, f, size))
  let x = cx - ws.reduce((a, b) => a + b, 0) / 2
  parts.forEach(([s, f, color], i) => { pen.text(s, x, y, { font: f, size, color }); x += ws[i] })
}

function signature(pen: Pen, cx: number, s: CertSigner | null, key: ImageKey, img?: { w: number; h: number }) {
  const lineY = 470
  if (!s?.name) return
  if (img) {
    const scale = Math.min(150 / img.w, 46 / img.h)
    const w = img.w * scale, h = img.h * scale
    pen.image(key, cx - w / 2, lineY - 3 - h, w, h)
  }
  pen.rect(cx - 82, lineY, 164, 0.7, { fill: C.ink, opacity: 0.55 })
  pen.text(printable(s.name), cx, lineY + 16, { font: 'sansBold', size: 10.5, color: C.ink, align: 'center' })
  pen.text(printable(s.title), cx, lineY + 29, { font: 'sans', size: 8.8, color: C.muted, align: 'center' })
}

export function drawCertificate(pen: Pen, data: CertData) {
  const { cert, images } = data
  const cx = W / 2
  border(pen)

  // Organisation
  if (images.logo) {
    const s = Math.min(150 / images.logo.w, 46 / images.logo.h)
    pen.image('logo', cx - (images.logo.w * s) / 2, 72 + (46 - images.logo.h * s) / 2, images.logo.w * s, images.logo.h * s)
  } else {
    mark(pen, cx, 72, 40)
  }
  const org = printable(cert.org.name || 'Incubation Center').toUpperCase()
  pen.text(org, cx, 136, { font: 'sansBold', size: fit(pen, org, 'sansBold', 10, 520, 7), color: C.indigo, align: 'center', spacing: 2.4 })
  if (cert.org.line) pen.text(printable(cert.org.line), cx, 149, { font: 'sans', size: 8.5, color: C.muted, align: 'center', spacing: 0.4 })

  // Title
  pen.text('Certificate of Completion', cx, 196, { font: 'serif', size: 34, color: C.indigo, align: 'center' })
  pen.rect(cx - 92, 211, 76, 0.8, { fill: C.madder })
  pen.rect(cx + 16, 211, 76, 0.8, { fill: C.madder })
  pen.path(diamond, cx, 211.4, 4.2, { fill: C.madder })
  pen.path(diamond, cx - 92, 211.4, 1.8, { fill: C.madder })
  pen.path(diamond, cx + 92, 211.4, 1.8, { fill: C.madder })

  pen.text('This is to certify that', cx, 242, { font: 'serifItalic', size: 13, color: C.muted, align: 'center' })

  // Name
  const name = printable(cert.full_name)
  const nz = fit(pen, name, 'serif', 42, 600, 22)
  pen.text(name, cx, 292, { font: 'serif', size: nz, color: C.ink, align: 'center' })
  const nw = Math.max(300, Math.min(640, pen.width(name, 'serif', nz) + 50))
  pen.rect(cx - nw / 2, 304, nw, 0.8, { fill: C.madder, opacity: 0.8 })

  // What they did
  const track = printable(cert.track_title)
  runs(pen, [['has successfully completed the ', 'sans', C.ink], [track, 'sansBold', C.indigo], [' programme', 'sans', C.ink]], cx, 330, 12.5)
  const st = cert.stats
  const nf = (n: number) => n.toLocaleString('en-US')
  const facts = [`${st.levels} levels`, `${nf(st.tasks)} tasks`, st.xp ? `${nf(st.xp)} XP` : '', st.projects ? `${st.projects} reviewed projects` : ''].filter(Boolean).join('   ·   ')
  pen.text(facts, cx, 350, { font: 'sans', size: 10, color: C.muted, align: 'center' })

  // Dates
  for (const [x, label, value] of [[cx - 100, 'STARTED', cert.started_on], [cx + 100, 'COMPLETED', cert.completed_on]] as const) {
    pen.text(label, x, 380, { font: 'sansBold', size: 7.5, color: C.madder, align: 'center', spacing: 1.6 })
    pen.text(longDate(value), x, 395, { font: 'sans', size: 11, color: C.ink, align: 'center' })
  }
  pen.path(diamond, cx, 388, 2.4, { fill: C.indigo, opacity: 0.5 })

  // Signatures and the check code
  signature(pen, 190, cert.signers.director, 'director', images.director)
  signature(pen, W - 190, cert.signers.trainer, 'trainer', images.trainer)
  const q = 62, qx = cx - q / 2, qy = 418
  pen.rect(qx - 5, qy - 5, q + 10, q + 10, { fill: '#FFFFFF' })
  pen.rect(qx - 5, qy - 5, q + 10, q + 10, { stroke: C.indigo, lw: 0.6 })
  pen.path(data.qr.d, qx, qy, q / data.qr.n, { fill: C.ink })
  pen.text(`Certificate ID  ${cert.id}`, cx, qy + q + 18, { font: 'sansBold', size: 8.5, color: C.ink, align: 'center', spacing: 0.3 })
  pen.text(`Verify at ${data.verifyUrl.replace(/^https?:\/\//, '')}`, cx, qy + q + 30, { font: 'sans', size: 7.2, color: C.muted, align: 'center' })
}
