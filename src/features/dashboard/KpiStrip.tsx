import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, AlertTriangle, CalendarClock, X } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { missionFactor, scaleZoneForMission } from '@/shared/lib/missionScale'
import { cn, formatProgressPct } from '@/shared/lib/utils'
import {
  isExcelStatusSnapshotMission,
  villaPctForExcelSnapshot,
  zonesForExcelSnapshot,
} from '@/services/excel/excelSnapshots'
import { SiteProgressBreakdown } from '@/features/dashboard/SiteProgressBreakdown'
import { isVillaBehindSchedule, isVillaDelayed } from '@/services/excel/villaStatus'

type OpenPanel = 'progress' | 'behind' | 'variance' | null

export function KpiStrip() {
  const project = useAppStore((s) => s.project)
  const zones = useAppStore((s) => s.zones)
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const forecasts = useAppStore((s) => s.forecasts)
  const whatIfActive = useAppStore((s) => s.whatIfActive)
  const toggleWhatIf = useAppStore((s) => s.toggleWhatIf)
  const selectZone = useAppStore((s) => s.selectZone)
  const selectFootprint = useAppStore((s) => s.selectFootprint)
  const setWorkspaceTab = useAppStore((s) => s.setWorkspaceTab)
  const openUnitOnProgress = useAppStore((s) => s.openUnitOnProgress)
  const openZoneProgress = (id: string) => {
    void selectZone(id)
    selectFootprint(id)
    setWorkspaceTab('progress')
  }
  const zonesFromExcel = useAppStore((s) => s.zonesFromExcel)
  const excelVillas = useAppStore((s) => s.excelVillas)
  const [openPanel, setOpenPanel] = useState<OpenPanel>(null)

  const factor = missionFactor(activeMissionIndex, missions.length)
  const mission = missions[activeMissionIndex]
  const excelSnapDate =
    zonesFromExcel && isExcelStatusSnapshotMission(mission) ? mission.date : null
  const scaled = useMemo(() => {
    if (zonesFromExcel) {
      return excelSnapDate
        ? zonesForExcelSnapshot(zones, excelVillas, excelSnapDate)
        : zones
    }
    return zones.map((z) => scaleZoneForMission(z, factor))
  }, [zones, factor, zonesFromExcel, excelVillas, excelSnapDate])
  const avg = scaled.length
    ? Math.round((scaled.reduce((s, z) => s + z.overallProgress, 0) / scaled.length) * 10) / 10
    : 0
  const behindZones = scaled.filter((z) => z.scheduleStatus === 'behind')
  const behind = behindZones.length
  const snapshotVillas = useMemo(() => {
    return excelVillas
      .filter((v) => v.wing && !/overall\s*site/i.test(v.section) && (v.unitKind ?? 'villa') === 'villa')
      .map((v) => ({
        ...v,
        actualPct: excelSnapDate ? villaPctForExcelSnapshot(v, excelSnapDate) : v.actualPct,
      }))
  }, [excelVillas, excelSnapDate])
  const behindVillaRows = useMemo(
    () =>
      snapshotVillas
        .filter((v) => isVillaBehindSchedule(v))
        .sort((a, b) => a.actualPct - b.actualPct),
    [snapshotVillas],
  )
  const delayedVillaRows = useMemo(
    () => snapshotVillas.filter((v) => isVillaDelayed(v)).sort((a, b) => a.actualPct - b.actualPct),
    [snapshotVillas],
  )
  const behindVillas = behindVillaRows.length
  const delayedVillas = delayedVillaRows.length
  const peakSlip = forecasts.reduce((m, f) => Math.max(m, f.slipDays), 0)
  const criticalSlip = forecasts
    .filter((f) => f.criticalPath)
    .reduce((m, f) => Math.max(m, f.slipDays), 0)
  const varianceDays = whatIfActive
    ? Math.max(0, Math.max(criticalSlip, peakSlip) - 3)
    : Math.max(criticalSlip, peakSlip)
  const totalAcres = project?.totalAreaAcres ?? 0
  const displayBehind = !zonesFromExcel && whatIfActive ? Math.max(0, behind - 1) : behind
  const displayAvg = !zonesFromExcel && whatIfActive ? Math.min(100, avg + 4) : avg
  const statusSnap = isExcelStatusSnapshotMission(mission)

  return (
    <div className="kpi-shell">
      <div className="kpi-row">
        <button
          type="button"
          className={cn('kpi-tile', openPanel === 'progress' && 'is-active')}
          onClick={() => setOpenPanel((p) => (p === 'progress' ? null : 'progress'))}
        >
          <span className="kpi-tile__icon kpi-tile__icon--sky">
            <Activity className="size-4" />
          </span>
          <span className="kpi-tile__body">
            <span className="kpi-tile__label">Site progress</span>
            <span className="kpi-tile__value">{formatProgressPct(displayAvg)}</span>
            <span className="kpi-tile__meta">
              {whatIfActive
                ? 'What-if +4 pts'
                : statusSnap
                  ? mission?.label ?? 'Timeline'
                  : `Survey day ${mission?.dayOffset ?? 0}`}
            </span>
          </span>
          <span className="kpi-tile__action">View breakdown</span>
        </button>

        {zonesFromExcel ? (
          <button
            type="button"
            className={cn('kpi-tile', openPanel === 'behind' && 'is-active')}
            onClick={() => setOpenPanel((p) => (p === 'behind' ? null : 'behind'))}
          >
            <span className="kpi-tile__icon kpi-tile__icon--amber">
              <AlertTriangle className="size-4" />
            </span>
            <span className="kpi-tile__body">
              <span className="kpi-tile__label">Behind schedule</span>
              <span className="kpi-tile__value">{behindVillas}</span>
              <span className={cn('kpi-tile__meta', behindVillas ? 'is-warn' : 'is-good')}>
                {behindVillas ? 'Villas behind plan' : 'No villas behind'}
              </span>
            </span>
            <span className="kpi-tile__action">Open villas</span>
          </button>
        ) : (
          <div className="kpi-tile kpi-tile--static has-tip">
            <span className="kpi-tile__icon kpi-tile__icon--amber">
              <AlertTriangle className="size-4" />
            </span>
            <span className="kpi-tile__body">
              <span className="kpi-tile__label">Behind schedule</span>
              <span className="kpi-tile__value">{displayBehind}</span>
              <span className={cn('kpi-tile__meta', displayBehind ? 'is-warn' : 'is-good')}>
                {displayBehind ? 'Hover to see zones' : 'All zones on plan'}
              </span>
            </span>

            <div className="kpi-float" role="tooltip">
              <p className="kpi-float__title">Lagging areas</p>
              {behindZones.length === 0 ? (
                <p className="kpi-float__empty">Nothing behind at this survey snapshot.</p>
              ) : (
                <ul>
                  {behindZones.map((z) => (
                    <li key={z.id}>
                      <button type="button" onClick={() => openZoneProgress(z.id)}>
                        <strong>
                          {z.code} · {z.name}
                        </strong>
                        <span>
                          {formatProgressPct(z.overallProgress)} · {z.remark || z.type}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          className={cn('kpi-tile', openPanel === 'variance' && 'is-active')}
          onClick={() => setOpenPanel((p) => (p === 'variance' ? null : 'variance'))}
        >
          <span className="kpi-tile__icon kpi-tile__icon--indigo">
            <CalendarClock className="size-4" />
          </span>
          <span className="kpi-tile__body">
            <span className="kpi-tile__label">
              {zonesFromExcel ? 'Delayed villas' : 'Schedule variance'}
            </span>
            <span className="kpi-tile__value">
              {zonesFromExcel
                ? delayedVillas
                : varianceDays === 0
                  ? '0d'
                  : `${varianceDays}d`}
            </span>
            <span
              className={cn(
                'kpi-tile__meta',
                (zonesFromExcel ? delayedVillas : varianceDays) ? 'is-warn' : 'is-good',
              )}
            >
              {zonesFromExcel
                ? delayedVillas
                  ? 'From workbook status'
                  : 'No delayed plots'
                : varianceDays === 0
                  ? 'Planned = actual'
                  : 'Net delay vs plan'}
            </span>
          </span>
          <span className="kpi-tile__action">
            {zonesFromExcel ? 'Open list' : 'Open variance'}
          </span>
        </button>
      </div>

      <AnimatePresence mode="wait">
        {openPanel === 'progress' ? (
          <motion.div
            key="progress"
            className="kpi-stage"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="kpi-stage__head">
              <div>
                <p className="kpi-stage__eyebrow">Home · Analytics</p>
                <h3>Overall progress breakdown</h3>
              </div>
              <button
                type="button"
                className="kpi-stage__close"
                aria-label="Close"
                onClick={() => setOpenPanel(null)}
              >
                <X className="size-4" />
              </button>
            </header>
              <SiteProgressBreakdown zones={scaled} totalAcres={totalAcres} />
          </motion.div>
        ) : null}

        {openPanel === 'behind' ? (
          <motion.div
            key="behind"
            className="kpi-stage"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="kpi-stage__head">
              <div>
                <p className="kpi-stage__eyebrow">Home · Schedule</p>
                <h3>Villas behind schedule</h3>
              </div>
              <button
                type="button"
                className="kpi-stage__close"
                aria-label="Close"
                onClick={() => setOpenPanel(null)}
              >
                <X className="size-4" />
              </button>
            </header>
            <div className="variance-board">
              <div className="variance-board__list">
                {behindVillaRows.length === 0 ? (
                  <p className="px-1 text-sm text-slate-500">No villas are behind on this date.</p>
                ) : (
                  behindVillaRows.map((v) => (
                    <button
                      key={`${v.section}-${v.wing}`}
                      type="button"
                      className="variance-card"
                      onClick={() => {
                        const z = scaled.find(
                          (zone) => zone.name.toLowerCase() === v.section.toLowerCase(),
                        )
                        if (z) void selectZone(z.id)
                        void openUnitOnProgress(v.wing)
                      }}
                    >
                      <div className="variance-card__top">
                        <div>
                          <p className="variance-card__zone">
                            {v.wing} · {v.section}
                          </p>
                          <p className="variance-card__phase">{v.milestone || v.status}</p>
                        </div>
                        <span className="variance-badge bad">{formatProgressPct(v.actualPct)}</span>
                      </div>
                      {v.remark ? <p className="variance-card__note">{v.remark}</p> : null}
                    </button>
                  ))
                )}
              </div>
            </div>
          </motion.div>
        ) : null}

        {openPanel === 'variance' ? (
          <motion.div
            key="variance"
            className="kpi-stage"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="kpi-stage__head">
              <div>
                <p className="kpi-stage__eyebrow">Home · Schedule</p>
                <h3>{zonesFromExcel ? 'Delayed villas' : 'Schedule variance'}</h3>
              </div>
              <button
                type="button"
                className="kpi-stage__close"
                aria-label="Close"
                onClick={() => setOpenPanel(null)}
              >
                <X className="size-4" />
              </button>
            </header>

            <div className="variance-board">
              <div className="variance-board__list">
                {zonesFromExcel ? (
                  delayedVillaRows.length === 0 ? (
                    <p className="px-1 text-sm text-slate-500">
                      No plots carry an explicit Delayed flag in the workbook.
                    </p>
                  ) : (
                    delayedVillaRows.slice(0, 12).map((v) => (
                      <button
                        key={`${v.section}-${v.wing}`}
                        type="button"
                        className="variance-card"
                        onClick={() => {
                          const z = scaled.find(
                            (zone) => zone.name.toLowerCase() === v.section.toLowerCase(),
                          )
                          if (z) void selectZone(z.id)
                          void openUnitOnProgress(v.wing)
                        }}
                      >
                        <div className="variance-card__top">
                          <div>
                            <p className="variance-card__zone">
                              {v.wing} · {v.section}
                            </p>
                            <p className="variance-card__phase">{v.milestone || v.status}</p>
                          </div>
                          <span className="variance-badge bad">{formatProgressPct(v.actualPct)}</span>
                        </div>
                        {v.remark ? <p className="variance-card__note">{v.remark}</p> : null}
                      </button>
                    ))
                  )
                ) : (
                  forecasts.map((f) => {
                      const zone = scaled.find((z) => z.id === f.zoneId)
                      const slip =
                        whatIfActive && f.zoneId === 'zone_a'
                          ? Math.max(0, f.slipDays - 3)
                          : f.slipDays
                      return (
                        <button
                          key={f.id}
                          type="button"
                          className="variance-card"
                          onClick={() => openZoneProgress(f.zoneId)}
                        >
                          <div className="variance-card__top">
                            <div>
                              <p className="variance-card__zone">
                                {zone ? `${zone.code} · ${zone.name}` : 'Zone'}
                              </p>
                              <p className="variance-card__phase">{f.phase}</p>
                            </div>
                            <span
                              className={cn(
                                'variance-badge',
                                slip === 0 ? 'good' : slip > 7 ? 'bad' : 'warn',
                              )}
                            >
                              {slip === 0 ? 'On plan' : `${slip}d late`}
                            </span>
                          </div>
                          <div className="variance-card__cols">
                            <div>
                              <span>Planned</span>
                              <strong>Day {mission?.dayOffset ?? 0}</strong>
                              <em>On target path</em>
                            </div>
                            <div>
                              <span>Actual</span>
                              <strong>{slip === 0 ? 'Matched' : `+${slip}d`}</strong>
                              <em>{slip === 0 ? 'No open slip' : f.slipRange}</em>
                            </div>
                          </div>
                          <p className="variance-card__note">{f.impact}</p>
                        </button>
                      )
                    })
                )}
              </div>

              {!zonesFromExcel ? (
                <div className={cn('whatif-panel', whatIfActive && 'is-on')}>
                  <div className="whatif-panel__top">
                    <div>
                      <p className="whatif-panel__kicker">What-if simulator</p>
                      <h4>{whatIfActive ? 'Crew shift active' : 'Protect critical path'}</h4>
                    </div>
                    <button
                      type="button"
                      className={cn('whatif-switch', whatIfActive && 'is-on')}
                      onClick={toggleWhatIf}
                      aria-pressed={whatIfActive}
                      aria-label={whatIfActive ? 'Turn what-if off' : 'Turn what-if on'}
                    >
                      <span className="whatif-switch__track">
                        <span className="whatif-switch__knob" />
                      </span>
                      <span className="whatif-switch__label">
                        {whatIfActive ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                  <p>
                    {whatIfActive
                      ? 'Moving 20 workers from buffer zones into the critical package — variance −3 days in this model.'
                      : 'Simulate shifting 20 workers from a buffer package onto the critical path and preview the variance change.'}
                  </p>
                </div>
              ) : (
                <p className="px-1 text-[11px] leading-relaxed text-slate-500">
                  Delay list comes from the Villa Analysis schedule status column — not a
                  modelled day-slip forecast.
                </p>
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
