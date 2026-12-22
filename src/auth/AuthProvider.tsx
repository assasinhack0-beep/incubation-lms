import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/auth-js'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/queries'
import { forgetDevice } from '../lib/pwa'
import { clearProfile, saveProfile, sessionUserId } from '../lib/bootCache'
import { resetBoot, startBoot } from '../lib/queries/boot'
import { clearSnapshots } from '../lib/snapshot'
import type { Profile } from '../lib/types'
import { BrandLoader } from '../components/BrandLoader'

interface AuthCtx {
  session: Session | null
  profile: Profile | undefined
  loading: boolean
  profileError: unknown
  /** Two-step login turned on but this session has not entered the code yet. */
  mfaNeeded: boolean
  refreshMfa: () => Promise<void>
  signOut: () => Promise<void>
}

/** sessionStorage flag: the last session ended by itself (shown on the sign-in page). */
export const SESSION_ENDED = 'session-ended'

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  // No stored session on this device: show the sign-in page on the first render (it is also
  // prerendered into index.html, so nothing flickers while the app loads).
  const [ready, setReady] = useState(() => sessionUserId() === null)
  const [mfa, setMfa] = useState<'unknown' | 'ok' | 'needed'>('unknown')
  const qc = useQueryClient()
  const navigate = useNavigate()
  const manual = useRef(false)
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      // Token refreshes fire often; only react to identity changes.
      if (event === 'TOKEN_REFRESHED') return
      setSession(s)
      if (event === 'SIGNED_OUT') {
        // Not signed out by the person (token expired or revoked): the sign-in page says so, and stays
        // on this address so they come back to the same page after signing in.
        if (!manual.current) sessionStorage.setItem(SESSION_ENDED, '1')
        manual.current = false
        qc.clear(); clearProfile(); clearSnapshots(); resetBoot()
      }
      if (event === 'SIGNED_IN') {
        sessionStorage.removeItem(SESSION_ENDED)
        // Just signed in: fetch the first screen in one request. Outside this callback (it holds the auth lock).
        if (s) setTimeout(() => startBoot(s.user.id))
      }
    })
    return () => data.subscription.unsubscribe()
  }, [qc])

  // Reads the session's token and factor list locally (no request).
  const refreshMfa = async () => {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    setMfa(data && data.currentLevel === 'aal1' && data.nextLevel === 'aal2' ? 'needed' : 'ok')
  }
  useEffect(() => { if (session) refreshMfa(); else setMfa('unknown') }, [session])

  const uid = session?.user.id
  const profile = useProfile(uid)
  useEffect(() => { if (profile.data && profile.isFetchedAfterMount) saveProfile(profile.data) }, [profile.data, profile.isFetchedAfterMount])

  // Throttled server-side ping so admins can see who is active.
  useEffect(() => {
    if (!uid) return
    const key = `seen:${uid}`
    const last = Number(localStorage.getItem(key) ?? 0)
    if (Date.now() - last < 10 * 60_000) return
    localStorage.setItem(key, String(Date.now()))
    supabase.rpc('touch_last_seen').then(() => {})
  }, [uid])

  const value: AuthCtx = {
    session,
    profile: profile.data,
    loading: !ready || (!!uid && (profile.isLoading || mfa === 'unknown')),
    profileError: profile.error,
    mfaNeeded: mfa === 'needed',
    refreshMfa,
    signOut: async () => {
      if (signingOut) return
      // Item 21: the screen says "Signing out…" and blocks taps until it is done.
      setSigningOut(true)
      toast.dismiss()
      try {
        await forgetDevice(uid).catch(() => {})
        manual.current = true
        await supabase.auth.signOut()
      } finally {
        navigate('/', { replace: true })
        setSigningOut(false)
        toast.success('Signed out')
      }
    },
  }
  return (
    <Ctx.Provider value={value}>
      {children}
      {signingOut && <BrandLoader label="Signing out…" />}
    </Ctx.Provider>
  )
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}

/** For pages that render only once the profile is loaded. */
export function useMe(): Profile {
  const { profile } = useAuth()
  if (!profile) throw new Error('Profile not loaded')
  return profile
}
