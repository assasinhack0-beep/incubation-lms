import { Sparkles, Hammer, Briefcase, Megaphone, BookOpen, Gift } from 'lucide-react'
import type { LevelKind } from '../../content'

export const KIND: Record<LevelKind, { label: string; icon: typeof BookOpen; color: string }> = {
  foundation: { label: 'Learn', icon: BookOpen, color: '#60a5fa' },
  build: { label: 'Build', icon: Hammer, color: '#f59e0b' },
  ai: { label: 'AI skills', icon: Sparkles, color: '#a78bfa' },
  career: { label: 'Career', icon: Briefcase, color: '#34d399' },
  outreach: { label: 'Outreach', icon: Megaphone, color: '#f472b6' },
  bonus: { label: 'Bonus', icon: Gift, color: '#fb923c' },
}

export function KindChip({ kind }: { kind: LevelKind }) {
  const k = KIND[kind]
  return (
    <span className="chip" style={{ background: `${k.color}1f`, color: k.color }}>
      <k.icon size={11} /> {k.label}
    </span>
  )
}
