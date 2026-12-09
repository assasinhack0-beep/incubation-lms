import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { useAppConfig } from '../../lib/queries'
import { pushState, syncPush, type PushState } from '../../lib/pwa'

/** Keeps this device's push subscription saved for the signed-in person. */
export function usePushSync() {
  const { profile } = useAuth()
  const cfg = useAppConfig()
  const key = cfg.data?.vapid_public_key ?? null
  useEffect(() => {
    if (profile?.id && key) syncPush(profile.id, key).catch(() => {})
  }, [profile?.id, key])
}

/** This device's push state, with a function to re-check it. */
export function usePushState() {
  const [state, setState] = useState<PushState | null>(null)
  const refresh = () => pushState().then(setState).catch(() => setState('unsupported'))
  useEffect(() => { refresh() }, [])
  return [state, refresh] as const
}
