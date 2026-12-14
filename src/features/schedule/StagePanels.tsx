import { Panel } from '@/shared/ui/Panel'
import { CONSTRUCTION_STAGES } from '@/entities/constructionStages'
import { cn, SCHEDULE_COLORS, scheduleStatusFromProgress } from '@/shared/lib/utils'
import type { ScheduleStatus } from '@/entities/types'
import { useAppStore } from '@/store/appStore'
import { SAGE_GANTT_META, SAGE_GANTT_ROWS } from '@/services/mocks/sageGantt'
import { ScheduleLegend } from '@/shared/ui/ScheduleLegend'

function demoGanttStatus(start: number, end: number, currentStage: number): ScheduleStatus {
  if (end < currentStage) return 'completed'
  if (start > currentStage) return 'not_started'
  if (currentStage === end && start < currentStage) return 'ahead'
  if (currentStage > start + 1 && end >= currentStage) return 'behind'
  return 'on_track'
}

const COMP_LABEL: Record<string, string> = {
  residential: 'Residential',
  commercial: 'Commercial',
  open_spaces: 'Open Spaces',
  amenities: 'Amenities',
  club_house: 'Club House',
}

const MALL_GANTT = [
  { id: 'retail', label: 'Retail / Hyper', start: 1, end: 5 },
  { id: 'atrium', label: 'Atrium F&B', start: 2, end: 5 },
  { id: 'cinema', label: 'IMAX / Cinema', start: 3, end: 6 },
  { id: 'park', label: 'Basement park', start: 1, end: 4 },
  { id: 'fun', label: 'Rooftop Fun', start: 5, end: 6 },
]

const SOCIETY_GANTT = [
  { id: 'wa', label: 'Wing A', start: 1, end: 6 },
  { id: 'wb', label: 'Wing B', start: 1, end: 6 },
  { id: 'club', label: 'Club / Lagoon', start: 3, end: 5 },
  { id: 'ev', label: 'EV Podium', start: 4, end: 6 },
]

const TOWNSHIP_GANTT = [
  { id: 'res', label: 'Residential', start: 1, end: 6 },
  { id: 'com', label: 'Commercial', start: 3, end: 4 },
  { id: 'open', label: 'Open Spaces', start: 5, end: 6 },
  { id: 'amn', label: 'Amenities', start: 5, end: 6 },
  { id: 'club', label: 'Club House', start: 5, end: 6 },
]

