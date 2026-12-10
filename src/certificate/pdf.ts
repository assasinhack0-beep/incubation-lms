import { PDFDocument, rgb, setCharacterSpacing, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { drawCertificate, H, W, type CertData, type FontKey, type ImageKey, type Pen } from './layout'
import { fontBytes } from './fonts'

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)

/** A4 landscape PDF: vector shapes, real (selectable) text, embedded subset fonts. */
export async function makePdf(data: CertData, png: Partial<Record<ImageKey, Uint8Array>>) {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const c = data.cert
  doc.setTitle(`Certificate of Completion: ${c.full_name}`)
  doc.setAuthor(c.org.name)
  doc.setSubject(`${c.track_title}. Certificate ID ${c.id}. Verify at ${data.verifyUrl}`)
  doc.setCreator(c.org.name)
  doc.setKeywords(['certificate', c.id])
  const fonts = {} as Record<FontKey, PDFFont>
  for (const k of ['serif', 'serifItalic', 'sans', 'sansBold'] as FontKey[]) fonts[k] = await doc.embedFont(await fontBytes(k), { subset: true })
  const imgs: Partial<Record<ImageKey, PDFImage>> = {}
  for (const [k, b] of Object.entries(png) as [ImageKey, Uint8Array][]) imgs[k] = await doc.embedPng(b)
  const page: PDFPage = doc.addPage([W, H])

  const width = (s: string, f: FontKey, size: number, sp = 0) => fonts[f].widthOfTextAtSize(s, size) + sp * Math.max(0, s.length - 1)
  const pen: Pen = {
    rect(x, y, w, h, p) {
      page.drawRectangle({
        x, y: H - y - h, width: w, height: h,
        color: p.fill ? hex(p.fill) : undefined, opacity: p.opacity,
        borderColor: p.stroke ? hex(p.stroke) : undefined, borderWidth: p.stroke ? p.lw ?? 1 : 0, borderOpacity: p.opacity,
      })
    },
    path(d, x, y, s, p) {
      page.drawSvgPath(d, {
        x, y: H - y, scale: s,
        color: p.fill ? hex(p.fill) : undefined, opacity: p.opacity,
        borderColor: p.stroke ? hex(p.stroke) : undefined, borderWidth: p.stroke ? p.lw ?? 1 : undefined, borderOpacity: p.opacity,
      })
    },
    text(s, x, y, o) {
      const w = width(s, o.font, o.size, o.spacing)
      const left = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x
      if (o.spacing) page.pushOperators(setCharacterSpacing(o.spacing))
      page.drawText(s, { x: left, y: H - y, size: o.size, font: fonts[o.font], color: hex(o.color) })
      if (o.spacing) page.pushOperators(setCharacterSpacing(0))
    },
    width,
    image(k, x, y, w, h) {
      const im = imgs[k]
      if (im) page.drawImage(im, { x, y: H - y - h, width: w, height: h })
    },
  }
  drawCertificate(pen, data)
  return doc.save()
}
