import { toast } from 'sonner'
import { Bot } from 'lucide-react'
import { defaultAiMode, useAiModes, useSetAiMode } from '../../lib/queries'
import { useCan } from '../../lib/perms'
import { errorMessage } from '../../lib/supabase'
import type { AiMode } from '../../lib/types'

const LABEL: Record<AiMode, string> = { auto: 'AI decides', assist: 'AI suggests', manual: 'No AI' }

/** Per-task AI mode for link / written tasks. Editable with the "App settings" permission. */
export function AiModePicker({ taskId, proof }: { taskId: string; proof: string }) {
  const { can } = useCan()
  const modes = useAiModes()
  const set = useSetAiMode()
  if (proof === 'check' || !modes.data) return null
  const def = defaultAiMode(proof)
  const cur = modes.data.get(taskId) ?? def
  if (!can('settings')) return <span className="chip bg-violet-500/10 text-violet-200"><Bot size={11} /> {LABEL[cur]}</span>
  return (
    <label className="chip cursor-pointer bg-violet-500/10 text-violet-200">
      <Bot size={11} />
      <select aria-label="AI review mode" className="cursor-pointer bg-transparent text-xs outline-none" value={cur} disabled={set.isPending}
        onChange={(e) => {
          const v = e.target.value as AiMode
          set.mutate({ taskId, mode: v === def ? null : v }, { onSuccess: () => toast.success(`${LABEL[v]} for this task`), onError: (err) => toast.error(errorMessage(err)) })
        }}>
        {(['auto', 'assist', 'manual'] as AiMode[]).map((m) => <option key={m} value={m} className="bg-ink-900">{LABEL[m]}{m === def ? ' (default)' : ''}</option>)}
      </select>
    </label>
  )
}