function SageStageMatrix() {
  return (
    <Panel
      title="Stage matrix · Sage packages"
      accent="indigo"
      action={
        <span className="text-[10px] font-medium text-slate-400">
          From construction Gantt Excel · overall ~{SAGE_GANTT_META.overallProgress}%
        </span>
      }
      bodyClassName="overflow-auto p-0"
    >
      <table className="w-full min-w-[640px] border-collapse text-left text-[11px]">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/90 text-[10px] font-bold tracking-wide text-slate-500 uppercase">
            <th className="px-3 py-2.5">Package</th>
            <th className="px-3 py-2.5">Window</th>
            <th className="px-3 py-2.5">Actual %</th>
            <th className="px-3 py-2.5">Status</th>
          </tr>
        </thead>
        <tbody>
          {SAGE_GANTT_ROWS.map((row) => {
            const status =
              row.progress >= 95
                ? 'Completed'
                : row.progress >= 50
                  ? 'In progress'
                  : row.progress > 0
                    ? 'Early / lagging'
                    : 'Not started'
            return (
              <tr key={row.id} className="border-b border-slate-100 align-top">
                <td className="px-3 py-2.5 font-display text-xs font-bold text-slate-800">
                  {row.label}
                </td>
                <td className="px-3 py-2.5 tabular-nums text-slate-600">
                  {row.startIso} → {row.endIso}
                </td>
                <td className="px-3 py-2.5 font-semibold tabular-nums text-slate-800">
                  {row.progress}%
                </td>
                <td
                  className={cn(
                    'px-3 py-2.5 font-semibold',
                    row.progress >= 95
                      ? 'text-emerald-700'
                      : row.progress >= 50
                        ? 'text-sky-700'
                        : 'text-amber-800',
                  )}
                >
                  {status}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Panel>
  )
}

export function StageMatrixPanel() {
  const project = useAppStore((s) => s.project)
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const currentStage = missions[activeMissionIndex]?.constructionStage ?? 6

  if (project?.id === 'prj_sage_repose') {
    return <SageStageMatrix />
  }

  if (project?.type === 'mall') {
    return (
      <Panel
        title="Stage matrix · Mall packages"
        accent="indigo"
        action={
          <span className="text-[10px] font-medium text-slate-400">
            Demo packages · survey index {activeMissionIndex + 1}/{missions.length}
          </span>
        }
        bodyClassName="overflow-auto p-0"
      >
        <table className="w-full min-w-[640px] border-collapse text-left text-[11px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 text-[10px] font-bold tracking-wide text-slate-500 uppercase">
              <th className="px-3 py-2.5">Package</th>
              <th className="px-3 py-2.5">Status story</th>
              <th className="px-3 py-2.5">Wild card</th>
            </tr>
          </thead>
          <tbody>
            {[
              ['Hypermarket', 'Shell handed to tenant', 'Showcase zone — actually done'],
              ['Atrium spiral', 'Steel closed · glass packing', 'Heritage Koi Court (accidental)'],
              ['IMAX wing', 'Screen wall redo mid-flight', '11° off plumb — night crews'],
              ['Triple basement', 'Dewatering stable', 'B3 monsoon lake episode'],
              ['Rooftop Fun Zone', '18% · gravel moonscape', 'Ferris-lite foundations = sketch'],
            ].map(([pkg, status, wild]) => (
              <tr key={pkg} className="border-b border-slate-100 align-top">
                <td className="px-3 py-2.5 font-display text-xs font-bold text-slate-800">{pkg}</td>
                <td className="px-3 py-2.5 text-slate-600">{status}</td>
                <td className="px-3 py-2.5 font-semibold text-amber-800">{wild}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    )
  }

  if (project?.type === 'society') {
    return (
      <Panel
        title="Stage matrix · Society towers"
        accent="indigo"
        action={
          <span className="text-[10px] font-medium text-slate-400">
            Demo towers · survey index {activeMissionIndex + 1}/{missions.length}
          </span>
        }
        bodyClassName="overflow-auto p-0"
      >
        <table className="w-full min-w-[640px] border-collapse text-left text-[11px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 text-[10px] font-bold tracking-wide text-slate-500 uppercase">
              <th className="px-3 py-2.5">Block</th>
              <th className="px-3 py-2.5">Status story</th>
              <th className="px-3 py-2.5">Wild card</th>
            </tr>
          </thead>
          <tbody>
            {[
              ['Tower North', '~49% · L6 slabs', 'Monsoon catch-up running'],
              ['Tower South', '~22% · pad rebuild', 'Crane pad sank ~40 cm'],
              ['Club & Lagoon', 'On track shell', 'Pink infinity pool forms'],
              ['Podium EV Forest', '14% · almost bare', 'OC wants +47 EV points'],
            ].map(([pkg, status, wild]) => (
              <tr key={pkg} className="border-b border-slate-100 align-top">
                <td className="px-3 py-2.5 font-display text-xs font-bold text-slate-800">{pkg}</td>
                <td className="px-3 py-2.5 text-slate-600">{status}</td>
                <td className="px-3 py-2.5 font-semibold text-emerald-800">{wild}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    )
  }

  return (
    <Panel
      title="Stage matrix · Township components"
      accent="indigo"
      action={
        <span className="text-[10px] font-medium text-slate-400">
          Doc Stages 1–6 · survey at Stage {currentStage}
        </span>
      }
      bodyClassName="overflow-auto p-0"
    >
      <table className="w-full min-w-[640px] border-collapse text-left text-[11px]">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/90 text-[10px] font-bold tracking-wide text-slate-500 uppercase">
            <th className="px-3 py-2.5">Stage</th>
            <th className="px-3 py-2.5">Residential</th>
            <th className="px-3 py-2.5">Commercial</th>
            <th className="px-3 py-2.5">Open / Amenities / Club</th>
            <th className="px-3 py-2.5">Key milestone</th>
          </tr>
        </thead>
        <tbody>
          {CONSTRUCTION_STAGES.map((s) => {
            const active = s.id === currentStage
            const done = s.id < currentStage
            return (
              <tr
                key={s.id}
                className={cn(
                  'border-b border-slate-100 align-top',
                  active && 'bg-sky-50/80',
                  done && 'bg-emerald-50/40',
                )}
              >
                <td className="px-3 py-2.5">
                  <div className="font-display text-xs font-bold text-slate-800">
                    {s.shortLabel}
                  </div>
                  <div className="mt-0.5 text-[10px] font-medium text-slate-500">{s.label}</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {s.primaryComponents.map((c) => (
                      <span
                        key={c}
                        className="rounded bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-500 ring-1 ring-slate-200"
                      >
                        {COMP_LABEL[c]}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-slate-600">{s.residentialMilestone}</td>
                <td className="px-3 py-2.5 text-slate-600">{s.commercialMilestone}</td>
                <td className="px-3 py-2.5 text-slate-600">{s.amenityMilestone}</td>
                <td className="px-3 py-2.5 font-semibold text-slate-800">{s.keyMilestone}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="border-t border-slate-100 px-3 py-2 text-[10px] leading-relaxed text-slate-500">
        {CONSTRUCTION_STAGES.find((s) => s.id === currentStage)?.droneObjective}
      </p>
    </Panel>
  )
}

function SageGanttPanel() {
  return (
    <Panel
      title="Schedule · Sage construction Gantt"
      accent="gold"
      action={
        <span className="text-[10px] font-medium text-slate-400">
          {SAGE_GANTT_META.asOfLabel} · overall ~{SAGE_GANTT_META.overallProgress}%
        </span>
      }
      bodyClassName="flex max-h-[420px] flex-col gap-2 overflow-auto p-3"
    >
      <div className="gantt-year-rail mb-1">
        <div className="gantt-year-rail__spacer" aria-hidden />
        <div className="gantt-year-rail__track">
          {SAGE_GANTT_META.yearMarks.map((m) => (
            <span
              key={m.label}
              className="gantt-year-rail__mark"
              style={{ left: `${m.pct}%` }}
            >
              {m.label}
            </span>
          ))}
        </div>
      </div>
      {SAGE_GANTT_ROWS.map((row) => {
        const status = scheduleStatusFromProgress(row.progress, row.startIso, row.endIso)
        const color = SCHEDULE_COLORS[status]
        return (
          <div key={row.id} className="gantt-row flex items-center gap-2">
            <div
              className="gantt-row__label w-[8.25rem] shrink-0 truncate text-[11px] font-semibold text-slate-700"
              title={row.label}
            >
              {row.label}
            </div>
            <div className="relative h-7 min-w-0 flex-1 rounded-md bg-slate-100/80">
              <div
                className="absolute top-1 bottom-1 overflow-hidden rounded-md"
                style={{
                  left: `${row.startPct}%`,
                  width: `${row.widthPct}%`,
                  background: `linear-gradient(90deg, ${color}, ${color}99)`,
                }}
                title={`${row.startIso} → ${row.endIso} · ${row.progress}% · ${status}`}
              >
                <div
                  className="h-full bg-white/35"
                  style={{ width: `${Math.min(100, row.progress)}%` }}
                />
              </div>
              <span className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-[9px] font-bold tabular-nums text-slate-600">
                {row.progress}%
              </span>
            </div>
          </div>
        )
      })}
      <ScheduleLegend className="pt-1" />
      <p className="pt-1 text-[10px] leading-relaxed text-slate-500">
        Timeline {SAGE_GANTT_META.projectStart} → {SAGE_GANTT_META.projectEnd}. Bar colour =
        schedule status (red / orange / green / blue); lighter fill ≈ actual % from Excel.
      </p>
    </Panel>
  )
}

/** Simple component Gantt across stages (demo sites) or Sage Excel Gantt. */
export function StageGanttPanel() {
  const project = useAppStore((s) => s.project)

  if (project?.id === 'prj_sage_repose') {
    return <SageGanttPanel />
  }

  const rows =
    project?.type === 'mall'
      ? MALL_GANTT
      : project?.type === 'society'
        ? SOCIETY_GANTT
        : TOWNSHIP_GANTT
  const colCount = 6
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const currentStage =
    missions[activeMissionIndex]?.constructionStage ?? Math.min(6, activeMissionIndex + 1)

  return (
    <Panel
      title={
        project?.type === 'mall'
          ? 'Schedule · Mall Gantt'
          : project?.type === 'society'
            ? 'Schedule · Society Gantt'
            : 'Schedule · Component Gantt'
      }
      accent="gold"
      action={<span className="text-[10px] font-medium text-slate-400">Illustrative bars</span>}
      bodyClassName="flex flex-col gap-3 p-3"
    >
      <div
        className="grid gap-1 px-[7.5rem] text-center text-[9px] font-bold tracking-wide text-slate-400 uppercase"
        style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: colCount }, (_, i) => (
          <span key={i} className={cn(i + 1 === currentStage && 'text-sky-600')}>
            S{i + 1}
          </span>
        ))}
      </div>
      {rows.map((row) => {
        const status = demoGanttStatus(row.start, row.end, currentStage)
        const color = SCHEDULE_COLORS[status]
        return (
          <div key={row.id} className="flex items-center gap-2">
            <div className="w-[7rem] shrink-0 truncate text-[11px] font-semibold text-slate-700">
              {row.label}
            </div>
            <div className="relative h-7 flex-1 rounded-md bg-slate-100/80">
              <div
                className="absolute top-1 bottom-1 rounded-md opacity-90"
                style={{
                  left: `${((row.start - 1) / colCount) * 100}%`,
                  width: `${((row.end - row.start + 1) / colCount) * 100}%`,
                  background: `linear-gradient(90deg, ${color}, ${color}cc)`,
                }}
                title={status}
              />
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-sky-500"
                style={{ left: `${((currentStage - 0.5) / colCount) * 100}%` }}
                title={`Survey Stage ${currentStage}`}
              />
            </div>
          </div>
        )
      })}
      <ScheduleLegend className="pt-1" />
    </Panel>
  )
}
