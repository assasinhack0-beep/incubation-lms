import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import { Minus, Plus, Save, Flame, MessageCircle, Target, Trophy } from 'lucide-react'
import { useOutreach, useSaveOutreach } from '../lib/queries'
import { OUTREACH_CHANNELS, OUTREACH_RESULTS, dayKey, streak, touches } from '../lib/progress'
import type { OutreachLog } from '../lib/types'
import { errorMessage } from '../lib/supabase'
import { PageLoader, ProgressRing, Spinner, StatCard, cx } from './ui'
import { burst } from './celebrate'

type Draft = Omit<OutreachLog, 'student_id'>

const blank = (day: string): Draft => ({
  day, linkedin_requests: 0, linkedin_dms: 0, social_dms: 0, emails: 0, followups: 0, proposals: 0,
  replies: 0, calls: 0, clients: 0, notes: '',
})

function Stepper({ value, onChange, max = 500 }: { value: number; onChange: (n: number) => void; max?: number }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" className="grid h-9 w-9 place-items-center rounded-lg bg-white/5 hover:bg-white/10" onClick={() => onChange(Math.max(0, value - 1))} aria-label="Decrease"><Minus size={14} /></button>
      <input
        className="input h-9 w-16 px-1 text-center font-bold tabular-nums"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(Math.min(max, Math.max(0, parseInt(e.target.value.replace(/\D/g, '') || '0', 10))))}
      />
      <button type="button" className="grid h-9 w-9 place-items-center rounded-lg bg-white/5 hover:bg-white/10" onClick={() => onChange(Math.min(max, value + 1))} aria-label="Increase"><Plus size={14} /></button>
    </div>
  )
}

