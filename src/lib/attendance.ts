import { HumanError } from './errors'
import type { AppConfig, AttendanceRow, AttendanceStatus, Batch } from './types'

/** Attendance days follow Pakistan time, like the server. */
const TZ = 'Asia/Karachi'
const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })

export const pkDay = (d: Date = new Date()) => fmtDay.format(d)
export const pkTime = (d: Date = new Date()) => fmtTime.format(d) // "HH:MM"

const toDate = (day: string) => new Date(`${day}T00:00:00Z`)
export const addDays = (day: string, n: number) => {
  const d = toDate(day)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
/** ISO weekday, 1 = Monday … 7 = Sunday. */
export const isoDow = (day: string) => toDate(day).getUTCDay() || 7
export const monthStart = (day: string) => `${day.slice(0, 7)}-01`
export const monthEnd = (day: string) => addDays(monthStart(addDays(monthStart(day), 32)), -1)
export const shiftMonth = (day: string, n: number) => {
  const d = toDate(monthStart(day))
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 10)
}
export const monthLabel = (day: string) => toDate(day).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const dayLabel = (day: string) => toDate(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export function daysBetween(from: string, to: string) {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

export const WEEKDAYS = [
  [1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun'],
] as const

export function daysText(days: number[]) {
  const s = [...new Set(days)].sort((a, b) => a - b)
  if (s.length === 7) return 'Every day'
  if (!s.length) return 'No class days'
  // Consecutive runs of 3+ days read as a range: Mon–Thu, Mon–Fri, Sat–Sun stays "Sat, Sun".
  const out: string[] = []
  for (let i = 0; i < s.length; ) {
    let j = i
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++
    const name = (d: number) => WEEKDAYS[d - 1][1]
    if (j - i >= 2) out.push(`${name(s[i])}–${name(s[j])}`)
    else for (let k = i; k <= j; k++) out.push(name(s[k]))
    i = j + 1
  }
  return out.join(', ')
}

export function time12(hhmm: string | null | undefined) {
  if (!hhmm) return ''
  const [h, m] = hhmm.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/**
 * The config as it applies to one student: class days and times of their batch.
 * Before the batch-schedules SQL there are no schedules, so the shared window is used.
 */
export function schedFor(cfg: AppConfig, batch: Batch | null | undefined): AppConfig {
  if (!cfg.schedules) return cfg
  const b = batch ? cfg.schedules[batch] : undefined
  return b ? { ...cfg, ...b } : { ...cfg, att_days: [], att_start: null, att_end: null, att_late_after: null }
}

/** "Boys 3:00 PM–9:00 PM · Girls 9:00 AM–3:00 PM, Mon–Thu" for headers. */
export function schedulesText(cfg: AppConfig) {
  if (!cfg.schedules) return `${daysText(cfg.att_days)}${cfg.att_start || cfg.att_end ? ` · ${time12(cfg.att_start) || '…'}–${time12(cfg.att_end) || '…'}` : ''}`
  return Object.entries(cfg.schedules).map(([b, s]) =>
    `${b === 'boys' ? 'Boys' : 'Girls'} ${daysText(s!.att_days)}${s!.att_start || s!.att_end ? ` ${time12(s!.att_start) || '…'}–${time12(s!.att_end) || '…'}` : ''}`).join(' · ')
}

export type CellKind = AttendanceStatus | 'missed' | 'off' | 'future' | 'open' | 'before'

/**
 * Status of one day for one student. A scheduled past day with no record is "missed"
 * (counts as absent). Today stays "open" until something is recorded.
 */
export function cellKind(day: string, rec: Pick<AttendanceRow, 'status'> | undefined, cfg: Pick<AppConfig, 'att_days' | 'att_since' | 'today'>, joined: string): CellKind {
  if (rec) return rec.status
  if (day > cfg.today) return 'future'
  const start = cfg.att_since && cfg.att_since > joined ? cfg.att_since : joined
  if (!cfg.att_since || day < start) return 'before'
  if (!cfg.att_days.includes(isoDow(day))) return 'off'
  return day === cfg.today ? 'open' : 'missed'
}

export interface AttStats { present: number; late: number; absent: number; leave: number; working: number; pct: number | null }

/** (present + late) ÷ (working days − leave). Late still counts as attended. Extra days a trainer marked also count. */
export function attendanceStats(
  rows: Pick<AttendanceRow, 'day' | 'status'>[],
  from: string,
  to: string,
  cfg: Pick<AppConfig, 'att_days' | 'att_since' | 'today'>,
  joined: string,
): AttStats {
  const byDay = new Map(rows.map((r) => [r.day, r]))
  let present = 0, late = 0, absent = 0, leave = 0
  const end = to < cfg.today ? to : cfg.today
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const k = cellKind(d, byDay.get(d), cfg, joined)
    if (k === 'present') present++
    else if (k === 'late') { present++; late++ }
    else if (k === 'absent' || k === 'missed') absent++
    else if (k === 'leave') leave++
  }
  const working = present + absent
  return { present, late, absent, leave, working, pct: working ? present / working : null }
}

/** 4 or more late days in a calendar month earns the "Late comer" badge (also checked in SQL). */
export const LATE_BADGE_AT = 4

export const pctText = (p: number | null | undefined) => (p == null ? '–' : `${Math.round(p * 100)}%`)

export const CELL_STYLE: Record<CellKind, { bg: string; label: string; short: string; text?: string }> = {
  present: { bg: 'bg-emerald-500', label: 'Present', short: 'P', text: 'text-paper' },
  late: { bg: 'bg-amber-600', label: 'Late', short: 'LT', text: 'text-paper' },
  absent: { bg: 'bg-rose-500', label: 'Absent', short: 'A', text: 'text-paper' },
  missed: { bg: 'bg-rose-500/35', label: 'Not marked', short: 'A' },
  leave: { bg: 'bg-sky-500', label: 'Leave', short: 'L', text: 'text-paper' },
  open: { bg: 'bg-amber-400/40', label: 'Not marked yet', short: '·' },
  off: { bg: 'bg-white/[0.03]', label: 'No class', short: '' },
  future: { bg: 'bg-white/[0.02]', label: '', short: '' },
  before: { bg: 'bg-white/[0.02]', label: 'Not tracked', short: '' },
}

// ------------------------------------------------------------------ GPS

export interface Fix { lat: number; lng: number; accuracy: number }

/**
 * Best GPS reading within `ms`: keeps watching until accuracy is good enough,
 * then stops. Errors are turned into plain-language messages.
 */
export function getBestPosition(goodEnough: number, ms = 15000): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext || !('geolocation' in navigator)) {
      reject(new HumanError('This browser cannot share your location. Open the app in Chrome or Safari.'))
      return
    }
    let best: Fix | null = null
    let done = false
    const finish = (fn: () => void) => {
      if (done) return
      done = true
      navigator.geolocation.clearWatch(id)
      clearTimeout(timer)
      fn()
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }
        if (!best || fix.accuracy < best.accuracy) best = fix
        if (fix.accuracy <= goodEnough) finish(() => resolve(fix))
      },
      (err) => finish(() => reject(new HumanError(geoMessage(err)))),
      { enableHighAccuracy: true, maximumAge: 0, timeout: ms },
    )
    const timer = setTimeout(() => finish(() => (best ? resolve(best) : reject(new HumanError(geoMessage({ code: 3 } as GeolocationPositionError))))), ms)
  })
}

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export function geoMessage(err: Pick<GeolocationPositionError, 'code'>) {
  if (err.code === 1) {
    return isIOS()
      ? 'Location permission is off. On iPhone: Settings → Privacy & Security → Location Services → Safari Websites (or this app) → While Using. Then try again.'
      : 'Location permission is blocked. Tap the icon next to the web address → Permissions → Location → Allow, then try again.'
  }
  if (err.code === 2) return 'Your phone could not find your location. Turn on Location / GPS and try again.'
  return 'Finding your location took too long. Go near a window or outside and try again.'
}

