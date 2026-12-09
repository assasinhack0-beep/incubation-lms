import { PERMISSIONS, type Perm } from '../../../lib/perms'
import { Switch } from '../../../components/ui'

/** Super admin chooses what a trainer can do. */
export function PermissionPicker({ value, onChange }: { value: Perm[]; onChange: (v: Perm[]) => void }) {
  const toggle = (p: Perm) => onChange(value.includes(p) ? value.filter((x) => x !== p) : [...value, p])
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="label mb-0">Trainer access</span>
        <span className="flex gap-3 text-xs font-semibold">
          <button type="button" className="text-violet-300 hover:text-white" onClick={() => onChange(PERMISSIONS.map(([p]) => p))}>All</button>
          <button type="button" className="text-ink-400 hover:text-white" onClick={() => onChange([])}>None</button>
        </span>
      </div>
      <div className="flex flex-col divide-y divide-white/[0.05] rounded-xl border border-white/10 px-3">
        {PERMISSIONS.map(([p, label]) => (
          <label key={p} className="flex cursor-pointer items-center gap-3 py-2 text-sm">
            <span className="flex-1">{label}</span>
            <Switch on={value.includes(p)} onChange={() => toggle(p)} label={label} />
          </label>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-ink-400">Every trainer can view the dashboard and students. Only you can manage trainers and roles.</p>
    </div>
  )
}
