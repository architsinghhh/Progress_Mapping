import * as XLSX from 'xlsx'
import type { FloorComparison, ProgressItem, ScheduleStatus, Zone } from '@/entities/types'
import { buildFloorComparisons } from '@/shared/lib/floorProgress'
import {
  mergePackagesIntoZones,
  isByTheWatersVillaSheet,
  isVillaProgressAnalysisSheet,
  parseByTheWatersVillaSheet,
  parseSheet1Packages,
  parseSiteWorkbook,
  parseVillaProgressAnalysis,
  packageForZone,
  type ParsedPackage,
  type SiteWorkbookParseResult,
} from '@/services/excel/parseSiteWorkbook'

import {
  BY_THE_WATERS_ANALYSIS_XLSX,
  SAGE_ANALYSIS_XLSX,
} from '@/services/projects/projectAssets'

/** Project id → public workbook URL under Projects/{Builder}/{Project}/analysis. */
export const SITE_EXCEL_SOURCES: Record<string, string> = {
  prj_sage_repose: SAGE_ANALYSIS_XLSX,
  prj_by_the_waters: BY_THE_WATERS_ANALYSIS_XLSX,
}

export function excelSourceForProject(projectId: string | null | undefined): string | null {
  if (!projectId) return null
  return SITE_EXCEL_SOURCES[projectId] ?? null
}

function statusFromPct(onsite: number, planned: number): ScheduleStatus {
  if (onsite <= 0) return 'not_started'
  if (onsite >= 95) return 'completed'
  if (onsite + 8 < planned) return 'behind'
  if (onsite > planned + 5) return 'ahead'
  return 'on_track'
}

function phaseFromLabel(label: string): ProgressItem['phase'] {
  const t = label.toLowerCase()
  if (t.includes('landscape') || t.includes('lighting') || t.includes('interior')) {
    return 'landscaping'
  }
  if (t.includes('finish')) return 'finishing'
  if (t.includes('mep') || t.includes('electric') || t.includes('plumb')) return 'superstructure'
  return 'plinth'
}

/** Progress from Sheet1 package tasks when present; else from zone %. */
export function synthesizeProgress(
  zone: Zone,
  packages: ParsedPackage[] = [],
): ProgressItem[] {
  const pkg = packageForZone(zone.name, packages)
  if (pkg?.tasks.length) {
    return pkg.tasks.map((t) => ({
      id: `${zone.id}_${t.id}`,
      zoneId: zone.id,
      phase: phaseFromLabel(t.label),
      label: `${t.id} ${t.label}`,
      plannedDays: t.durationDays != null ? String(Math.round(t.durationDays)) : '—',
      plannedPercent: t.actualPct,
      onsitePercent: t.actualPct,
      status: statusFromPct(t.actualPct, t.actualPct),
      remark: [t.start && `Start ${t.start}`, t.end && `End ${t.end}`].filter(Boolean).join(' · ') ||
        'Sheet1',
      lastUpdated: new Date().toISOString().slice(0, 10),
    }))
  }

  const p = zone.overallProgress
  if (p <= 0 || zone.scheduleStatus === 'not_started') {
    return [
      {
        id: `${zone.id}_none`,
        zoneId: zone.id,
        phase: 'plinth',
        label: 'No progress in workbook',
        plannedDays: '—',
        plannedPercent: 0,
        onsitePercent: 0,
        status: 'not_started',
        remark: zone.remark ?? 'No Sheet1/Sheet2 % for this package yet',
        lastUpdated: new Date().toISOString().slice(0, 10),
      },
    ]
  }

  // Single overall from Sheet1 (roads / landscaping without subtasks)
  return [
    {
      id: `${zone.id}_overall`,
      zoneId: zone.id,
      phase: 'plinth',
      label: zone.name,
      plannedDays: '—',
      plannedPercent: p,
      onsitePercent: p,
      status: statusFromPct(p, p),
      remark: zone.remark ?? 'Sheet1',
      lastUpdated: new Date().toISOString().slice(0, 10),
    },
  ]
}

