import { motion } from 'motion/react'
import { cx } from './ui'

/** Small animated tab switcher (Day / Month, All / Boys / Girls, ...). */
export function Segment<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex rounded-xl border border-white/10 bg-ink-900/80 p-1">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={cx('relative rounded-lg px-3 py-1.5 text-sm font-semibold', value === v ? 'text-white' : 'text-ink-400')}>
          {value === v && <motion.span layoutId={`seg-${options.map((o) => o[0]).join()}`} className="absolute inset-0 rounded-lg bg-white/10" />}
          <span className="relative">{l}</span>
        </button>
      ))}
    </div>
  )
}
