import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import type { ScheduleStatus, Zone } from '@/entities/types'
import { useAppStore } from '@/store/appStore'
import { ScheduleLegend } from '@/shared/ui/ScheduleLegend'
import { cn, formatProgressPct, statusLabel } from '@/shared/lib/utils'
import { missionFactor, scaleZoneForMission } from '@/shared/lib/missionScale'
import {
  isExcelStatusSnapshotMission,
  villaPctForExcelSnapshot,
  zonesForExcelSnapshot,
} from '@/services/excel/excelSnapshots'
import { zoneRemarkKey } from '@/shared/lib/workRemarks'
import { villaScheduleStatus } from '@/services/excel/villaStatus'

/** One clear sentence on what work looks like in this zone right now. */
function zoneWorkSummary(zone: Zone, userRemark?: string): string {
  if (userRemark?.trim()) return userRemark.trim()

  const { floorsPlanned: planned, floorsComplete: done, overallProgress: pct, scheduleStatus: status } =
    zone

  if (planned <= 0) {
    if (status === 'completed') {
      return zone.remark?.trim() || 'Open works closed — grading and landscaping accepted.'
    }
    if (status === 'behind') {
      return zone.remark?.trim() || 'Open works lagging — landscaping / grading behind plan.'
    }
    return pct >= 70
      ? `Open works well advanced (~${pct}%) — finishing and softscape underway.`
      : `Open works / grading in progress (~${pct}% onsite).`
  }

  const next = Math.min(planned, done + 1)

  if (status === 'completed') {
    return (
      zone.remark?.trim() ||
      `G+${planned} closed — all ${planned} floors handed over and verified.`
    )
  }

  if (status === 'ahead') {
    return (
      zone.remark?.trim() ||
      `Ahead of plan — ${done}/${planned} floors closed; Floor ${next} moving early.`
    )
  }

  if (status === 'behind') {
    return (
      zone.remark?.trim() ||
      `Behind plan — ${done}/${planned} floors closed; Floor ${next} needs catch-up.`
    )
  }

  if (done >= planned) {
    return `Structure complete (G+${planned}) · finishing / handover checks at ${pct}%.`
  }

  if (done === 0) {
    return pct < 25
      ? `Early works — plinth / base for G+${planned}; ~${pct}% onsite.`
      : `Rising from base — Floor 1 of ${planned} in play · ${pct}% zone.`
  }

  return `Floor ${next} of ${planned} active · ${done} floors closed · ${pct}% zone complete.`
}

