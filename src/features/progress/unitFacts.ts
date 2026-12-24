import type { ScheduleStatus, SurveyMission, Zone } from '@/entities/types'
import { excelRowForFootprint } from '@/features/site-plan/villaFootprints'
import { villaPctForExcelSnapshot } from '@/services/excel/excelSnapshots'
import {
  packageForZone,
  type ParsedPackage,
  type ParsedVillaRow,
} from '@/services/excel/parseSiteWorkbook'
import {
  isVillaBehindSchedule,
  isVillaDelayed,
  villaScheduleStatus,
} from '@/services/excel/villaStatus'
import { statusLabel } from '@/shared/lib/utils'

export type UnitMonthStep = {
  iso?: string
  label: string
  pct: number | null
  note: string | null
  mark: 'then' | 'now' | 'both' | null
}

export type UnitFacts = {
  id: string
  label: string
  kindLabel: 'Villa' | 'Amenity' | 'Landscape' | 'Zone'
  section: string
  status: string
  scheduleStatus: ScheduleStatus
  statusWord: string
  pct: number
  remark: string | null
  delayLabel: string
  delayed: boolean
  behind: boolean
  trail: UnitMonthStep[]
  thenPct: number | null
  nowPct: number | null
  thenNote: string | null
  nowNote: string | null
  deltaPct: number | null
  zoneId: string | null
}

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function packageStatus(actualPct: number): ScheduleStatus {
  if (actualPct >= 95) return 'completed'
  if (actualPct <= 0) return 'not_started'
  if (actualPct < 35) return 'behind'
  return 'on_track'
}

function noteForDate(
  notes: ParsedVillaRow['statusNotes'],
  iso: string | null | undefined,
): string | null {
  if (!notes?.length) return null
  if (!iso) return notes.at(-1)?.text ?? null
  const day = iso.slice(0, 10)
  const md = day.slice(5)
  return (
    notes.find((n) => n.iso === day)?.text ??
    notes.find((n) => n.iso?.slice(5) === md)?.text ??
    notes.filter((n) => n.iso && n.iso <= day).at(-1)?.text ??
    null
  )
}

function markFor(iso: string | undefined, thenDay: string | null, nowDay: string | null): UnitMonthStep['mark'] {
  if (!iso) return null
  const day = iso.slice(0, 10)
  const thenHit = thenDay != null && (day === thenDay || day.slice(5) === thenDay.slice(5))
  const nowHit = nowDay != null && (day === nowDay || day.slice(5) === nowDay.slice(5))
  if (thenHit && nowHit) return 'both'
  if (thenHit) return 'then'
  if (nowHit) return 'now'
  return null
}

function milestoneForDate(
  milestones: ParsedVillaRow['milestoneHistory'],
  iso: string | null | undefined,
): string | null {
  if (!milestones?.length || !iso) return null
  const day = iso.slice(0, 10)
  const md = day.slice(5)
  return (
    milestones.find((m) => m.iso === day)?.text ??
    milestones.find((m) => m.iso?.slice(5) === md)?.text ??
    null
  )
}

function trailNote(milestone: string | null, status: string | null): string | null {
  if (milestone && status) return `${milestone} · ${status}`
  return milestone || status
}

