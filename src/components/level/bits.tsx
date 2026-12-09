import { Check, Clock, Link2, MessageSquareWarning, ShieldCheck } from 'lucide-react'
import type { ProgressRow } from '../../lib/types'
import { cx } from '../ui'
import { isUrl } from './types'

export function StatusChip({ row }: { row?: ProgressRow }) {
  if (!row) return null
  const m = {
    done: { c: 'bg-emerald-400/15 text-emerald-300', t: 'Done', i: Check },
    approved: { c: 'bg-emerald-400/15 text-emerald-300', t: 'Approved', i: ShieldCheck },
    submitted: { c: 'bg-amber-400/15 text-amber-300', t: 'In review', i: Clock },
    changes_requested: { c: 'bg-rose-500/15 text-rose-300', t: 'Needs changes', i: MessageSquareWarning },
  }[row.status]
  return <span className={cx('chip', m.c)}><m.i size={11} /> {m.t}</span>
}

export function Proof({ text }: { text: string }) {
  return isUrl(text) ? (
    <a href={text.trim()} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 truncate text-sm font-semibold text-cyan-300 hover:underline">
      <Link2 size={14} className="shrink-0" /> <span className="truncate">{text.trim()}</span>
    </a>
  ) : (
    <p className="text-sm whitespace-pre-wrap text-ink-200">{text}</p>
  )
}
