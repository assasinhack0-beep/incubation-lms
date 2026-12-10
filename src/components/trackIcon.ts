import { BrainCircuit, Clapperboard, Code2, Megaphone, Palette, Smartphone, TrendingUp, Workflow, type LucideIcon } from 'lucide-react'
import type { TrackId } from '../content'

/** Line icons for the fields (instead of emoji). */
export const TRACK_ICON: Record<TrackId, LucideIcon> = {
  web: Code2,
  marketing: TrendingUp,
  design: Palette,
  'ai-engineer': BrainCircuit,
  automation: Workflow,
  app: Smartphone,
  branding: Megaphone,
  content: Clapperboard,
}
