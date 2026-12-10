import qrcode from 'qrcode-generator'

/** QR code as one path of dark modules (row runs), in module units. Error correction M. */
export function qrPath(text: string) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.isDark(r, c)) continue
      let e = c
      while (e + 1 < n && qr.isDark(r, e + 1)) e++
      d += `M${c} ${r}h${e - c + 1}v1h${c - e - 1}z`
      c = e
    }
  }
  return { d, n }
}
