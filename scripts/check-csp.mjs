// Build check: the inline theme script in index.html must match the sha256 allowed in the CSP
// (vercel.json and netlify.toml), otherwise the browser blocks it and the page flashes the wrong theme.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const html = readFileSync('dist/index.html', 'utf8')
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
const want = scripts.map((s) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`)
let bad = false
for (const file of ['vercel.json', 'netlify.toml']) {
  const text = readFileSync(file, 'utf8')
  for (const h of want) if (!text.includes(h)) { console.error(`CSP in ${file} is missing ${h} (inline script in index.html changed?)`); bad = true }
}
if (bad) process.exit(1)
console.log(`CSP ok: ${want.length} inline script hash(es) present in vercel.json and netlify.toml`)
