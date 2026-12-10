import { loadTrack, TRACKS } from '../content'
import { supabase } from './supabase'

/**
 * The AI reviewer runs on the server and cannot read the roadmap (it lives in the app). Trainers' browsers copy
 * the task texts into public.task_catalog whenever they change (hash compare, so normally nothing is sent).
 */
export async function buildCatalog() {
  const tracks = await Promise.all(TRACKS.map((t) => loadTrack(t.id)))
  const rows = tracks.flatMap((t) => t.levels.flatMap((l) => l.tasks.filter((x) => !x.retired).map((x) => ({
    task_id: x.id, track_id: t.id, level_id: l.id, level_no: l.number, level_slug: l.slug, level_title: l.title,
    title: x.title, description: x.description, proof: x.proof, hint: x.hint ?? null, xp: x.xp,
  }))))
  const bytes = new TextEncoder().encode(JSON.stringify(rows))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hash = [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('')
  return { hash, rows }
}

let synced: Promise<number> | null = null

/** Copy task texts if they changed since the last sync. At most once per page load. */
export function syncCatalog(currentHash: string | null | undefined, force = false) {
  if (synced && !force) return synced
  synced = (async () => {
    const { hash, rows } = await buildCatalog()
    if (hash === currentHash && !force) return 0
    const { data, error } = await supabase.rpc('sync_task_catalog', { p_hash: hash, p_rows: rows })
    if (error) { synced = null; throw error }
    return data as number
  })()
  return synced
}
