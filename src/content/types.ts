/**
 * Roadmap content model.
 *
 * Roadmaps live in code (not the database) on purpose: they are served once from
 * the CDN, cached by the browser, and cost zero database egress. The database
 * only stores small progress rows keyed by the task ids generated here.
 *
 * IMPORTANT: task ids are `${levelId}.${index}`. To keep student progress
 * intact, only APPEND tasks to a level and only APPEND levels to a track.
 * Never reorder or delete existing ones (mark them `retired: true` instead).
 */

export type ProofType = 'check' | 'link' | 'text'

export type LevelKind = 'foundation' | 'build' | 'ai' | 'career' | 'outreach' | 'bonus'

export interface Resource {
  label: string
  url: string
}

export interface TaskInput {
  /** Title, short and actionable. */
  t: string
  /** What to do and what "done" means. */
  d: string
  /** How the student proves it. check = self-tick, link = URL reviewed by a trainer, text = written answer reviewed by a trainer. */
  proof?: ProofType
  /** Hint shown in the proof box (what link/text we expect). */
  hint?: string
  /** XP override. Defaults: check 10, text 20, link 30. */
  xp?: number
  /** Resource links. */
  r?: [string, string][]
  retired?: boolean
}

export interface Task {
  id: string
  title: string
  description: string
  proof: ProofType
  hint?: string
  xp: number
  resources: Resource[]
  retired?: boolean
}

export interface LevelInput {
  slug: string
  title: string
  kind: LevelKind
  /** Suggested duration, e.g. "2 weeks". */
  duration: string
  /** One-line outcome. */
  goal: string
  /** How AI changes the way this level should be learned or done. */
  aiAngle: string
  tasks: TaskInput[]
}

export interface Level {
  id: string
  number: number
  slug: string
  title: string
  kind: LevelKind
  duration: string
  goal: string
  aiAngle: string
  tasks: Task[]
}

export interface Track {
  id: TrackId
  title: string
  /** Why the old roadmap is not enough anymore. */
  aiShift: string[]
  /** Job titles to search on Indeed / LinkedIn. */
  roles: string[]
  levels: Level[]
}

export type TrackId =
  | 'web'
  | 'marketing'
  | 'design'
  | 'ai-engineer'
  | 'automation'
  | 'app'
  | 'branding'
  | 'content'

const DEFAULT_XP: Record<ProofType, number> = { check: 10, text: 20, link: 30 }

export function buildTrack(
  id: TrackId,
  title: string,
  aiShift: string[],
  roles: string[],
  levels: LevelInput[],
): Track {
  return {
    id,
    title,
    aiShift,
    roles,
    levels: levels.map((lv, i) => {
      const levelId = `${id}.${lv.slug}`
      return {
        id: levelId,
        number: i + 1,
        slug: lv.slug,
        title: lv.title,
        kind: lv.kind,
        duration: lv.duration,
        goal: lv.goal,
        aiAngle: lv.aiAngle,
        tasks: lv.tasks.map((t, j) => {
          const proof = t.proof ?? 'check'
          return {
            id: `${levelId}.${j + 1}`,
            title: t.t,
            description: t.d,
            proof,
            hint: t.hint,
            xp: t.xp ?? DEFAULT_XP[proof],
            resources: (t.r ?? []).map(([label, url]) => ({ label, url })),
            retired: t.retired,
          }
        }),
      }
    }),
  }
}
