import { Link } from 'react-router-dom'
import { Lock } from 'lucide-react'
import type { TrackState } from '../../lib/progress'
import { ProgressBar } from '../ui'

/** Before the roadmap is finished: a blurred stand-in for the certificate, with progress. */
export function LockedCertificate({ state, trackTitle, name, from, to }: { state: TrackState; trackTitle: string; name: string; from: string; to: string }) {
  const lv = state.levels
  const done = lv.filter((l) => l.complete).length
  const cur = lv[state.currentIndex]
  return (
    <div data-testid="cert-locked">
      <div className="relative mx-auto max-w-3xl overflow-hidden rounded-xl ring-1 ring-black/10" style={{ aspectRatio: '297 / 210' }}>
        <div aria-hidden className="absolute inset-0 border-[14px] border-[#1E3A8A] bg-[#F7F3EC] blur-[2px] grayscale-[35%]"
          style={{ borderImage: 'repeating-linear-gradient(90deg,#1E3A8A 0 22px,#B23A2E 22px 26px) 14' }}>
          <div className="flex h-full flex-col items-center justify-center gap-[3%] px-[10%] text-center text-[#1C1A17]">
            <div className="h-[9%] w-[7%] rounded-lg bg-[#1E3A8A]" />
            <div className="font-display text-[clamp(14px,4vw,34px)] font-semibold text-[#1E3A8A]">Certificate of Completion</div>
            <div className="font-display text-[clamp(16px,5vw,42px)] font-semibold">{name}</div>
            <div className="text-[clamp(9px,1.6vw,14px)]">has successfully completed the {trackTitle} programme</div>
            <div className="mt-[4%] flex w-full justify-between"><span className="h-px w-1/4 bg-black/40" /><span className="h-10 w-10 bg-black/10" /><span className="h-px w-1/4 bg-black/40" /></div>
          </div>
        </div>
        <div className="absolute inset-0 grid place-items-center bg-[#14120F]/45">
          <div className="rounded-2xl bg-ink-900/90 px-6 py-5 text-center shadow-xl ring-1 ring-white/10 backdrop-blur">
            <Lock size={28} className="mx-auto text-ink-200" />
            <p className="mt-2 font-semibold text-white">Unlocks when you finish every level</p>
          </div>
        </div>
      </div>
      <div className="card mx-auto mt-5 max-w-3xl p-5">
        <div className="mb-1.5 flex justify-between text-sm text-ink-300">
          <span>Levels complete</span><span className="tabular-nums" data-testid="cert-progress">{done} of {lv.length}</span>
        </div>
        <ProgressBar pct={lv.length ? done / lv.length : 0} from={from} to={to} />
        <p className="mt-3 text-sm text-ink-300">
          {state.done} of {state.total} tasks done. Every task must be done or approved by your trainer.
          {state.pending > 0 && ` ${state.pending} waiting for review.`}
        </p>
        {cur && !cur.complete && <Link to={`/app/level/${cur.level.slug}`} className="btn-primary mt-4">Continue Level {cur.level.number}: {cur.level.title}</Link>}
      </div>
    </div>
  )
}