export function ZoneProgressStrip() {
  const zones = useAppStore((s) => s.zones)
  const selectedZoneId = useAppStore((s) => s.selectedZoneId)
  const selectZone = useAppStore((s) => s.selectZone)
  const setWorkspaceTab = useAppStore((s) => s.setWorkspaceTab)
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const whatIfActive = useAppStore((s) => s.whatIfActive)
  const pulseCriticalPath = useAppStore((s) => s.pulseCriticalPath)
  const workRemarks = useAppStore((s) => s.workRemarks)
  const zonesFromExcel = useAppStore((s) => s.zonesFromExcel)
  const excelLoadError = useAppStore((s) => s.excelLoadError)
  const excelVillas = useAppStore((s) => s.excelVillas)
  const factor = missionFactor(activeMissionIndex, missions.length)
  const activeMission = missions[activeMissionIndex]
  const excelSnapDate =
    zonesFromExcel && isExcelStatusSnapshotMission(activeMission)
      ? activeMission.date
      : null
  const sourceZones = zonesFromExcel
    ? excelSnapDate
      ? zonesForExcelSnapshot(zones, excelVillas, excelSnapDate)
      : zones
    : zones
  const scaled = sourceZones.map((z) => {
    if (zonesFromExcel) return z
    let s = scaleZoneForMission(z, factor)
    if (whatIfActive && z.id === 'zone_a') {
      s = {
        ...s,
        overallProgress: Math.min(100, s.overallProgress + 4),
        scheduleStatus: s.scheduleStatus === 'behind' ? 'on_track' : s.scheduleStatus,
      }
    }
    if (whatIfActive && z.id === 'zone_b') {
      s = { ...s, overallProgress: Math.max(0, s.overallProgress - 2) }
    }
    return s
  })

  const selectFootprint = useAppStore((s) => s.selectFootprint)
  const openUnitOnProgress = useAppStore((s) => s.openUnitOnProgress)
  const openZone = (id: string) => {
    void selectZone(id)
    selectFootprint(id)
    setWorkspaceTab('progress')
  }

  const [statusFilter, setStatusFilter] = useState<ScheduleStatus | null>(null)
  const villaRows = useMemo(() => {
    if (!zonesFromExcel || !excelVillas.length) return []
    return excelVillas
      .filter(
        (v) =>
          v.section &&
          v.wing &&
          !/overall\s*site/i.test(v.section) &&
          (v.unitKind ?? 'villa') === 'villa',
      )
      .map((v) => {
        const actualPct = excelSnapDate ? villaPctForExcelSnapshot(v, excelSnapDate) : v.actualPct
        const row = { ...v, actualPct }
        return { ...row, scheduleStatus: villaScheduleStatus(row) }
      })
  }, [zonesFromExcel, excelVillas, excelSnapDate])
  const filteredVillas = statusFilter
    ? villaRows.filter((v) => v.scheduleStatus === statusFilter)
    : []

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ScheduleLegend
          active={statusFilter}
          onSelect={
            villaRows.length
              ? (id) => setStatusFilter((cur) => (cur === id ? null : id))
              : undefined
          }
        />
        {statusFilter ? (
          <button
            type="button"
            className="text-[10px] font-semibold text-slate-500 hover:text-slate-800"
            onClick={() => setStatusFilter(null)}
          >
            Show zones
          </button>
        ) : null}
      </div>
      {excelLoadError ? (
        <p className="text-[11px] font-medium text-rose-600">{excelLoadError}</p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {statusFilter
          ? filteredVillas.map((v, i) => {
              const zone = scaled.find(
                (z) => z.name.toLowerCase() === v.section.toLowerCase(),
              )
              return (
                <motion.button
                  key={`${v.section}-${v.wing}`}
                  type="button"
                  onClick={() => {
                    if (zone) void selectZone(zone.id)
                    void openUnitOnProgress(v.wing)
                  }}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(0.02 * i, 0.3) }}
                  data-status={v.scheduleStatus}
                  title="Open this villa's zone"
                  className="zone-card zone-card--compact"
                  style={{ ['--card-accent' as string]: zone?.color ?? '#64748b' }}
                >
                  <div className="zone-card__rest">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[#0f172a]">
                        {v.wing}
                        <span className="text-[#94a3b8]"> · </span>
                        {v.section}
                      </span>
                      <span className="font-display text-lg font-extrabold tabular-nums text-[#0f172a]">
                        {formatProgressPct(v.actualPct)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          'rounded-md px-1.5 py-0.5 text-[9px] font-bold tracking-wide uppercase',
                          v.scheduleStatus === 'completed' && 'bg-green-50 text-green-700',
                          v.scheduleStatus === 'on_track' && 'bg-blue-50 text-blue-700',
                          v.scheduleStatus === 'ahead' && 'bg-teal-50 text-teal-700',
                          v.scheduleStatus === 'behind' && 'bg-red-50 text-red-700',
                          v.scheduleStatus === 'not_started' && 'bg-slate-50 text-slate-500',
                        )}
                      >
                        {statusLabel(v.scheduleStatus)}
                      </span>
                      <span className="text-[10px] font-medium text-[#94a3b8]">
                        {v.milestone || 'Villa'}
                      </span>
                    </div>
                    <p className="zone-card__hint">
                      {v.remark?.trim() || 'Click to open villa progress'}
                    </p>
                  </div>
                </motion.button>
              )
            })
          : null}
        {statusFilter && filteredVillas.length === 0 ? (
          <p className="col-span-full py-6 text-center text-sm text-slate-500">
            No villas in {statusLabel(statusFilter).toLowerCase()} for this date.
          </p>
        ) : null}
        {!statusFilter
          ? scaled.map((zone, i) => {
          const active = zone.id === selectedZoneId
          const pulse = pulseCriticalPath && zone.scheduleStatus === 'behind'
          const summary = zoneWorkSummary(zone, workRemarks[zoneRemarkKey(zone.id)])
          return (
            <motion.button
              key={zone.id}
              type="button"
              onClick={() => openZone(zone.id)}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.04 * i }}
              data-status={zone.scheduleStatus}
              title="Open floor-wise progress for this zone"
              className={cn('zone-card zone-card--compact', active && 'is-active', pulse && 'zone-card--pulse')}
              style={{ ['--card-accent' as string]: zone.color }}
            >
              <div className="zone-card__rest">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-display text-sm font-bold text-[#0f172a]">
                    <span style={{ color: zone.color }}>{zone.code}</span>
                    <span className="text-[#94a3b8]"> · </span>
                    {zone.name}
                  </span>
                  <span className="font-display text-lg font-extrabold tabular-nums text-[#0f172a]">
                    {formatProgressPct(zone.overallProgress)}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 text-[9px] font-bold tracking-wide uppercase',
                      zone.scheduleStatus === 'completed' && 'bg-green-50 text-green-700',
                      zone.scheduleStatus === 'on_track' && 'bg-blue-50 text-blue-700',
                      zone.scheduleStatus === 'ahead' && 'bg-emerald-50 text-emerald-700',
                      zone.scheduleStatus === 'behind' && 'bg-red-50 text-red-700',
                      zone.scheduleStatus === 'not_started' && 'bg-slate-50 text-slate-500',
                    )}
                  >
                    {statusLabel(zone.scheduleStatus)}
                  </span>
                  <span className="text-[10px] font-medium text-[#94a3b8]">
                    {zone.floorsPlanned > 0
                      ? `G+${zone.floorsPlanned}`
                      : 'Open works'}
                  </span>
                </div>
                <p className="zone-card__hint">Hover for condition · click for floors</p>
              </div>

              <div className="zone-card__hover" aria-hidden>
                <p className="zone-card__hover-label">Work condition</p>
                <p className="zone-card__hover-summary">{summary}</p>
              </div>
            </motion.button>
          )
        })
          : null}
      </div>
    </div>
  )
}
