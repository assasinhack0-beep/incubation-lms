import { Sparkles, Hammer, Briefcase, Megaphone, BookOpen, Gift } from 'lucide-react'
import type { LevelKind } from '../../content'

export const KIND: Record<LevelKind, { label: string; icon: typeof BookOpen; color: string }> = {
  foundation: { label: 'Learn', icon: BookOpen, color: 'var(--color-sky-300)' },
  build: { label: 'Build', icon: Hammer, color: 'var(--color-amber-300)' },
  ai: { label: 'AI skills', icon: Sparkles, color: 'var(--color-violet-300)' },
  career: { label: 'Career', icon: Briefcase, color: 'var(--color-emerald-300)' },
  outreach: { label: 'Outreach', icon: Megaphone, color: 'var(--color-rose-300)' },
  bonus: { label: 'Bonus', icon: Gift, color: 'var(--color-amber-300)' },
}

export function KindChip({ kind }: { kind: LevelKind }) {
  const k = KIND[kind]
  return (
    <span className="chip" style={{ background: `color-mix(in srgb, ${k.color} 12%, transparent)`, color: k.color }}>
      <k.icon size={11} /> {k.label}
    </span>
  )
}
