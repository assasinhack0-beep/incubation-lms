import { useQueries } from '@tanstack/react-query'
import { loadTrack, type Track, type TrackId } from '../content'
import { qk } from './queries'

/** Load several tracks (code-split chunks, cached forever). */
export function useTracks(ids: (TrackId | null | undefined)[]) {
  const unique = [...new Set(ids.filter(Boolean) as TrackId[])].sort()
  const results = useQueries({
    queries: unique.map((id) => ({ queryKey: qk.track(id), queryFn: () => loadTrack(id), staleTime: Infinity, gcTime: Infinity })),
  })
  const map = new Map<TrackId, Track>()
  results.forEach((r, i) => r.data && map.set(unique[i], r.data))
  return { tracks: map, loading: results.some((r) => r.isLoading) }
}
