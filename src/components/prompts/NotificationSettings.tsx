import { useState } from 'react'
import { toast } from 'sonner'
import { Bell, BellOff, BellRing, SquarePlus } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useMe } from '../../auth/AuthProvider'
import { qk, useAppConfig } from '../../lib/queries'
import { supabase, errorMessage } from '../../lib/supabase'
import { disablePush, enablePush, type PushState } from '../../lib/pwa'
import { isStaff } from '../../lib/perms'
import { Switch, cx } from '../ui'
import { usePushState } from './usePush'
import { IOSInstallModal } from './IOSInstallModal'
import { Busy } from '../Busy'

const TYPES: Record<'student' | 'admin', [string, string, string][]> = {
  student: [
    ['review', 'Reviews', 'Task approved, changes requested, trainer feedback'],
    ['level', 'Level unlocked', 'When a trainer approval opens your next level'],
    ['attendance', 'Attendance reminders', 'When attendance opens, and 10 minutes later if you have not marked'],
    ['streak', 'Streak warning', 'At 8 PM if you have not worked today'],
    ['leave', 'Leave decisions', 'When your leave request is approved or not'],
    ['announcement', 'Announcements', 'Messages from your trainers'],
  ],
  admin: [
    ['submissions', 'New submissions', 'At most once an hour, 8 AM – 10 PM'],
    ['leave', 'Leave requests', 'When a student asks for leave'],
    ['signup', 'New sign-ups', 'When a student creates their own account in your batch'],
    ['summary', 'Daily summary', 'Who is absent and who is stuck (no activity for 3 days)'],
    ['watch', 'Student watch', 'Evening report of slipping students, and an alert when someone is absent for days in a row'],
    ['announcement', 'Announcements', 'Messages for trainers from the super admin, and from trainers to the super admin'],
  ],
}

export function NotificationSettings() {
  const me = useMe()
  const qc = useQueryClient()
  const cfg = useAppConfig()
  const [state, refresh] = usePushState()
  const [busy, setBusy] = useState(false)
  const [iosHelp, setIosHelp] = useState(false)
  const off = new Set(me.notify_off ?? [])
  const vapid = cfg.data?.vapid_public_key

  const toggleType = async (t: string) => {
    const next = off.has(t) ? [...off].filter((x) => x !== t) : [...off, t]
    const prev = me
    qc.setQueryData(qk.profile(me.id), { ...me, notify_off: next })
    const { error } = await supabase.from('profiles').update({ notify_off: next }).eq('id', me.id)
    if (error) {
      qc.setQueryData(qk.profile(me.id), prev)
      toast.error(errorMessage(error))
    }
  }

  const device = async (on: boolean) => {
    setBusy(true)
    try {
      if (on) await enablePush(vapid!)
      else await disablePush()
      toast.success(on ? 'Notifications are on for this device' : 'Notifications are off for this device')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
      refresh()
    }
  }

  const test = async () => {
    const { error } = await supabase.rpc('send_test_push')
    if (error) toast.error(errorMessage(error))
    else toast.success('Test sent. It should arrive in a few seconds.')
  }

  const statusText: Record<PushState, string> = {
    on: 'On for this device',
    off: 'Off for this device',
    blocked: 'Blocked in this browser’s settings. Allow notifications for this site, then come back.',
    unsupported: 'This browser cannot show notifications.',
    'needs-install': 'On iPhone, install the app to your Home Screen first, then turn notifications on from inside the app.',
  }

  return (
    <div className="card mt-5 p-5">
      <div className="mb-1 flex items-center gap-2 font-bold"><Bell size={18} /> Notifications</div>
      {!vapid ? (
        <p className="text-sm text-ink-400">Notifications are not set up yet{isStaff(me) ? ' (see “Push notifications setup” below).' : '. Your trainer will switch them on.'}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className={cx('flex-1 text-sm', state === 'on' ? 'text-emerald-300' : 'text-ink-300')}>{state ? statusText[state] : '…'}</span>
            {state === 'on' && <button className="btn-ghost py-2" onClick={test}><BellRing size={15} /> Send test</button>}
            {state === 'on' && <button className="btn-ghost py-2" onClick={() => device(false)} disabled={busy}><BellOff size={15} /> Turn off</button>}
            {state === 'off' && <button className="btn-primary py-2" onClick={() => device(true)} disabled={busy}><Busy busy={busy} text="Turning on…" icon={<Bell size={15} />}>Turn on</Busy></button>}
            {state === 'needs-install' && <button className="btn-primary py-2" onClick={() => setIosHelp(true)}><SquarePlus size={15} /> How to install</button>}
          </div>
          <div className="mt-4 flex flex-col divide-y divide-white/[0.05]">
            {TYPES[isStaff(me) ? 'admin' : 'student'].map(([t, label, hint]) => (
              <label key={t} className="flex cursor-pointer items-center gap-3 py-2.5">
                <span className="flex-1">
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="text-xs text-ink-400">{hint}</span>
                </span>
                <Switch on={!off.has(t)} onChange={() => toggleType(t)} label={label} />
              </label>
            ))}
          </div>
        </>
      )}
      <IOSInstallModal open={iosHelp} onClose={() => setIosHelp(false)} />
    </div>
  )
}
