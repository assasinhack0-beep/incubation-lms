import type { Track, TrackId } from './types'

export interface TrackMeta {
  id: TrackId
  title: string
  short: string
  tagline: string
  /** Tailwind-compatible hex colours for gradients. */
  from: string
  to: string
}

/** Lightweight metadata, always in the main bundle. Full tracks are code-split. */
export const TRACKS: TrackMeta[] = [
  { id: 'web', title: 'Web Development', short: 'Web Dev', tagline: 'HTML → React → Node → DB → Ship', from: '#3A5BA0', to: '#2E4983' },
  { id: 'marketing', title: 'Digital Marketing', short: 'Marketing', tagline: 'Strategy, ads, SEO + GEO, funnels', from: '#A65A2C', to: '#8A4A23' },
  { id: 'design', title: 'Graphic Designing', short: 'Design', tagline: 'Taste, brand systems, AI art direction', from: '#9A4763', to: '#7E3951' },
  { id: 'ai-engineer', title: 'AI Engineer', short: 'AI Eng', tagline: 'Python, LLMs, RAG, agents, evals', from: '#2F6E5A', to: '#255849' },
  { id: 'automation', title: 'AI Automation', short: 'Automation', tagline: 'n8n, Make, Zapier + code', from: '#57528F', to: '#464275' },
  { id: 'app', title: 'App Development', short: 'Apps', tagline: 'Flutter / React Native → Play Store', from: '#2A6878', to: '#215461' },
  { id: 'branding', title: 'Social Media & Personal Branding', short: 'Social', tagline: 'Content, community, ghostwriting', from: '#A63E33', to: '#87322A' },
  { id: 'content', title: 'Content Creation', short: 'Content', tagline: 'Story, video, UGC, editing', from: '#85691E', to: '#6C5518' },
]

export const TRACK_BY_ID = Object.fromEntries(TRACKS.map((t) => [t.id, t])) as Record<TrackId, TrackMeta>

const loaders: Record<TrackId, () => Promise<{ default: Track }>> = {
  web: () => import('./tracks/web'),
  marketing: () => import('./tracks/marketing'),
  design: () => import('./tracks/design'),
  'ai-engineer': () => import('./tracks/ai-engineer'),
  automation: () => import('./tracks/automation'),
  app: () => import('./tracks/app'),
  branding: () => import('./tracks/branding'),
  content: () => import('./tracks/content'),
}

import { loadModule } from '../lib/chunks'

const cache = new Map<TrackId, Promise<Track>>()

/** A roadmap's content (one code file per field). Never resolves to undefined: loadModule retries, bypasses stale
 *  caches and recovers (lib/chunks.ts). A failed load is not kept, so the next call tries again (item 27b). */
export function loadTrack(id: TrackId): Promise<Track> {
  let p = cache.get(id)
  if (!p) {
    p = loadModule(loaders[id], `track ${id}`).then((m) => m.default)
    cache.set(id, p)
    p.catch(() => { if (cache.get(id) === p) cache.delete(id) })
  }
  return p
}

export function isTrackId(v: unknown): v is TrackId {
  return typeof v === 'string' && v in loaders
}

export type { Track, TrackId, Level, Task, ProofType, LevelKind } from './types'
