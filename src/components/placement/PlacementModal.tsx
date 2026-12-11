import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ArrowRight, Check, ChevronDown, MapPinned, RotateCcw, X } from 'lucide-react'
import type { Track } from '../../content'
import type { TrackState } from '../../lib/progress'
import type { Profile, ProgressRow } from '../../lib/types'
import { previewPlacement } from '../../lib/placement'
import { useAdminSettings, useSetLevel } from '../../lib/queries'
import { errorMessage } from '../../lib/supabase'
import { Modal, cx } from '../ui'
import { PlacementTasks } from './PlacementTasks'
import { Busy } from '../Busy'

interface Props { student: Profile; track: Track; state: TrackState; rows: Map<string, ProgressRow>; open: boolean; onClose: () => void }

/** "Set current level": move a student who started before the app to any level, with a preview of what changes. */
const ic = 'mr-1 inline align-[-2px]'
export function PlacementModal({ student, track, state, rows, open, onClose }: Props) {
  const current = state.levels[state.currentIndex].level.number
  const [level, setLevel] = useState(current)
  const [skip, setSkip] = useState<Set<string>>(new Set())
  const [reset, setReset] = useState(false)
  const [pick, setPick] = useState(false)
  const settings = useAdminSettings()
  const save = useSetLevel()
  const p = useMemo(() => previewPlacement(track, rows, level, skip, reset), [track, rows, level, skip, reset])
  const ownAbove = useMemo(() => track.levels.some((l) => l.number >= level && l.tasks.some((t) => { const r = rows.get(t.id); return r && r.source !== 'placement' })), [track, rows, level])
  const nothing = !p.complete.length && !p.takeBack.length && !p.backToReview.length && !p.reset.length
  const first = student.full_name.split(' ')[0]

  const choose = (n: number) => { setLevel(n); setSkip(new Set()); setReset(false) }
  const toggle = (id: string) => setSkip((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const submit = () => save.mutate(
    { studentId: student.id, level, skip: [...skip], reset, catalogHash: settings.data?.catalog_hash },
    { onSuccess: () => { toast.success(`${first} is now on Level ${level}`); onClose() }, onError: (e) => toast.error(errorMessage(e)) },
  )

  return (
    <Modal open={open} onClose={onClose} title="Set current level" wide>
      <p className="mb-3 text-sm text-ink-300">For students who started before the app. Earlier levels are marked complete as a placement (not a review), XP counts, and {first} gets one notification. Reports show it was a placement.</p>
      <label className="label" htmlFor="place-level">Move {first} to</label>
      <select id="place-level" className="input" value={level} onChange={(e) => choose(Number(e.target.value))}>
        {track.levels.map((l) => <option key={l.id} value={l.number}>Level {l.number}: {l.title}{l.number === current ? ' (current)' : ''}</option>)}
      </select>

      <ul className="mt-4 space-y-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-sm" data-testid="placement-preview">
        {p.complete.length > 0 && <li><Check size={14} className={cx(ic, 'text-emerald-300')} /> <b>{p.complete.length}</b> task{p.complete.length === 1 ? '' : 's'} marked complete</li>}
        {p.takeBack.length > 0 && <li><RotateCcw size={14} className={cx(ic, 'text-amber-300')} /> <b>{p.takeBack.length}</b> placement mark{p.takeBack.length === 1 ? '' : 's'} taken back</li>}
        {p.backToReview.length > 0 && <li><ArrowRight size={14} className={cx(ic, 'text-sky-300')} /> <b>{p.backToReview.length}</b> earlier submission{p.backToReview.length === 1 ? '' : 's'} go back to review</li>}
        {p.reset.length > 0 && <li className="text-rose-200"><X size={14} className={ic} /> <b>{p.reset.length}</b> of {first}’s own task{p.reset.length === 1 ? '' : 's'} cleared</li>}
        {nothing && <li className="text-ink-400">Nothing changes at this level.</li>}
        {!nothing && <li className={cx('font-bold', p.xpDelta >= 0 ? 'text-emerald-300' : 'text-rose-300')}>XP {p.xpDelta >= 0 ? '+' : ''}{p.xpDelta} → {state.xp + p.xpDelta} XP</li>}
        {skip.size > 0 && <li className="text-amber-200">! Level {level} stays locked until {skip.size === 1 ? 'the task left open is' : `the ${skip.size} tasks left open are`} done.</li>}
      </ul>

      {ownAbove && (
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={reset} onChange={(e) => setReset(e.target.checked)} />
          <span>Also reset {first}’s own work from Level {level} up <span className="text-ink-400">(otherwise real submissions and ticks are kept)</span></span>
        </label>
      )}

      {level > 1 && (
        <div className="mt-3">
          <button type="button" className="flex items-center gap-1 text-sm font-semibold text-violet-300" onClick={() => setPick((x) => !x)} aria-expanded={pick}>
            <ChevronDown size={15} className={cx('transition', pick && 'rotate-180')} /> Choose tasks in earlier levels
          </button>
          {pick && <div className="mt-2"><PlacementTasks track={track} level={level} rows={rows} skip={skip} toggle={toggle} /></div>}
        </div>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={submit} disabled={save.isPending || nothing}><Busy busy={save.isPending} text="Moving…" icon={<MapPinned size={16} />}>Move to Level {level}</Busy></button>
      </div>
    </Modal>
  )
}