/** "8:58 PM" in Pakistan time. */
export const clock = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' }) : ''

/** "4h 30m" (null/negative: ""). */
export const hoursText = (min: number | null | undefined) =>
  min == null || min < 0 ? '' : `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`

/** In, out and minutes for a present/late row; hours only count from a GPS mark-in (a trainer's mark has no real in-time). */
export function inOut(r: AttendanceRow | undefined) {
  if (!r || (r.status !== 'present' && r.status !== 'late')) return null
  const inT = r.source === 'gps' ? r.marked_at : null
  const min = inT && r.left_at ? Math.round((Date.parse(r.left_at) - Date.parse(inT)) / 60000) : null
  return { in: clock(inT), out: clock(r.left_at), min, hours: hoursText(min), early: !!r.left_early && !!r.left_at, noOut: r.out_source === 'none' }
}

/** " · in 3:05 PM, out 8:58 PM (5h 53m), left early" for tooltips and the tapped-day line. */
export function timesText(r: AttendanceRow | undefined) {
  const io = inOut(r)
  if (!io || (!io.in && !io.out && !io.noOut)) return ''
  const parts = [io.in && `in ${io.in}`, io.out ? `out ${io.out}${io.hours ? ` (${io.hours})` : ''}` : io.noOut ? 'no time-out' : '', io.early && 'left early']
  return ` · ${parts.filter(Boolean).join(', ')}`
}

/** Month totals: hours (GPS in to out), early leaves, days stamped without a time-out. */
export function outStats(rows: AttendanceRow[]) {
  let min = 0, early = 0, noOut = 0
  for (const r of rows) {
    const io = inOut(r)
    if (!io) continue
    min += io.min ?? 0
    early += io.early ? 1 : 0
    noOut += io.noOut ? 1 : 0
  }
  return { hours: min ? hoursText(min) : '', early, noOut }
}