export function OutreachPanel({ studentId, editable }: { studentId: string; editable: boolean }) {
  const q = useOutreach(studentId)
  const save = useSaveOutreach(studentId)
  const today = dayKey()
  const [day, setDay] = useState(today)
  const logs = useMemo(() => q.data ?? [], [q.data])
  const existing = logs.find((l) => l.day === day)
  const [draft, setDraft] = useState<Draft>(blank(day))

  useEffect(() => {
    setDraft(existing ? { ...existing, notes: existing.notes ?? '' } : blank(day))
  }, [existing, day])

  const stats = useMemo(() => {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 6)
    const last7 = logs.filter((l) => l.day >= dayKey(cutoff))
    const t7 = last7.reduce((a, l) => a + touches(l), 0)
    const all = logs.reduce((a, l) => a + touches(l), 0)
    const rAll = logs.reduce((a, l) => a + l.replies, 0)
    return {
      t7,
      replyRate: all ? (rAll / all) * 100 : 0,
      clients: logs.reduce((a, l) => a + l.clients, 0),
      streak: streak(logs.filter((l) => touches(l) >= 100).map((l) => l.day)),
    }
  }, [logs])

  const chart = useMemo(() => {
    const out: { day: string; log?: OutreachLog }[] = []
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i)
      const k = dayKey(d)
      out.push({ day: k, log: logs.find((l) => l.day === k) })
    }
    return out
  }, [logs])

  if (q.isLoading) return <PageLoader />

  const total = touches(draft)
  const set = (k: keyof Draft, v: number | string) => setDraft((d) => ({ ...d, [k]: v }))
  const minDay = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return dayKey(d) })()

  const onSave = () => {
    const wasUnder = (existing ? touches(existing) : 0) < 100
    save.mutate(
      { ...draft, notes: draft.notes?.trim() || null },
      {
        onSuccess: () => {
          toast.success('Outreach saved')
          if (wasUnder && total >= 100) {
            burst(['#f472b6', '#22d3ee', '#fbbf24'])
            toast.success('🔥 100 touches done today!')
          }
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Touches (7 days)" value={stats.t7} icon={<Target size={14} />} accent="#3b82f6" />
        <StatCard label="Reply rate" value={Math.round(stats.replyRate * 10) / 10} suffix="%" icon={<MessageCircle size={14} />} accent="#ec4899" delay={0.05} />
        <StatCard label="100-touch streak" value={stats.streak} icon={<Flame size={14} />} accent="#f97316" delay={0.1} />
        <StatCard label="Clients won" value={stats.clients} icon={<Trophy size={14} />} accent="#fbbf24" delay={0.15} />
      </div>

      {editable && (
        <div className="card p-5 sm:p-6">
          <div className="flex flex-col gap-6 md:flex-row">
            <div className="flex flex-col items-center gap-3 md:w-56">
              <ProgressRing pct={total / 100} size={170} stroke={14} from="#ec4899" to="#22d3ee">
                <div>
                  <div className="text-4xl font-extrabold tabular-nums">{total}</div>
                  <div className="text-xs font-semibold text-ink-300">of 100 touches</div>
                </div>
              </ProgressRing>
              <input type="date" className="input text-center" value={day} min={minDay} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" />
              <p className="text-center text-xs text-ink-400">You can fill in the last 7 days.</p>
            </div>
            <div className="flex-1">
              <div className="grid gap-2.5">
                {OUTREACH_CHANNELS.map((c) => {
                  const v = draft[c.key]
                  return (
                    <div key={c.key} className="flex items-center gap-3 rounded-xl bg-white/[0.03] p-2.5 pl-3">
                      <span className="h-8 w-1.5 rounded-full" style={{ background: c.color }} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{c.label}</div>
                        <div className="mt-1 h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-white/5">
                          <motion.div className="h-full rounded-full" style={{ background: c.color }} animate={{ width: `${Math.min(100, (v / c.target) * 100)}%` }} />
                        </div>
                      </div>
                      <span className="hidden text-xs text-ink-400 sm:block">target {c.target}</span>
                      <Stepper value={v} onChange={(n) => set(c.key, n)} />
                    </div>
                  )
                })}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2.5">
                {OUTREACH_RESULTS.map((r) => (
                  <div key={r.key} className="rounded-xl bg-white/[0.03] p-3">
                    <div className="mb-2 text-xs font-semibold text-ink-300">{r.label}</div>
                    <Stepper value={draft[r.key]} onChange={(n) => set(r.key, n)} max={r.key === 'clients' ? 50 : 500} />
                  </div>
                ))}
              </div>
              <textarea className="input mt-4 min-h-20" placeholder="Notes: which message worked, who replied, what to try tomorrow…" value={draft.notes ?? ''} onChange={(e) => set('notes', e.target.value)} maxLength={1000} />
              <button className="btn-primary mt-3 w-full sm:w-auto" onClick={onSave} disabled={save.isPending}>
                {save.isPending ? <Spinner /> : <Save size={16} />} Save {day === today ? "today's" : day} log
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 14-day chart */}
      <div className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-bold">Last 14 days</h3>
          <div className="text-xs text-ink-400">Dashed line = 100 touches</div>
        </div>
        <div className="relative flex h-44 items-end gap-1.5 sm:gap-2">
          <div className="absolute inset-x-0 border-t border-dashed border-white/20" style={{ bottom: `${(100 / 140) * 100}%` }} />
          {chart.map(({ day: d, log }, i) => {
            const t = log ? touches(log) : 0
            return (
              <div key={d} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d}: ${t} touches, ${log?.replies ?? 0} replies`}>
                <motion.div
                  className="flex w-full flex-col-reverse overflow-hidden rounded-md"
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.min(100, (t / 140) * 100)}%` }}
                  transition={{ delay: i * 0.03, type: 'spring', damping: 20 }}
                >
                  {OUTREACH_CHANNELS.map((c) => (
                    <div key={c.key} style={{ background: c.color, flexGrow: log?.[c.key] ?? 0 }} />
                  ))}
                </motion.div>
                <div className={cx('mt-1.5 text-center text-[10px] tabular-nums', d === today ? 'font-bold text-white' : 'text-ink-500')}>{d.slice(8)}</div>
              </div>
            )
          })}
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {OUTREACH_CHANNELS.map((c) => (
            <span key={c.key} className="flex items-center gap-1.5 text-xs text-ink-300"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c.color }} />{c.short}</span>
          ))}
        </div>
      </div>

      {/* History */}
      {logs.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-400 uppercase">
              <tr className="border-b border-white/[0.06]">
                <th className="p-3">Day</th><th className="p-3">Touches</th><th className="p-3">Replies</th><th className="p-3">Calls</th><th className="p-3">Clients</th><th className="p-3">Notes</th>
              </tr>
            </thead>
            <tbody>
              {logs.slice(0, 30).map((l) => (
                <tr key={l.day} className="border-b border-white/[0.04] last:border-0">
                  <td className="p-3 font-semibold whitespace-nowrap">{l.day}</td>
                  <td className="p-3 tabular-nums"><span className={touches(l) >= 100 ? 'font-bold text-emerald-300' : ''}>{touches(l)}</span></td>
                  <td className="p-3 tabular-nums">{l.replies}</td>
                  <td className="p-3 tabular-nums">{l.calls}</td>
                  <td className="p-3 tabular-nums">{l.clients}</td>
                  <td className="max-w-xs truncate p-3 text-ink-300">{l.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!editable && logs.length === 0 && <p className="text-sm text-ink-400">No outreach logged yet.</p>}
    </div>
  )
}
