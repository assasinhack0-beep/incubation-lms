import type { Track, TrackId } from './types'

export interface TrackMeta {
  id: TrackId
  title: string
  short: string
  tagline: string
  /** Tailwind-compatible hex colours for gradients. */
  from: string
  to: string
  emoji: string
}

/** Lightweight metadata, always in the main bundle. Full tracks are code-split. */
export const TRACKS: TrackMeta[] = [
  { id: 'web', title: 'Web Development', short: 'Web Dev', tagline: 'HTML → React → Node → DB → Ship', from: '#6366f1', to: '#22d3ee', emoji: '💻' },
  { id: 'marketing', title: 'Digital Marketing', short: 'Marketing', tagline: 'Strategy, ads, SEO + GEO, funnels', from: '#f97316', to: '#facc15', emoji: '📈' },
  { id: 'design', title: 'Graphic Designing', short: 'Design', tagline: 'Taste, brand systems, AI art direction', from: '#ec4899', to: '#a855f7', emoji: '🎨' },
  { id: 'ai-engineer', title: 'AI Engineer', short: 'AI Eng', tagline: 'Python, LLMs, RAG, agents, evals', from: '#10b981', to: '#3b82f6', emoji: '🧠' },
  { id: 'automation', title: 'AI Automation', short: 'Automation', tagline: 'n8n, Make, Zapier + code', from: '#8b5cf6', to: '#06b6d4', emoji: '⚙️' },
  { id: 'app', title: 'App Development', short: 'Apps', tagline: 'Flutter / React Native → Play Store', from: '#0ea5e9', to: '#14b8a6', emoji: '📱' },
  { id: 'branding', title: 'Social Media & Personal Branding', short: 'Social', tagline: 'Content, community, ghostwriting', from: '#f43f5e', to: '#fb923c', emoji: '✨' },
  { id: 'content', title: 'Content Creation', short: 'Content', tagline: 'Story, video, UGC, editing', from: '#eab308', to: '#ef4444', emoji: '🎬' },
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

const cache = new Map<TrackId, Promise<Track>>()

export function loadTrack(id: TrackId): Promise<Track> {
  let p = cache.get(id)
  if (!p) {
    p = loaders[id]().then((m) => m.default)
    cache.set(id, p)
  }
  return p
}

export function isTrackId(v: unknown): v is TrackId {
  return typeof v === 'string' && v in loaders
}

export type { Track, TrackId, Level, Task, ProofType, LevelKind } from './types'
