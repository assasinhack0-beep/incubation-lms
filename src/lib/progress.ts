import type { Level, Task, Track } from '../content'
import type { ProgressRow, OutreachLog } from './types'

export const isDone = (r?: Pick<ProgressRow, 'status'>) => !!r && (r.status === 'done' || r.status === 'approved')

export interface LevelState {
  level: Level
  tasks: Task[]
  done: number
  total: number
  pct: number
  complete: boolean
  unlocked: boolean
  current: boolean
  pending: number
  changes: number
  xp: number
  xpTotal: number
}

export interface TrackState {
  levels: LevelState[]
  done: number
  total: number
  pct: number
  xp: number
  xpTotal: number
  completedLevels: number
  currentIndex: number
  pending: number
  changes: number
}

/** Pure function: derive everything from static content + progress rows. */
export function computeTrack(track: Track, byTask: Map<string, Pick<ProgressRow, 'status'>> | Set<string>): TrackState {
  const doneFn = (id: string) => (byTask instanceof Set ? byTask.has(id) : isDone(byTask.get(id)))
  const statusOf = (id: string) => (byTask instanceof Set ? undefined : byTask.get(id)?.status)

  let prevComplete = true
  let currentIndex = -1
  const levels: LevelState[] = track.levels.map((level, i) => {
    const tasks = level.tasks.filter((t) => !t.retired)
    let done = 0, xp = 0, xpTotal = 0, pending = 0, changes = 0
    for (const t of tasks) {
      xpTotal += t.xp
      if (doneFn(t.id)) { done++; xp += t.xp }
      const s = statusOf(t.id)
      if (s === 'submitted') pending++
      if (s === 'changes_requested') changes++
    }
    const complete = tasks.length > 0 && done === tasks.length
    const unlocked = prevComplete
    const current = unlocked && !complete && currentIndex === -1
    if (current) currentIndex = i
    prevComplete = prevComplete && complete
    return {
      level, tasks, done, total: tasks.length,
      pct: tasks.length ? done / tasks.length : 0,
      complete, unlocked, current, pending, changes, xp, xpTotal,
    }
  })

  const done = levels.reduce((a, l) => a + l.done, 0)
  const total = levels.reduce((a, l) => a + l.total, 0)
  return {
    levels,
    done,
    total,
    pct: total ? done / total : 0,
    xp: levels.reduce((a, l) => a + l.xp, 0),
    xpTotal: levels.reduce((a, l) => a + l.xpTotal, 0),
    completedLevels: levels.filter((l) => l.complete).length,
    currentIndex: currentIndex === -1 ? levels.length - 1 : currentIndex,
    pending: levels.reduce((a, l) => a + l.pending, 0),
    changes: levels.reduce((a, l) => a + l.changes, 0),
  }
}

export const RANKS = [
  { min: 0, name: 'Rookie', emoji: '🌱' },
  { min: 0.1, name: 'Explorer', emoji: '🧭' },
  { min: 0.3, name: 'Builder', emoji: '🛠️' },
  { min: 0.55, name: 'Pro', emoji: '⚡' },
  { min: 0.8, name: 'Job-Ready', emoji: '🎯' },
  { min: 1, name: 'Legend', emoji: '🏆' },
]

export function rankFor(pct: number) {
  let r = RANKS[0]
  for (const x of RANKS) if (pct >= x.min) r = x
  const idx = RANKS.indexOf(r)
  const next = RANKS[idx + 1]
  return { ...r, next, toNext: next ? (pct - r.min) / (next.min - r.min) : 1 }
}

/** Local YYYY-MM-DD (the student's own calendar day). */
export function dayKey(d: Date = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}

/** Consecutive active days ending today (or yesterday, so a streak isn't lost before you've worked today). */
export function streak(days: Iterable<string>) {
  const set = new Set(days)
  const d = new Date()
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1) }
  return n
}

export const OUTREACH_CHANNELS = [
  { key: 'linkedin_requests', label: 'LinkedIn connection requests', short: 'LI requests', target: 20, color: '#3b82f6' },
  { key: 'linkedin_dms', label: 'LinkedIn DMs', short: 'LI DMs', target: 15, color: '#6366f1' },
  { key: 'social_dms', label: 'Instagram / Facebook / WhatsApp DMs', short: 'Social DMs', target: 25, color: '#ec4899' },
  { key: 'emails', label: 'Cold emails', short: 'Emails', target: 25, color: '#f59e0b' },
  { key: 'followups', label: 'Follow-ups', short: 'Follow-ups', target: 10, color: '#10b981' },
  { key: 'proposals', label: 'Proposals / comments (Upwork, Fiverr, groups)', short: 'Proposals', target: 5, color: '#a855f7' },
] as const

export const OUTREACH_RESULTS = [
  { key: 'replies', label: 'Replies' },
  { key: 'calls', label: 'Calls booked' },
  { key: 'clients', label: 'Clients won' },
] as const

export type OutreachKey = (typeof OUTREACH_CHANNELS)[number]['key']

export const touches = (l: Pick<OutreachLog, OutreachKey>) =>
  OUTREACH_CHANNELS.reduce((a, c) => a + (l[c.key] ?? 0), 0)

export function timeAgo(iso: string | null | undefined) {
  if (!iso) return 'never'
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  const d = Math.floor(s / 86400)
  return d === 1 ? 'yesterday' : `${d}d ago`
}
