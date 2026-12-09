import { useState } from 'react'
import type { Batch } from '../lib/types'
import { batchLabel, useCan } from '../lib/perms'
import { Segment } from './Segment'

export type BatchChoice = 'all' | Batch

/**
 * Batch filter for admin lists. Trainers who look after one batch only get a fixed label:
 * the database already returns just their students.
 */
export function useBatchFilter() {
  const { batches } = useCan()
  const [batch, setBatch] = useState<BatchChoice>('all')
  const node = batches.length > 1
    ? <Segment value={batch} onChange={setBatch} options={[['all', 'All'], ...batches.map((b) => [b, batchLabel(b)] as [Batch, string])]} />
    : <span className="chip bg-white/5 text-ink-300">{batchLabel(batches[0])} batch</span>
  return { batch, node }
}
