import { clsx, type ClassValue } from 'clsx'
import type { ScheduleStatus } from '@/entities/types'

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs)
}

/**
 * App-wide schedule colors (do not invent local alternatives):
 * Behind / delay → red
 * On time (in progress) → blue
 * Ahead of schedule → orange (distinct from completed / not started)
 * Completed → green
 * Not started → muted slate
 */
export const SCHEDULE_COLORS: Record<ScheduleStatus, string> = {
  behind: '#dc2626',
  on_track: '#2563eb',
  ahead: '#ea580c',
  completed: '#16a34a',
  not_started: '#94a3b8',
}

/** Map package progress + planned window onto the shared schedule palette. */
export function scheduleStatusFromProgress(
  progress: number,
  startIso: string,
  endIso: string,
  asOf: Date = new Date(),
): ScheduleStatus {
  if (progress >= 100) return 'completed'
  const start = Date.parse(startIso)
  const end = Date.parse(endIso)
  const now = asOf.getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    if (progress <= 0) return 'not_started'
    return 'on_track'
  }
  if (now < start) return progress > 0 ? 'ahead' : 'not_started'
  if (now >= end && progress < 100) return 'behind'
  const expected = ((now - start) / (end - start)) * 100
  if (progress >= expected + 10) return 'ahead'
  if (progress <= expected - 12) return 'behind'
  if (progress <= 0) return 'not_started'
  return 'on_track'
}

export function statusLabel(status: ScheduleStatus): string {
  switch (status) {
    case 'behind':
      return 'Behind Schedule'
    case 'on_track':
      return 'On Schedule'
    case 'ahead':
      return 'Ahead of Schedule'
    case 'completed':
      return 'Completed'
    case 'not_started':
      return 'Not Started'
  }
}

export function statusColor(status: ScheduleStatus): string {
  return SCHEDULE_COLORS[status]
}

export function statusTone(status: ScheduleStatus): string {
  switch (status) {
    case 'behind':
      return 'text-red-700 bg-red-500/10 border-red-500/30'
    case 'on_track':
      return 'text-blue-700 bg-blue-500/10 border-blue-500/30'
    case 'ahead':
      return 'text-orange-800 bg-orange-500/10 border-orange-500/30'
    case 'completed':
      return 'text-green-800 bg-green-500/10 border-green-500/30'
    case 'not_started':
      return 'text-slate-500 bg-slate-100 border-slate-300'
  }
}

/** One decimal when needed — 44.8 stays 44.8, 45 stays 45. */
export function formatProgressPct(n: number): string {
  if (!Number.isFinite(n)) return '—'
  const r = Math.round(n * 10) / 10
  return Number.isInteger(r) ? `${r}%` : `${r.toFixed(1)}%`
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** Compact mission date for timelines — e.g. 08/23 */
export function formatMonthYear(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yy = String(d.getFullYear()).slice(-2)
  return `${mm}/${yy}`
}
