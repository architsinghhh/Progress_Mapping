import type { ScheduleStatus } from '@/entities/types'

/** Schedule word only — milestone text like "Footings Completed" must not count. */
function scheduleWord(status: string): string {
  return (status.split('·')[0] ?? status).trim().toLowerCase()
}

/** Completed in the sheet, or far enough along that a "Delayed" flag is stale (e.g. N05 at 97%). */
export function isVillaCompleted(v: { status: string; actualPct: number }): boolean {
  if (scheduleWord(v.status).includes('complete')) return true
  return v.actualPct >= 95
}

export function isVillaDelayed(v: { status: string; actualPct: number }): boolean {
  if (isVillaCompleted(v)) return false
  return scheduleWord(v.status).includes('delay')
}

export function villaScheduleStatus(v: { status: string; actualPct: number }): ScheduleStatus {
  const word = scheduleWord(v.status)
  if (isVillaCompleted(v)) return 'completed'
  if (word.includes('not started') || (v.actualPct === 0 && !word.includes('delay'))) {
    return 'not_started'
  }
  if (word.includes('delay')) return 'behind'
  if (word.includes('progress')) return v.actualPct < 40 ? 'behind' : 'on_track'
  if (v.actualPct < 35) return 'behind'
  return 'on_track'
}
