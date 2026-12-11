import { useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import type { OverviewRow } from '../../../lib/types'
import { Avatar, cx } from '../../../components/ui'
import { roleLabel } from '../../../lib/perms'

/** Searchable picker over the people this sender may reach (students in scope, trainers for the super admin). */
export function PersonPicker({ people, value, onChange }: { people: OverviewRow[]; value: string | null; onChange: (id: string | null) => void }) {
  const [term, setTerm] = useState('')
  const picked = people.find((p) => p.id === value)
  const matches = useMemo(() => {
    const t = term.trim().toLowerCase()
    return (t ? people.filter((p) => p.full_name.toLowerCase().includes(t) || (p.email ?? '').toLowerCase().includes(t) || (p.username ?? '').includes(t)) : people).slice(0, 8)
  }, [people, term])

  if (picked) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-2.5" data-testid="person-picked">
        <Avatar name={picked.full_name} size={32} id={picked.id} v={picked.avatar_version} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{picked.full_name}</div>
          <div className="text-xs text-ink-400">{who(picked)}</div>
        </div>
        <button type="button" className="rounded-lg p-2 text-ink-300 hover:bg-white/10" onClick={() => onChange(null)} aria-label="Choose someone else"><X size={16} /></button>
      </div>
    )
  }
  return (
    <div>
      <div className="relative">
        <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
        <input id="ann-person" className="input pl-9" placeholder="Search by name or email" value={term} onChange={(e) => setTerm(e.target.value)} autoComplete="off" />
      </div>
      <ul role="listbox" aria-label="People" className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-white/[0.06]">
        {matches.length === 0 && <li className="p-3 text-sm text-ink-400">Nobody matches “{term}”.</li>}
        {matches.map((p) => (
          <li key={p.id}>
            <button type="button" role="option" aria-selected={false} onClick={() => { onChange(p.id); setTerm('') }}
              className={cx('flex w-full items-center gap-3 border-t border-white/[0.04] p-2.5 text-left first:border-t-0 hover:bg-white/[0.05]')}>
              <Avatar name={p.full_name} size={28} />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p.full_name}</span>
              <span className="shrink-0 text-xs text-ink-400">{who(p)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function who(p: OverviewRow) {
  if (p.role === 'student') return `Student${p.batch ? ` · ${p.batch === 'boys' ? 'Boys' : 'Girls'}` : ''}`
  return roleLabel(p.role)
}
