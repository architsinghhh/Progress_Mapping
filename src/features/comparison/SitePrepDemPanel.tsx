import { useEffect, useMemo, useState } from 'react'
import { Mountain } from 'lucide-react'
import { Panel } from '@/shared/ui/Panel'
import { useAppStore } from '@/store/appStore'
import { cn } from '@/shared/lib/utils'
import {
  demUrlForMission,
  surveyDemsForProject,
  type SurveyDem,
} from '@/features/comparison/demSource'
import { modelStageForMission } from '@/entities/constructionStages'
import {
  OrthoAspectFrame,
  OrthoStill,
  useImageAspect,
} from '@/features/comparison/OrthoStillPair'

/** Site Preparation — DEM elevation still with date picker + PPM-style fit/zoom. */
export function SitePrepDemPanel() {
  const project = useAppStore((s) => s.project)
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const zone = useAppStore((s) => s.zones.find((z) => z.id === s.selectedZoneId))
  const hasCapture = Boolean(project?.hasSiteCapture)
  const dems = useMemo(() => surveyDemsForProject(project?.id), [project?.id])
  const surveyDems = dems.length > 0

  const mission = missions[activeMissionIndex]
  const currentStage = modelStageForMission(activeMissionIndex)

  const missionMatchedUrl = useMemo(
    () =>
      surveyDems || hasCapture
        ? demUrlForMission({
            projectId: project?.id,
            missionDate: mission?.date,
            missionIndex: activeMissionIndex,
            modelStageId: currentStage,
          })
        : null,
    [surveyDems, hasCapture, project?.id, mission?.date, activeMissionIndex, currentStage],
  )

  const defaultDemId = useMemo(() => {
    if (!dems.length) return ''
    const match = dems.find((d) => d.url === missionMatchedUrl)
    return (match ?? dems[dems.length - 1])!.id
  }, [dems, missionMatchedUrl])

  const [selectedId, setSelectedId] = useState(defaultDemId)

  useEffect(() => {
    setSelectedId(defaultDemId)
  }, [defaultDemId, project?.id])

  const selected: SurveyDem | undefined =
    dems.find((d) => d.id === selectedId) ?? dems[dems.length - 1]

  const demSrc = selected?.url ?? missionMatchedUrl
  const demLabel = selected?.label ?? mission?.label ?? 'Survey'
  const aspect = useImageAspect(demSrc)

  return (
    <Panel
      title="Digital elevation model"
      accent="blue"
      action={
        dems.length > 0 ? (
          <label className="inline-flex items-center gap-2 text-[10px] font-semibold text-slate-500">
            <span className="uppercase tracking-wide text-slate-400">Survey date</span>
            <select
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 outline-none focus:border-sky-400"
              value={selected?.id ?? ''}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {dems.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="text-[10px] font-semibold text-slate-500">
            {mission?.label ?? 'Survey'} · site prep
          </span>
        )
      }
      className="h-full"
      bodyClassName="flex flex-col gap-3 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div>
          <span className="font-display font-bold text-slate-800">{zone?.name ?? 'Site-wide'}</span>
          <span className="mx-1.5">·</span>
          <span>Elevation surface from survey</span>
        </div>
        <div className="font-medium text-slate-600">{demLabel}</div>
      </div>

      {demSrc ? (
        <div className="siteprep-dem-fit" data-lenis-prevent>
          <OrthoAspectFrame aspect={aspect} className="compare-frame--static rounded-xl">
            <OrthoStill
              src={demSrc}
              label={demLabel}
              objectFit="contain"
              showReset
              className="bg-[#0f172a]"
            />
          </OrthoAspectFrame>
        </div>
      ) : (
        <div className="siteprep-dem">
          <DemEmpty hasCapture={hasCapture || surveyDems} />
        </div>
      )}
    </Panel>
  )
}

function DemEmpty({ hasCapture }: { hasCapture: boolean }) {
  return (
    <div className={cn('siteprep-dem__empty')}>
      <Mountain className="size-5 opacity-50" />
      <p>{hasCapture ? 'No elevation for this survey date' : 'No elevation available for this site'}</p>
    </div>
  )
}
