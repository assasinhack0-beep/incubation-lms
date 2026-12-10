// After `vite build`: put the static sign-in page into dist/index.html (see src/prerender.tsx).
// Signed-in devices hide it with CSS ([data-auth], set by the inline script); main.tsx hydrates it for others.
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
try {
  const { renderLogin } = await vite.ssrLoadModule('/src/prerender.tsx')
  const html = renderLogin()
  const file = 'dist/index.html'
  const page = readFileSync(file, 'utf8')
  if (!page.includes('<div id="root"></div>')) throw new Error('prerender: <div id="root"></div> not found')
  writeFileSync(file, page.replace('<div id="root"></div>', `<div id="root" data-prerendered>${html}</div>`))
  console.log(`prerender: sign-in page added (${(html.length / 1024).toFixed(1)} KB)`)
} finally {
  await vite.close()
}