function trailForRow(
  row: ParsedVillaRow,
  thenDay: string | null,
  nowDay: string | null,
): UnitMonthStep[] {
  const history = row.progressHistory ?? []
  const notes = row.statusNotes ?? []
  const milestones = row.milestoneHistory ?? []
  const keys = new Map<string, UnitMonthStep>()
  for (const point of history) {
    keys.set(point.iso, {
      iso: point.iso,
      label: point.label,
      pct: point.pct,
      note: trailNote(milestoneForDate(milestones, point.iso), noteForDate(notes, point.iso)),
      mark: markFor(point.iso, thenDay, nowDay),
    })
  }
  for (const note of notes) {
    const key = note.iso ?? note.label
    const existing = keys.get(key)
    if (existing) {
      if (!existing.note) {
        existing.note = trailNote(milestoneForDate(milestones, note.iso), note.text)
      }
      continue
    }
    keys.set(key, {
      iso: note.iso,
      label: note.label,
      pct: note.iso ? villaPctForExcelSnapshot(row, note.iso) : null,
      note: trailNote(milestoneForDate(milestones, note.iso), note.text),
      mark: markFor(note.iso, thenDay, nowDay),
    })
  }
  for (const milestone of milestones) {
    const key = milestone.iso ?? milestone.label
    const existing = keys.get(key)
    if (existing) {
      if (!existing.note?.includes(milestone.text)) {
        existing.note = trailNote(milestone.text, existing.note)
      }
      continue
    }
    keys.set(key, {
      iso: milestone.iso,
      label: milestone.label,
      pct: milestone.iso ? villaPctForExcelSnapshot(row, milestone.iso) : null,
      note: milestone.text,
      mark: markFor(milestone.iso, thenDay, nowDay),
    })
  }
  return [...keys.values()]
}

function delayLabel(row: ParsedVillaRow, delayed: boolean): string {
  if (row.delayMonths != null) return `${row.delayMonths} mo`
  if (row.delayedPct != null) return `${Math.round(row.delayedPct)}%`
  if (delayed) return 'Delayed'
  return '—'
}

export function zoneIdForUnit(
  unitId: string,
  villas: ParsedVillaRow[],
  zones: Zone[],
): string | null {
  const row =
    excelRowForFootprint(unitId, villas) ??
    villas.find((v) => norm(v.wing) === norm(unitId))
  if (row) {
    const zone = zones.find(
      (z) =>
        z.name.toLowerCase() === row.section.toLowerCase() ||
        norm(z.name) === norm(row.section) ||
        norm(z.name).includes(norm(row.section)) ||
        norm(row.section).includes(norm(z.name)),
    )
    if (zone) return zone.id
  }
  const direct = zones.find(
    (z) => z.id === unitId || z.name === unitId || norm(z.name) === norm(unitId),
  )
  return direct?.id ?? null
}

function kindLabelFor(row: ParsedVillaRow | undefined, id: string): UnitFacts['kindLabel'] {
  if (/greenway|landscap|common\s*area/i.test(id) || /greenway|landscap/i.test(row?.wing ?? '')) {
    return 'Landscape'
  }
  if (row?.unitKind === 'amenity' || /club|lounge|recreation|road/i.test(id)) return 'Amenity'
  if (row) return 'Villa'
  return 'Zone'
}

