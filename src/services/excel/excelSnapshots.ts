import type { SurveyMission, Zone } from '@/entities/types'
import { villasForZone, type ParsedVillaRow } from '@/services/excel/parseSiteWorkbook'

/** Build timeline checkpoints from workbook progress columns (not drone surveys). */
export function buildStatusSnapshotMissions(opts: {
  baselineAsOf?: string
  asOf?: string
}): SurveyMission[] {
  const missions: SurveyMission[] = []
  const baseline = opts.baselineAsOf?.trim()
  const current = opts.asOf?.trim()

  if (baseline) {
    missions.push({
      id: 'xl_snap_baseline',
      date: looseDateToIso(baseline) ?? '2026-08-30',
      label: `Status · ${baseline}`,
      dayOffset: 0,
      notes: 'Workbook baseline progress column — status snapshot, not a drone survey.',
      layers: [],
      constructionStage: 4,
    })
  }

  missions.push({
    id: 'xl_snap_current',
    date: (current ? looseDateToIso(current) : undefined) ?? new Date().toISOString().slice(0, 10),
    label: current ? `Status · ${current}` : 'Status · latest workbook',
    dayOffset: missions.length,
    notes: 'Latest Analysis sheet progress — scrub compares status checkpoints.',
    layers: [],
    constructionStage: 5,
  })

  return missions
}

export function isExcelStatusSnapshotMission(m: SurveyMission | undefined): boolean {
  return Boolean(m?.id.startsWith('xl_snap_'))
}

/** True when the active scrub point is the older baseline column (not latest). */
export function isBaselineExcelSnapshot(
  missions: SurveyMission[],
  activeMissionIndex: number,
): boolean {
  if (!missions.length) return false
  const m = missions[activeMissionIndex]
  if (!isExcelStatusSnapshotMission(m)) return false
  return activeMissionIndex < missions.length - 1
}

/** Zone % for the active Excel status snapshot (baseline column vs current). */
export function zonesForExcelSnapshot(
  zones: Zone[],
  villas: ParsedVillaRow[],
  baseline: boolean,
): Zone[] {
  if (!baseline || !villas.length) return zones
  return zones.map((z) => {
    const rows = villasForZone(z.name, villas)
    if (!rows.length) return z
    const withBase = rows.filter((v) => v.committedPct != null)
    if (!withBase.length) return z
    const pct = Math.round(
      withBase.reduce((s, v) => s + (v.committedPct ?? 0), 0) / withBase.length,
    )
    return {
      ...z,
      overallProgress: pct,
      remark: z.remark?.replace(/avg \d+%/, `avg ${pct}% (baseline)`) ?? z.remark,
    }
  })
}

export function villaPctForExcelSnapshot(v: ParsedVillaRow, baseline: boolean): number {
  if (baseline && v.committedPct != null) return v.committedPct
  return v.actualPct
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