export function synthesizeFloors(zone: Zone): FloorComparison[] {
  return buildFloorComparisons(zone)
}

function sheetRows(wb: XLSX.WorkBook, name: string): unknown[][] {
  const sheet = wb.Sheets[name]
  if (!sheet) return []
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: null,
    raw: true,
  })
}

export function parseWorkbookArrayBuffer(buf: ArrayBuffer): SiteWorkbookParseResult {
  // cellDates:false — keep Excel serials; SheetJS Date conversion shifts days in IST
  const wb = XLSX.read(buf, { type: 'array', cellDates: false })
  if (!wb.SheetNames.length) throw new Error('Workbook has no sheets')

  // Sage Villa Progress: "Villa Analysis" / "Analysis" (+ optional Summary)
  const analysisName =
    wb.SheetNames.find((n) => n.toLowerCase() === 'villa analysis') ??
    wb.SheetNames.find((n) => n.toLowerCase() === 'analysis')
  if (analysisName) {
    const analysisRows = sheetRows(wb, analysisName)
    if (isVillaProgressAnalysisSheet(analysisRows)) {
      const summaryName = wb.SheetNames.find((n) => n.toLowerCase() === 'summary')
      let asOf: string | undefined
      if (summaryName) {
        const summary = sheetRows(wb, summaryName)
        const line = summary.find((r) =>
          cellHas(r, /drone|audit date|01-dec|dec-2026|02-nov|nov-2026|aug-2026/i),
        )
        if (line) {
          const text = line.map((c) => (c == null ? '' : String(c))).join(' ')
          // Prefer the latest dated token in the summary banner when several exist
          const matches = [...text.matchAll(/(\d{1,2}[-/ ][A-Za-z]{3,}[-/ ]\d{2,4})/gi)].map(
            (m) => m[1],
          )
          asOf = matches[matches.length - 1] ?? undefined
        }
      }
      return parseVillaProgressAnalysis(analysisRows, analysisName, asOf)
    }
  }

  // By the Waters: Sheet1 Villa No. + Remark (Sheet2 = weightage matrix)
  const sheet1Name =
    wb.SheetNames.find((n) => n.toLowerCase() === 'sheet1') ?? wb.SheetNames[0]
  if (sheet1Name) {
    const sheet1Rows = sheetRows(wb, sheet1Name)
    if (isByTheWatersVillaSheet(sheet1Rows)) {
      return parseByTheWatersVillaSheet(sheet1Rows, sheet1Name, '02 Nov 2026')
    }
  }

  // Legacy Sheet2 villas + Sheet1 packages
  const sheet2Name =
    wb.SheetNames.find((n) => n.toLowerCase() === 'sheet2') ??
    wb.SheetNames[1] ??
    wb.SheetNames[0]
  if (!sheet2Name) throw new Error('Workbook has no sheets')

  let result = parseSiteWorkbook(sheetRows(wb, sheet2Name), sheet2Name)
  const packages = parseSheet1Packages(sheetRows(wb, sheet1Name))
  result = mergePackagesIntoZones(result, packages)
  return result
}

function cellHas(row: unknown[], re: RegExp): boolean {
  return row.some((c) => c != null && re.test(String(c)))
}

export async function loadSiteExcelFromUrl(url: string): Promise<SiteWorkbookParseResult> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Excel HTTP ${res.status}`)
  const buf = await res.arrayBuffer()
  const parsed = parseWorkbookArrayBuffer(buf)
  if (!parsed.zones.length) {
    throw new Error('No zones found in Excel (need Analysis villas or a Sheet2 Zones row)')
  }
  return parsed
}

export async function loadSiteExcelFromFile(file: File): Promise<SiteWorkbookParseResult> {
  const buf = await file.arrayBuffer()
  const parsed = parseWorkbookArrayBuffer(buf)
  if (!parsed.zones.length) {
    throw new Error('No zones found in Excel (need Analysis villas or a Sheet2 Zones row)')
  }
  return parsed
}
