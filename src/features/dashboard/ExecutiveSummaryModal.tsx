import { AnimatePresence, motion } from 'framer-motion'
import { Printer, X } from 'lucide-react'
import { useMemo } from 'react'
import { useAppStore } from '@/store/appStore'
import { formatDate, formatProgressPct, statusLabel, cn } from '@/shared/lib/utils'
import { missionFactor, scaleZoneForMission } from '@/shared/lib/missionScale'
import {
  isVillaBehindSchedule,
  isVillaCompleted,
  isVillaDelayed,
} from '@/services/excel/villaStatus'
import { useOverlayScrollLock } from '@/shared/lib/useOverlayScrollLock'

export function ExecutiveSummaryModal() {
  const open = useAppStore((s) => s.summaryOpen)
  const setSummaryOpen = useAppStore((s) => s.setSummaryOpen)
  useOverlayScrollLock(open)
  const project = useAppStore((s) => s.project)
  const zones = useAppStore((s) => s.zones)
  const insights = useAppStore((s) => s.insights)
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const whatIfActive = useAppStore((s) => s.whatIfActive)
  const zonesFromExcel = useAppStore((s) => s.zonesFromExcel)
  const excelVillas = useAppStore((s) => s.excelVillas)

  const factor = missionFactor(activeMissionIndex, missions.length)
  const mission = missions[activeMissionIndex]
  const scaled = useMemo(() => {
    if (zonesFromExcel) return zones
    return zones.map((z) => scaleZoneForMission(z, factor))
  }, [zones, zonesFromExcel, factor])

  const villaStats = useMemo(() => {
    const rows = excelVillas.filter(
      (v) => v.wing && !/overall\s*site/i.test(v.section) && (v.unitKind ?? 'villa') === 'villa',
    )
    const behind = rows.filter((v) => isVillaBehindSchedule(v))
    const delayed = rows.filter((v) => isVillaDelayed(v))
    const completed = rows.filter((v) => isVillaCompleted(v))
    const notStarted = rows.filter(
      (v) => /not\s*started/i.test(v.status) || (v.actualPct <= 0 && !isVillaCompleted(v)),
    )
    const avg = rows.length
      ? Math.round((rows.reduce((s, v) => s + v.actualPct, 0) / rows.length) * 10) / 10
      : scaled.length
        ? Math.round(
            (scaled.reduce((s, z) => s + z.overallProgress, 0) / scaled.length) * 10,
          ) / 10
        : 0
    return {
      total: rows.length,
      behind: behind.length,
      delayed: delayed.length,
      completed: completed.length,
      notStarted: notStarted.length,
      avg,
      behindSample: behind.slice(0, 8),
    }
  }, [excelVillas, scaled])

  const behindZones = scaled.filter((z) => z.scheduleStatus === 'behind')
  const siteAvg = zonesFromExcel
    ? villaStats.avg
    : scaled.length
      ? Math.round(
          (scaled.reduce((s, z) => s + z.overallProgress, 0) / scaled.length) * 10,
        ) / 10
      : 0

  const printedOn = formatDate(new Date().toISOString().slice(0, 10))

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.button
            type="button"
            aria-label="Close summary"
            className="exec-summary-backdrop fixed inset-0 z-[70] bg-slate-900/45 backdrop-blur-[2px] print:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSummaryOpen(false)}
          />
          <motion.aside
            role="dialog"
            aria-modal
            aria-labelledby="exec-summary-title"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12 }}
            className="exec-summary fixed inset-3 z-[80] mx-auto flex max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:inset-y-6"
          >
            <header className="exec-summary__header">
              <div>
                <p className="exec-summary__eyebrow">Ajnhawk · Progress Intelligence</p>
                <h2 id="exec-summary-title" className="exec-summary__title">
                  Executive Summary
                </h2>
              </div>
              <div className="exec-summary__toolbar print:hidden">
                <button
                  type="button"
                  className="layer-chip inline-flex items-center gap-1.5"
                  onClick={() => window.print()}
                >
                  <Printer className="size-3.5" />
                  Print / PDF
                </button>
                <button
                  type="button"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  onClick={() => setSummaryOpen(false)}
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              </div>
            </header>

            <div className="exec-summary__body scrollbar-thin" data-lenis-prevent>
              <section className="exec-summary__cover">
                <div className="exec-summary__cover-top">
                  <div>
                    <p className="exec-summary__doc-label">Project briefing</p>
                    <h3 className="exec-summary__project">{project?.name ?? 'Project'}</h3>
                  </div>
                  <div className="exec-summary__printed">
                    <span>Printed</span>
                    <strong>{printedOn}</strong>
                  </div>
                </div>
                <dl className="exec-summary__meta">
                  <div>
                    <dt>Location</dt>
                    <dd>{project?.location ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Site area</dt>
                    <dd>
                      {project?.totalAreaAcres != null ? `${project.totalAreaAcres} acres` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Target completion</dt>
                    <dd>{project ? formatDate(project.targetDate) : '—'}</dd>
                  </div>
                  <div>
                    <dt>Snapshot</dt>
                    <dd>
                      {mission?.label ?? '—'}
                      {mission ? ` · ${formatDate(mission.date)}` : ''}
                      {whatIfActive ? ' · What-if active' : ''}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="exec-summary__block">
                <h4 className="exec-summary__section-title">1 · Key figures</h4>
                <div className="exec-summary__kpis">
                  <div className="exec-summary__kpi">
                    <span className="exec-summary__kpi-label">Overall progress</span>
                    <strong className="exec-summary__kpi-value">{formatProgressPct(siteAvg)}</strong>
                  </div>
                  {zonesFromExcel ? (
                    <>
                      <div className="exec-summary__kpi">
                        <span className="exec-summary__kpi-label">Behind schedule</span>
                        <strong className="exec-summary__kpi-value exec-summary__kpi-value--warn">
                          {villaStats.behind}
                        </strong>
                        <span className="exec-summary__kpi-note">of {villaStats.total} villas</span>
                      </div>
                      <div className="exec-summary__kpi">
                        <span className="exec-summary__kpi-label">Delayed (flagged)</span>
                        <strong className="exec-summary__kpi-value">{villaStats.delayed}</strong>
                        <span className="exec-summary__kpi-note">Workbook Delayed status</span>
                      </div>
                      <div className="exec-summary__kpi">
                        <span className="exec-summary__kpi-label">Completed</span>
                        <strong className="exec-summary__kpi-value exec-summary__kpi-value--ok">
                          {villaStats.completed}
                        </strong>
                        <span className="exec-summary__kpi-note">
                          {villaStats.notStarted} not started
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="exec-summary__kpi">
                      <span className="exec-summary__kpi-label">Zones behind</span>
                      <strong className="exec-summary__kpi-value exec-summary__kpi-value--warn">
                        {behindZones.length}
                      </strong>
                      <span className="exec-summary__kpi-note">of {scaled.length} zones</span>
                    </div>
                  )}
                </div>
              </section>

              <section className="exec-summary__block">
                <h4 className="exec-summary__section-title">2 · Schedule attention</h4>
                {zonesFromExcel ? (
                  villaStats.behind === 0 ? (
                    <p className="exec-summary__empty">
                      No villas are behind the programme in this snapshot.
                    </p>
                  ) : (
                    <ul className="exec-summary__list">
                      {villaStats.behindSample.map((v) => (
                        <li key={`${v.section}-${v.wing}`}>
                          <span className="exec-summary__list-primary">
                            {v.wing}
                            <span className="exec-summary__list-muted"> · {v.section}</span>
                          </span>
                          <span className="exec-summary__list-secondary">
                            {formatProgressPct(v.actualPct)} · {v.milestone || v.status}
                          </span>
                        </li>
                      ))}
                      {villaStats.behind > villaStats.behindSample.length ? (
                        <li className="exec-summary__list-more">
                          +{villaStats.behind - villaStats.behindSample.length} more villas behind
                          schedule
                        </li>
                      ) : null}
                    </ul>
                  )
                ) : behindZones.length === 0 ? (
                  <p className="exec-summary__empty">All zones are on schedule in this snapshot.</p>
                ) : (
                  <ul className="exec-summary__list">
                    {behindZones.map((z) => (
                      <li key={z.id}>
                        <span className="exec-summary__list-primary">
                          {z.code} · {z.name}
                        </span>
                        <span className="exec-summary__list-secondary">
                          {formatProgressPct(z.overallProgress)}
                          {z.remark ? ` · ${z.remark}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="exec-summary__block exec-summary__block--table">
                <h4 className="exec-summary__section-title">3 · Zone performance</h4>
                <div className="exec-summary__table-wrap">
                  <table className="exec-summary__table">
                    <thead>
                      <tr>
                        <th>Zone</th>
                        <th>Progress</th>
                        <th>Status</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scaled.map((z) => (
                        <tr key={z.id}>
                          <td>
                            <span className="font-semibold text-slate-800">
                              {z.code} · {z.name}
                            </span>
                          </td>
                          <td>{formatProgressPct(z.overallProgress)}</td>
                          <td>
                            <span
                              className={cn(
                                'exec-summary__status',
                                z.scheduleStatus === 'behind' && 'is-behind',
                                z.scheduleStatus === 'completed' && 'is-done',
                              )}
                            >
                              {statusLabel(z.scheduleStatus)}
                            </span>
                          </td>
                          <td className="exec-summary__notes">{z.remark?.trim() || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {insights.length > 0 ? (
                <section className="exec-summary__block">
                  <h4 className="exec-summary__section-title">4 · Observations</h4>
                  <ol className="exec-summary__observations">
                    {insights.slice(0, 4).map((i) => (
                      <li key={i.id}>
                        <p className="exec-summary__obs-title">{i.title}</p>
                        <p className="exec-summary__obs-body">{i.body}</p>
                        {i.action ? (
                          <p className="exec-summary__obs-action">Recommended: {i.action}</p>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}

              <footer className="exec-summary__footer">
                Prepared from the active project workbook and linked survey stills. Figures refresh
                when the Analysis sheet or mission snapshot changes.
              </footer>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
