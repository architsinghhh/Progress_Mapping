import type { Insight, Zone } from '@/entities/types'
import { villasForZone, type ParsedVillaRow } from '@/services/excel/parseSiteWorkbook'
import { isVillaCompleted, isVillaDelayed } from '@/services/excel/villaStatus'

/** Build actionable insights from live Analysis / Sheet2 villa rows (not hardcoded mock copy). */
export function buildInsightsFromExcel(zones: Zone[], villas: ParsedVillaRow[]): Insight[] {
  const insights: Insight[] = []
  const behindZones = zones.filter((z) => z.scheduleStatus === 'behind')
  const delayedVillas = villas
    .filter((v) => isVillaDelayed(v))
    .slice()
    .sort((a, b) => a.actualPct - b.actualPct)

  if (behindZones.length) {
    const names = behindZones.map((z) => z.name).join(' · ')
    const totalDelayed = behindZones.reduce((n, z) => {
      const rows = villasForZone(z.name, villas)
      return n + rows.filter((v) => isVillaDelayed(v)).length
    }, 0)
    insights.push({
      id: 'xl_behind_zones',
      severity: totalDelayed >= 10 ? 'critical' : 'warning',
      title:
        behindZones.length === 1
          ? `${behindZones[0].name} behind schedule`
          : `${behindZones.length} zones behind schedule`,
      body:
        totalDelayed > 0
          ? `${names} — ${totalDelayed} villa${totalDelayed === 1 ? '' : 's'} flagged Delayed in the workbook.`
          : `${names} lag the committed / baseline progress in Excel.`,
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
      title: `${delayedVillas.length} villas delayed`,
      body: `Lowest progress among delayed plots: ${list}.`,
      zoneId: zones.find((z) => normMatch(z.name, top[0]?.section))?.id,
      action: 'Review villas in Floor-wise',
      comparisonMode: 'floor',
    })
  }

  const notStarted = villas.filter(
    (v) => /not\s*started/i.test(v.status) || v.actualPct <= 0,
  ).length
  if (notStarted > 0) {
    insights.push({
      id: 'xl_not_started',
      severity: 'info',
      title: `${notStarted} villa${notStarted === 1 ? '' : 's'} not started`,
      body: 'Plots at 0% / Not Started in the Analysis sheet — confirm excavation schedule.',
      action: 'Filter Not Started in progress',
      comparisonMode: 'floor',
    })
  }

  const completed = villas.filter((v) => isVillaCompleted(v)).length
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
