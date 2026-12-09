import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { loadAvatar, removeAvatar, uploadAvatar } from '../avatar'
import type { OverviewRow, Profile } from '../types'
import { qk } from './keys'

/** Photo for (user, version). Never refetches: a new version is a new query key. */
export function useAvatarUrl(id: string | undefined, v: number | null | undefined) {
  return useQuery({
    queryKey: ['avatar', id, v],
    enabled: !!id && !!v,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: () => loadAvatar(id!, v!),
  })
}

/** Upload a processed photo (blob) or remove it (null); patches profile + overview caches in place. */
export function useSetAvatar(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (blob: Blob | null) => (blob ? uploadAvatar(userId, blob) : (await removeAvatar(userId), null)),
    onSuccess: (v) => {
      qc.setQueryData<Profile>(qk.profile(userId), (p) => (p ? { ...p, avatar_version: v } : p))
      qc.setQueryData<OverviewRow[]>(qk.overview, (rows) => rows?.map((r) => (r.id === userId ? { ...r, avatar_version: v } : r)))
    },
  })
}
