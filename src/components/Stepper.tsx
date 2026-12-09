import { Minus, Plus } from 'lucide-react'

/** Number input with big - / + buttons for phones. */
export function Stepper({ value, onChange, max = 500 }: { value: number; onChange: (n: number) => void; max?: number }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" className="grid h-9 w-9 place-items-center rounded-lg bg-white/5 hover:bg-white/10" onClick={() => onChange(Math.max(0, value - 1))} aria-label="Decrease"><Minus size={14} /></button>
      <input
        className="input h-9 w-16 px-1 text-center font-bold tabular-nums"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(Math.min(max, Math.max(0, parseInt(e.target.value.replace(/\D/g, '') || '0', 10))))}
      />
      <button type="button" className="grid h-9 w-9 place-items-center rounded-lg bg-white/5 hover:bg-white/10" onClick={() => onChange(Math.min(max, value + 1))} aria-label="Increase"><Plus size={14} /></button>
    </div>
  )
}
