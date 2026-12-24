import type { Insight, Zone } from '@/entities/types'
import type { ParsedVillaRow } from '@/services/excel/parseSiteWorkbook'
import {
  isVillaBehindSchedule,
  isVillaCompleted,
  isVillaDelayed,
} from '@/services/excel/villaStatus'

/** Build actionable insights from live Analysis / Sheet2 villa rows (not hardcoded mock copy). */
export function buildInsightsFromExcel(zones: Zone[], villas: ParsedVillaRow[]): Insight[] {
  const insights: Insight[] = []
  const behindZones = zones.filter((z) => z.scheduleStatus === 'behind')
  const villaUnits = villas.filter((v) => (v.unitKind ?? 'villa') === 'villa')
  const behindVillas = villaUnits
    .filter((v) => isVillaBehindSchedule(v))
    .slice()
    .sort((a, b) => a.actualPct - b.actualPct)
  const delayedVillas = villaUnits
    .filter((v) => isVillaDelayed(v))
    .slice()
    .sort((a, b) => a.actualPct - b.actualPct)

  if (behindVillas.length) {
    const top = behindVillas.slice(0, 5)
    const list = top.map((v) => `${v.wing} (${v.actualPct}%)`).join(', ')
    insights.push({
      id: 'xl_behind_villas',
      severity: behindVillas.length >= 20 ? 'critical' : 'warning',
      title: `${behindVillas.length} villas behind schedule`,
      body: `Includes not-started and lagging plots. Lowest progress: ${list}.`,
      zoneId: zones.find((z) => normMatch(z.name, top[0]?.section))?.id,
      action: 'Review Construction Progress',
      comparisonMode: 'floor',
    })
  } else if (behindZones.length) {
    const names = behindZones.map((z) => z.name).join(' · ')
    insights.push({
      id: 'xl_behind_zones',
      severity: 'warning',
      title:
        behindZones.length === 1
          ? `${behindZones[0].name} behind schedule`
          : `${behindZones.length} zones behind schedule`,
      body: `${names} remain behind the programme average in this workbook snapshot.`,
      zoneId: behindZones[0]?.id,
      action: 'Open Construction Progress',
      comparisonMode: 'floor',
    })
  }

  if (delayedVillas.length) {
    const top = delayedVillas.slice(0, 5)
    const list = top.map((v) => `${v.wing} (${v.actualPct}%)`).join(', ')
    insights.push({
      id: 'xl_top_delayed_villas',
      severity: delayedVillas.length >= 15 ? 'critical' : 'warning',
      title: `${delayedVillas.length} villas flagged Delayed`,
      body: `Explicit Delayed status in the workbook. Lowest progress: ${list}.`,
      zoneId: zones.find((z) => normMatch(z.name, top[0]?.section))?.id,
      action: 'Review villas in Floor-wise',
      comparisonMode: 'floor',
    })
  }

  const notStarted = villaUnits.filter(
    (v) => /not\s*started/i.test(v.status) || v.actualPct <= 0,
  ).length
  if (notStarted > 0 && notStarted < villaUnits.length) {
    insights.push({
      id: 'xl_not_started',
      severity: 'info',
      title: `${notStarted} villa${notStarted === 1 ? '' : 's'} not started`,
      body: 'Plots at 0% / Not Started in the Analysis sheet. Confirm mobilisation and excavation sequencing.',
      action: 'Filter Not Started in progress',
      comparisonMode: 'floor',
    })
  }

  const completed = villaUnits.filter((v) => isVillaCompleted(v)).length
  if (completed > 0) {
    insights.push({
      id: 'xl_completed',
      severity: 'success',
      title: `${completed} villa${completed === 1 ? '' : 's'} completed`,
      body: 'Handover-ready / 95%+ plots from the latest workbook snapshot.',
      comparisonMode: 'floor',
    })
  }

  if (!insights.length) {
    insights.push({
      id: 'xl_ok',
      severity: 'success',
      title: 'Workbook loaded',
      body: 'No delayed or behind flags in the current Analysis sheet.',
      action: 'Reload Excel after PM updates',
    })
  }

  return insights
}

function normMatch(zoneName: string, section?: string): boolean {
  if (!section) return false
  const a = zoneName.toLowerCase().replace(/[^a-z0-9]+/g, '')
  const b = section.toLowerCase().replace(/[^a-z0-9]+/g, '')
  return a === b || a.includes(b) || b.includes(a)
}
