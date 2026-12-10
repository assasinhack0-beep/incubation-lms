import { drawCertificate, H, W, type CertData, type FontKey, type ImageKey, type Pen } from './layout'
import { FAMILY, loadCanvasFonts } from './fonts'

/** Draw onto a canvas at `scale` pixels per point (2.5 ≈ 2100 px wide, good for sharing). */
export async function drawToCanvas(canvas: HTMLCanvasElement, data: CertData, bitmaps: Partial<Record<ImageKey, ImageBitmap>>, scale: number) {
  await loadCanvasFonts()
  canvas.width = Math.round(W * scale)
  canvas.height = Math.round(H * scale)
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  const font = (f: FontKey, size: number) => `${size}px ${FAMILY[f]}`
  const spaced = 'letterSpacing' in ctx
  const width = (s: string, f: FontKey, size: number, sp = 0) => {
    ctx.save()
    ctx.font = font(f, size)
    if (spaced) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px'
    const w = ctx.measureText(s).width
    ctx.restore()
    return w + sp * Math.max(0, s.length - 1)
  }
  const paint = (p: { fill?: string; stroke?: string; lw?: number; opacity?: number }, draw: (mode: 'fill' | 'stroke') => void) => {
    ctx.save()
    ctx.globalAlpha = p.opacity ?? 1
    if (p.fill) { ctx.fillStyle = p.fill; draw('fill') }
    if (p.stroke) { ctx.strokeStyle = p.stroke; ctx.lineWidth = p.lw ?? 1; draw('stroke') }
    ctx.restore()
  }
  const pen: Pen = {
    rect(x, y, w, h, p) { paint(p, (m) => (m === 'fill' ? ctx.fillRect(x, y, w, h) : ctx.strokeRect(x, y, w, h))) },
    path(d, x, y, s, p) {
      paint(p, (m) => {
        ctx.translate(x, y)
        ctx.scale(s, s)
        if (m === 'stroke') ctx.lineWidth = (p.lw ?? 1) / s
        const path = new Path2D(d)
        if (m === 'fill') ctx.fill(path, 'nonzero')
        else ctx.stroke(path)
      })
    },
    text(s, x, y, o) {
      const w = width(s, o.font, o.size, o.spacing)
      let left = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x
      ctx.save()
      ctx.font = font(o.font, o.size)
      ctx.fillStyle = o.color
      ctx.textBaseline = 'alphabetic'
      if (!o.spacing) ctx.fillText(s, left, y)
      else for (const ch of s) { ctx.fillText(ch, left, y); left += width(ch, o.font, o.size) + o.spacing }
      ctx.restore()
    },
    width,
    image(k, x, y, w, h) {
      const b = bitmaps[k]
      if (b) { ctx.save(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(b, x, y, w, h); ctx.restore() }
    },
  }
  drawCertificate(pen, data)
}
