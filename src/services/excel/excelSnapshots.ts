import type { ConstructionStageId, SurveyMission, Zone } from '@/entities/types'
import { villasForZone, type ParsedVillaRow } from '@/services/excel/parseSiteWorkbook'
import {
  isVillaBehindSchedule,
  isVillaCompleted,
  isVillaDelayed,
} from '@/services/excel/villaStatus'

function snapStage(index: number): ConstructionStageId {
  const n = Math.min(6, Math.max(1, 3 + index)) as ConstructionStageId
  return n
}

/** Build timeline checkpoints from workbook progress columns (not drone surveys). */
export function buildStatusSnapshotMissions(opts: {
  baselineAsOf?: string
  asOf?: string
  /** All progress column dates oldest → newest (preferred). */
  progressAsOfs?: string[]
}): SurveyMission[] {
  const fromColumns = (opts.progressAsOfs ?? [])
    .map((label) => label.trim())
    .filter(Boolean)
  const labels =
    fromColumns.length > 0
      ? fromColumns
      : [opts.baselineAsOf, opts.asOf].filter((x): x is string => Boolean(x?.trim()))

  const seen = new Set<string>()
  const missions: SurveyMission[] = []
  for (const label of labels) {
    const date = looseDateToIso(label) ?? label.slice(0, 10)
    if (seen.has(date)) continue
    seen.add(date)
    missions.push({
      id: `xl_snap_${date}`,
      date,
      label: formatTimelineLabel(date, label),
      dayOffset: missions.length,
      notes: 'Workbook progress column.',
      layers: [],
      constructionStage: snapStage(missions.length),
    })
  }

  if (!missions.length) {
    const date = new Date().toISOString().slice(0, 10)
    missions.push({
      id: `xl_snap_${date}`,
      date,
      label: formatTimelineLabel(date),
      dayOffset: 0,
      notes: 'Workbook progress.',
      layers: [],
      constructionStage: 5,
    })
  }

  return missions
}

export function isExcelStatusSnapshotMission(m: SurveyMission | undefined): boolean {
  return Boolean(m?.id.startsWith('xl_snap_'))
}

/** True when the active scrub point is not the latest Excel checkpoint. */
export function isBaselineExcelSnapshot(
  missions: SurveyMission[],
  activeMissionIndex: number,
): boolean {
  if (!missions.length) return false
  const m = missions[activeMissionIndex]
  if (!isExcelStatusSnapshotMission(m)) return false
  return activeMissionIndex < missions.length - 1
}

/** Zone % for the active Excel status snapshot date. */
export function zonesForExcelSnapshot(
  zones: Zone[],
  villas: ParsedVillaRow[],
  missionDate?: string | null,
): Zone[] {
  if (!villas.length || !missionDate) return zones
  return zones.map((z) => {
    const rows = villasForZone(z.name, villas)
    if (!rows.length) return z
    const snapped = rows.map((v) => ({
      ...v,
      actualPct: villaPctForExcelSnapshot(v, missionDate),
    }))
    const pcts = snapped.map((v) => v.actualPct)
    const pct = Math.round((pcts.reduce((s, n) => s + n, 0) / pcts.length) * 10) / 10
    const delayed = snapped.filter((v) => isVillaDelayed(v)).length
    const behind = snapped.filter((v) => isVillaBehindSchedule(v)).length
    const completed = snapped.filter((v) => isVillaCompleted(v)).length
    const notStarted = snapped.filter((v) => /not\s*started/i.test(v.status.split('·')[0] ?? '')).length
    return {
      ...z,
      overallProgress: pct,
      scheduleStatus:
        behind > 0 && completed < snapped.length ? 'behind' : z.scheduleStatus,
      remark: `Excel · avg ${pct}% · ${completed} complete · ${behind} behind · ${delayed} delayed · ${notStarted} not started`,
    }
  })
}

export function villaPctForExcelSnapshot(
  v: ParsedVillaRow,
  missionDate?: string | null,
): number {
  const history = v.progressHistory
  if (missionDate && history?.length) {
    const day = missionDate.slice(0, 10)
    const exact = history.find((p) => p.iso === day)
    if (exact) return exact.pct
    const prior = history.filter((p) => p.iso <= day)
    if (prior.length) return prior[prior.length - 1]!.pct
  }
  return v.actualPct
}

/** Timeline UI: date only (e.g. 30 Aug 2026). */
function formatTimelineLabel(iso: string, fallback?: string): string {
  const day = iso.slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const [y, m, d] = day.split('-').map(Number)
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
      (m ?? 1) - 1
    ]
    return `${d} ${mon} ${y}`
  }
  const loose = fallback?.trim()
  if (loose) {
    const cleaned = loose.replace(/^(status|ortho)(\s*\+\s*ortho)?\s*[·•:\-–]?\s*/i, '').trim()
    if (cleaned) return cleaned
  }
  return day
}

function looseDateToIso(label: string): string | undefined {
  const m = label.trim().match(/(\d{1,2})[-\s/]*([A-Za-z]{3,9})[-\s/]*(\d{2,4})/)
  if (!m) {
    if (/^\d{4}-\d{2}-\d{2}/.test(label)) return label.slice(0, 10)
    return undefined
  }
  const months: Record<string, number> = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
    apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
    aug: 8, august: 8, sep: 9, sept: 9, september: 9,
    oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
  }
  const mo = months[m[2].toLowerCase()]
  if (!mo) return undefined
  let y = Number(m[3])
  if (y < 100) y += 2000
  return `${y}-${String(mo).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`
}
