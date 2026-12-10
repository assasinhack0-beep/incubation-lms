import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** <head> hints: connect to Supabase early and preload the two fonts used on first paint. */
function headHints(mode: string): Plugin {
  const sb = loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL
  return {
    name: 'head-hints',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const tags: { tag: string; attrs: Record<string, string | boolean>; injectTo: 'head' }[] = []
        if (sb?.startsWith('https://')) {
          const origin = new URL(sb).origin
          tags.push({ tag: 'link', attrs: { rel: 'preconnect', href: origin, crossorigin: true }, injectTo: 'head' })
          tags.push({ tag: 'link', attrs: { rel: 'dns-prefetch', href: origin }, injectTo: 'head' })
        }
        for (const f of Object.keys(ctx.bundle ?? {})) {
          if (/(geist|fraunces)-latin-wght-normal-[\w-]+\.woff2$/.test(f)) {
            tags.push({ tag: 'link', attrs: { rel: 'preload', href: '/' + f, as: 'font', type: 'font/woff2', crossorigin: true }, injectTo: 'head' })
          }
        }
        return tags
      },
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), headHints(mode)],
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('@supabase')) return 'supabase'
            if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@tanstack)\//.test(id)) return 'react'
          }
        },
      },
    },
  },
}))