export function resolveUnitFacts(opts: {
  unitId: string
  villas: ParsedVillaRow[]
  packages: ParsedPackage[]
  zones: Zone[]
  missions: SurveyMission[]
  activeMissionIndex: number
  compareThenIndex: number
  compareNowIndex: number
  /** When true, % / remark follow the PPM Now date. Else the project timeline. */
  useCompareDates?: boolean
}): UnitFacts | null {
  const {
    unitId,
    villas,
    packages,
    zones,
    missions,
    activeMissionIndex,
    compareThenIndex,
    compareNowIndex,
    useCompareDates = false,
  } = opts
  const timelineDay = missions[activeMissionIndex]?.date.slice(0, 10) ?? null
  const thenDay = missions[compareThenIndex]?.date.slice(0, 10) ?? null
  const nowDay = useCompareDates
    ? (missions[compareNowIndex]?.date.slice(0, 10) ?? timelineDay)
    : timelineDay
  const statusDay = nowDay

  const row =
    excelRowForFootprint(unitId, villas) ??
    villas.find((v) => norm(v.wing) === norm(unitId))
  const zoneId = zoneIdForUnit(unitId, villas, zones)
  const zone = zones.find((z) => z.id === zoneId) ?? zones.find((z) => z.id === unitId)

  if (row) {
    const pct = statusDay ? villaPctForExcelSnapshot(row, statusDay) : row.actualPct
    const snapshot = { status: row.status, actualPct: pct }
    const scheduleStatus = villaScheduleStatus(snapshot)
    const delayed = isVillaDelayed(snapshot)
    const behind = isVillaBehindSchedule(snapshot)
    const thenPct = thenDay ? villaPctForExcelSnapshot(row, thenDay) : null
    const nowPct = nowDay ? villaPctForExcelSnapshot(row, nowDay) : pct
    const remark = noteForDate(row.statusNotes, statusDay) ?? row.remark ?? null
    return {
      id: unitId,
      label: row.wing,
      kindLabel: kindLabelFor(row, unitId),
      section: row.section,
      status: row.status,
      scheduleStatus,
      statusWord: delayed ? 'Delayed' : behind ? 'Behind' : statusLabel(scheduleStatus),
      pct,
      remark,
      delayLabel: delayLabel(row, delayed),
      delayed,
      behind,
      trail: useCompareDates
        ? trailForRow(row, thenDay, nowDay).filter((step) => {
            if (step.mark) return true
            if (!step.iso || !thenDay || !nowDay) return false
            const day = step.iso.slice(0, 10)
            const lo = thenDay <= nowDay ? thenDay : nowDay
            const hi = thenDay <= nowDay ? nowDay : thenDay
            return day >= lo && day <= hi
          })
        : trailForRow(row, thenDay, nowDay),
      thenPct,
      nowPct,
      thenNote: noteForDate(row.statusNotes, thenDay),
      nowNote: noteForDate(row.statusNotes, nowDay),
      deltaPct: thenPct != null && nowPct != null ? Math.round((nowPct - thenPct) * 10) / 10 : null,
      zoneId,
    }
  }

  const pkg =
    packageForZone(unitId, packages) ??
    (zone ? packageForZone(zone.name, packages) : undefined)
  if (pkg) {
    const scheduleStatus = packageStatus(pkg.actualPct)
    const behind = scheduleStatus === 'behind' || scheduleStatus === 'not_started'
    return {
      id: unitId,
      label: pkg.name,
      kindLabel: /landscap|greenway|common/i.test(pkg.name) ? 'Landscape' : 'Amenity',
      section: zone?.name ?? pkg.name,
      status: statusLabel(scheduleStatus),
      scheduleStatus,
      statusWord: behind ? 'Behind' : statusLabel(scheduleStatus),
      pct: pkg.actualPct,
      remark: zone?.remark ?? null,
      delayLabel: behind ? 'Behind' : '—',
      delayed: false,
      behind,
      trail: pkg.tasks.map((task) => ({
        label: task.label,
        pct: task.actualPct,
        note: task.end ? `End ${task.end}` : null,
        mark: null,
      })),
      thenPct: null,
      nowPct: pkg.actualPct,
      thenNote: null,
      nowNote: null,
      deltaPct: null,
      zoneId,
    }
  }

  if (zone) {
    const behind = zone.scheduleStatus === 'behind' || zone.scheduleStatus === 'not_started'
    return {
      id: unitId,
      label: zone.name,
      kindLabel: 'Zone',
      section: zone.name,
      status: statusLabel(zone.scheduleStatus),
      scheduleStatus: zone.scheduleStatus,
      statusWord: behind ? 'Behind' : statusLabel(zone.scheduleStatus),
      pct: zone.overallProgress,
      remark: zone.remark ?? null,
      delayLabel: behind ? 'Behind' : '—',
      delayed: false,
      behind,
      trail: [],
      thenPct: null,
      nowPct: zone.overallProgress,
      thenNote: null,
      nowNote: null,
      deltaPct: null,
      zoneId: zone.id,
    }
  }

  return null
}

export function unitChipWord(facts: UnitFacts | null): string | null {
  if (!facts) return null
  if (facts.delayed) return 'Delayed'
  if (facts.behind) return 'Behind'
  return null
}
