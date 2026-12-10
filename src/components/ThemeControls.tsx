import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemePref } from '../lib/theme'
import { cx } from './ui'

/** Quick light/dark switch for the sidebar and the phone header. */
export function ThemeToggle({ className }: { className?: string }) {
  const { mode, toggle } = useTheme()
  const label = mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button onClick={toggle} className={cx('rounded-lg p-2 text-ink-300 hover:bg-white/[0.08] hover:text-ink-100', className)} title={label} aria-label={label} data-testid="theme-toggle">
      {mode === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  )
}

const OPTIONS: [ThemePref, string, typeof Sun][] = [['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'System', Monitor]]

/** Settings → Appearance. Saved on this device only. */
export function AppearanceCard() {
  const { pref, setPref } = useTheme()
  return (
    <div className="card mt-5 p-5" data-testid="appearance">
      <div className="mb-1 font-bold">Appearance</div>
      <p className="mb-3 text-sm text-ink-300">Saved on this device. “System” follows your phone or computer.</p>
      <div role="radiogroup" aria-label="Appearance" className="inline-flex rounded-xl border border-white/15 p-1">
        {OPTIONS.map(([v, label, Icon]) => (
          <button
            key={v}
            role="radio"
            aria-checked={pref === v}
            onClick={() => setPref(v)}
            className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors', pref === v ? 'bg-primary text-on-primary' : 'text-ink-300 hover:text-ink-100')}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>
    </div>
  )
}
