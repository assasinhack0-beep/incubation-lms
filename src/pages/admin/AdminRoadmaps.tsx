import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, ExternalLink, Link2, PenLine, Sparkles } from 'lucide-react'
import { TRACKS, type TrackId } from '../../content'
import { useTrack } from '../../lib/queries'
import { PageHeader } from '../../components/Layout'
import { KindChip } from '../../components/RoadmapPath'
import { PageLoader, cx } from '../../components/ui'
import { AiModePicker } from '../../components/review/AiModePicker'

export default function AdminRoadmaps() {
  const [id, setId] = useState<TrackId>('web')
  const t = useTrack(id)
  const meta = TRACKS.find((x) => x.id === id)!
  const [open, setOpen] = useState<string | null>(null)

  return (
    <div>
      <PageHeader title="Roadmaps" subtitle="Browse every field's roadmap exactly as students see it." />
      <div className="flex gap-2 overflow-x-auto pb-2">
        {TRACKS.map((x) => (
          <button
            key={x.id}
            onClick={() => { setId(x.id); setOpen(null) }}
            className={cx('flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition', id === x.id ? 'border-transparent text-white' : 'border-white/10 text-ink-300 hover:bg-white/5')}
            style={id === x.id ? { background: `linear-gradient(135deg, ${x.from}88, ${x.to}66)` } : undefined}
          >
            {x.emoji} {x.short}
          </button>
        ))}
      </div>

      {!t.data ? <PageLoader /> : (
        <motion.div key={id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-4">
          <div className="card p-5">
            <h2 className="text-xl font-extrabold">{meta.emoji} {t.data.title}</h2>
            <p className="mt-1 text-sm text-ink-300">
              {t.data.levels.length} levels · {t.data.levels.reduce((a, l) => a + l.tasks.length, 0)} tasks · {t.data.levels.reduce((a, l) => a + l.tasks.reduce((b, x) => b + x.xp, 0), 0)} XP
            </p>
            <div className="mt-4 flex gap-3 rounded-xl border border-violet-400/20 bg-violet-500/[0.08] p-4">
              <Sparkles size={18} className="mt-0.5 shrink-0 text-violet-300" />
              <ul className="flex flex-col gap-1.5 text-sm text-ink-200">
                {t.data.aiShift.map((s, i) => <li key={i}>• {s}</li>)}
              </ul>
            </div>
            <p className="mt-3 text-sm text-ink-300"><b className="text-ink-100">Job titles:</b> {t.data.roles.join(' · ')}</p>
          </div>

          <div className="mt-4 flex flex-col gap-2">
            {t.data.levels.map((l) => {
              const isOpen = open === l.id
              return (
                <div key={l.id} className="card overflow-hidden">
                  <button className="flex w-full items-center gap-3 p-4 text-left" onClick={() => setOpen(isOpen ? null : l.id)} aria-expanded={isOpen}>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-extrabold text-white" style={{ background: `linear-gradient(135deg, ${meta.from}, ${meta.to})` }}>{l.number}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2"><span className="font-bold">{l.title}</span><KindChip kind={l.kind} /></span>
                      <span className="block truncate text-xs text-ink-400">{l.duration} · {l.tasks.length} tasks · {l.goal}</span>
                    </span>
                    <motion.span animate={{ rotate: isOpen ? 180 : 0 }}><ChevronDown size={18} /></motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
                        <div className="border-t border-white/[0.05] px-4 pt-3 pb-4">
                          <p className="text-sm text-violet-200"><Sparkles size={13} className="mr-1 inline" />{l.aiAngle}</p>
                          <ol className="mt-3 flex flex-col gap-3">
                            {l.tasks.map((task, i) => (
                              <li key={task.id} className="rounded-xl bg-white/[0.03] p-3">
                                <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
                                  <span className="text-ink-500">{i + 1}.</span> {task.title}
                                  <span className="chip bg-amber-400/10 text-amber-300">+{task.xp} XP</span>
                                  {task.proof === 'link' && <span className="chip bg-white/5 text-ink-300"><Link2 size={11} /> Link</span>}
                                  {task.proof === 'text' && <span className="chip bg-white/5 text-ink-300"><PenLine size={11} /> Written</span>}
                                  <AiModePicker taskId={task.id} proof={task.proof} />
                                </div>
                                <p className="mt-1 text-sm text-ink-300">{task.description}</p>
                                {task.resources.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    {task.resources.map((r) => (
                                      <a key={r.url} href={r.url} target="_blank" rel="noopener noreferrer" className="chip bg-white/5 text-ink-200 hover:bg-white/10"><ExternalLink size={10} /> {r.label}</a>
                                    ))}
                                  </div>
                                )}
                              </li>
                            ))}
                          </ol>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
          </div>
        </motion.div>
      )}
    </div>
  )
}
