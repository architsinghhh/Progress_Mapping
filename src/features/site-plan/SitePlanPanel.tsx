import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Panel } from '@/shared/ui/Panel'
import { useAppStore } from '@/store/appStore'
import { cn, formatProgressPct, SCHEDULE_COLORS } from '@/shared/lib/utils'
import { missionFactor, scaleZoneForMission } from '@/shared/lib/missionScale'
import {
  isExcelStatusSnapshotMission,
  villaPctForExcelSnapshot,
  zonesForExcelSnapshot,
} from '@/services/excel/excelSnapshots'
import { Maximize2, PenLine, X } from 'lucide-react'
import { OrthoZoneMap, type OrthoZoneLayer } from '@/features/site-plan/OrthoZoneMap'
import { SitePlan3DZoneView } from '@/features/site-plan/SitePlan3DZoneView'
import { MockSitePlanMap } from '@/features/site-plan/MockSitePlanMap'
import {
  localGlbAssetDate,
  localGlbAssetForDate,
  localGlbAssetsForProject,
  missionIndexForDate,
} from '@/features/model3d/modelSource'
import { UnitJumpLinks } from '@/features/progress/UnitJumpLinks'
import {
  hasSurveyOrthos,
  latestOrthoUrl,
  orthoUrlForMissionDate,
} from '@/features/comparison/orthoSource'
import { modelStageForMission } from '@/entities/constructionStages'
import { StatusBadge } from '@/shared/ui/StatusBadge'
import {
  getActiveFootprints,
  hasTracedFootprints,
  readyChunks,
  isFootprintReady,
  type ZoneFootprint,
} from '@/features/site-plan/zoneFootprints'
import { ZoneTraceEditor } from '@/features/site-plan/ZoneTraceEditor'
import { VillaTraceEditor } from '@/features/site-plan/VillaTraceEditor'
import { WorkRemarkField } from '@/shared/ui/WorkRemarkField'
import { zoneRemarkKey } from '@/shared/lib/workRemarks'
import { lockBodyScroll, unlockBodyScroll } from '@/shared/lib/bodyScrollLock'
import {
  excelRowForFootprint,
  findVillaAtPoint,
  footprintKind,
  loadVillaFootprints,
  polygonCentroid,
  type VillaFootprint,
} from '@/features/site-plan/villaFootprints'
import { buildFootprintStatuses } from '@/features/comparison/ppmZones'
import { PpmZoneStatusLegend } from '@/features/comparison/PpmZoneOverlay'
import {
  MODEL_PARENT_COLORS,
  MODEL_VILLA_COLORS,
  findModelAtPoint,
  loadModelFootprints,
  modelFootprintKind,
  xzCentroid,
  type ModelFootprint,
  type ModelZoneLayer,
} from '@/features/site-plan/modelFootprints'
import type { Point2 } from '@/features/site-plan/zoneFootprints'

function useFootprints(): ZoneFootprint[] {
  const [fps, setFps] = useState(() => getActiveFootprints())
  useEffect(() => {
    const sync = () => setFps(getActiveFootprints())
    window.addEventListener('pm:zone-footprints-changed', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('pm:zone-footprints-changed', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return fps
}

function useVillaFootprints(projectId: string | undefined): VillaFootprint[] {
  const [list, setList] = useState<VillaFootprint[]>([])
  useEffect(() => {
    if (!projectId) {
      setList([])
      return
    }
    let alive = true
    const sync = () => {
      void loadVillaFootprints(projectId).then((f) => {
        if (alive) setList(f.villas)
      })
    }
    sync()
    window.addEventListener('pm:villa-footprints-changed', sync)
    window.addEventListener('storage', sync)
    return () => {
      alive = false
      window.removeEventListener('pm:villa-footprints-changed', sync)
      window.removeEventListener('storage', sync)
    }
  }, [projectId])
  return list
}

function useModelFootprints(projectId: string | undefined): ModelFootprint[] {
  const [list, setList] = useState<ModelFootprint[]>([])
  useEffect(() => {
    if (!projectId) {
      setList([])
      return
    }
    let alive = true
    const sync = () => {
      void loadModelFootprints(projectId).then((f) => {
        if (alive) setList(f.zones)
      })
    }
    sync()
    window.addEventListener('pm:model-footprints-changed', sync)
    window.addEventListener('storage', sync)
    return () => {
      alive = false
      window.removeEventListener('pm:model-footprints-changed', sync)
      window.removeEventListener('storage', sync)
    }
  }, [projectId])
  return list
}

/** Overview: nadir still + SVG zones on one zoom/pan layer (cannot drift). */
export function SitePlanPanel() {
  const project = useAppStore((s) => s.project)
  const zones = useAppStore((s) => s.zones)
  const selectedZoneId = useAppStore((s) => s.selectedZoneId)
  const selectZone = useAppStore((s) => s.selectZone)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const setMissionIndex = useAppStore((s) => s.setMissionIndex)
  const missions = useAppStore((s) => s.missions)
  const pulseCriticalPath = useAppStore((s) => s.pulseCriticalPath)
  const whatIfActive = useAppStore((s) => s.whatIfActive)
  const orthoFullscreen = useAppStore((s) => s.orthoFullscreen)
  const setOrthoFullscreen = useAppStore((s) => s.setOrthoFullscreen)
  const showZones = useAppStore((s) => s.activeLayers.includes('zoning'))
  const toggleLayer = useAppStore((s) => s.toggleLayer)
  const excelVillas = useAppStore((s) => s.excelVillas)
  const excelPackages = useAppStore((s) => s.excelPackages)
  const zonesFromExcel = useAppStore((s) => s.zonesFromExcel)

  const hasCapture = Boolean(project?.hasSiteCapture)
  const surveyOrthos = hasSurveyOrthos(project?.id)
  const mockTone = project?.type === 'mall' ? 'mall' : project?.type === 'society' ? 'society' : 'default'
  const villaMode = excelVillas.length > 0 && surveyOrthos

  const footprints = useFootprints()
  const villaFootprints = useVillaFootprints(project?.id)
  const modelFootprints = useModelFootprints(project?.id)
  const [traceOpen, setTraceOpen] = useState(false)
  const [villaTraceOpen, setVillaTraceOpen] = useState(false)
  const selectedVillaId = useAppStore((s) => s.selectedFootprintId)
  const selectFootprint = useAppStore((s) => s.selectFootprint)
  const [toastDismissed, setToastDismissed] = useState(false)
  /** Exclusive Home display: 2D survey ortho vs orbitable site GLB (not compare/slider). */
  const [planView, setPlanView] = useState<'2d' | '3d'>('2d')
  const siteGlbAssets = useMemo(
    () => localGlbAssetsForProject(project?.id),
    [project?.id],
  )
  const [siteGlbId, setSiteGlbId] = useState(siteGlbAssets[0]?.id ?? '')
  const mission = missions[activeMissionIndex]
  useEffect(() => {
    const matched = localGlbAssetForDate(siteGlbAssets, mission?.date)
    if (matched) {
      setSiteGlbId(matched.id)
      return
    }
    if (!siteGlbAssets.some((a) => a.id === siteGlbId)) {
      setSiteGlbId(siteGlbAssets[0]?.id ?? '')
    }
  }, [siteGlbAssets, siteGlbId, mission?.date])
  const siteGlb = useMemo(
    () => siteGlbAssets.find((a) => a.id === siteGlbId) ?? siteGlbAssets[0] ?? null,
    [siteGlbAssets, siteGlbId],
  )
  const canShow3d = Boolean(siteGlb?.url)
  const traced = hasTracedFootprints()
  const villasTraced =
    planView === '3d' ? modelFootprints.length > 0 : villaFootprints.length > 0

  const orthoStageId = modelStageForMission(activeMissionIndex, mission?.modelStageId)
  /** Prefer mission-matched ortho; else latest available so Home never stays on mock when orthos exist. */
  const surveyOrthoSrc = surveyOrthos
    ? (orthoUrlForMissionDate(project?.id, mission?.date) ??
      orthoUrlForMissionDate(project?.id, undefined))
    : null
  const canTraceZones = hasCapture || Boolean(surveyOrthoSrc)
  const showNoZonesToast =
    canTraceZones &&
    !toastDismissed &&
    (villaMode ? !villasTraced : !traced)

  const selectedOrthoFp = selectedVillaId
    ? villaFootprints.find((f) => f.id === selectedVillaId)
    : null
  const selectedModelFp = selectedVillaId
    ? modelFootprints.find((f) => f.id === selectedVillaId)
    : null
  const selectedFootprint =
    planView === '3d' ? selectedModelFp : selectedOrthoFp
  const excelSnapDate =
    zonesFromExcel && isExcelStatusSnapshotMission(mission) ? mission.date : null
  const selectedVillaRaw = selectedVillaId
    ? excelRowForFootprint(selectedVillaId, excelVillas) ??
      (selectedFootprint &&
      (planView === '3d'
        ? modelFootprintKind(selectedFootprint as ModelFootprint) === 'villa'
        : footprintKind(selectedFootprint as VillaFootprint) === 'villa')
        ? excelRowForFootprint(selectedFootprint.label ?? selectedVillaId, excelVillas)
        : undefined)
    : null
  const selectedVilla = selectedVillaRaw
    ? excelSnapDate
      ? {
          ...selectedVillaRaw,
          actualPct: villaPctForExcelSnapshot(selectedVillaRaw, excelSnapDate),
          remark:
            selectedVillaRaw.statusNotes?.find((n) => n.iso === excelSnapDate.slice(0, 10))
              ?.text ??
            selectedVillaRaw.statusNotes?.find(
              (n) => n.iso?.slice(5) === excelSnapDate.slice(5, 10),
            )?.text ??
            selectedVillaRaw.remark,
        }
      : selectedVillaRaw
    : null

  useEffect(() => {
    if (traced) setToastDismissed(false)
  }, [traced])

  useEffect(() => {
    if (!canShow3d && planView === '3d') setPlanView('2d')
  }, [canShow3d, planView])

  useEffect(() => {
    if (!orthoFullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOrthoFullscreen(false)
    }
    lockBodyScroll()
    window.addEventListener('keydown', onKey)
    return () => {
      unlockBodyScroll()
      window.removeEventListener('keydown', onKey)
    }
  }, [orthoFullscreen, setOrthoFullscreen])

  useEffect(() => {
    if (!villaTraceOpen) return
    lockBodyScroll()
    return () => unlockBodyScroll()
  }, [villaTraceOpen])

  const factor = missionFactor(activeMissionIndex, missions.length)
  const scaledZones = zonesFromExcel
    ? excelSnapDate
      ? zonesForExcelSnapshot(zones, excelVillas, excelSnapDate)
      : zones
    : zones.map((z) => {
    const s = scaleZoneForMission(z, factor)
    if (whatIfActive && z.id === 'zone_a') {
      return {
        ...s,
        overallProgress: Math.min(100, s.overallProgress + 4),
      }
    }
    if (whatIfActive && z.id === 'zone_b') {
      return { ...s, overallProgress: Math.max(0, s.overallProgress - 2) }
    }
    return s
  })

  const selectedParentZone =
    selectedFootprint &&
    (planView === '3d'
      ? modelFootprintKind(selectedFootprint as ModelFootprint) === 'parent'
      : footprintKind(selectedFootprint as VillaFootprint) === 'parent')
      ? scaledZones.find((z) => z.id === selectedVillaId) ??
        zones.find((z) => z.id === selectedVillaId) ??
        null
      : null

  const selectedZone = scaledZones.find((z) => z.id === selectedZoneId)
  const fpFor = (id: string) => footprints.find((f) => f.zoneId === id)

  const footprintStatuses = useMemo(
    () =>
      buildFootprintStatuses(
        villaFootprints,
        excelVillas,
        excelPackages,
        zones,
        excelSnapDate,
      ),
    [villaFootprints, excelVillas, excelPackages, zones, excelSnapDate],
  )

  const zoneLayers: OrthoZoneLayer[] = useMemo(() => {
    if (!showZones) return []
    if (villaMode) {
      return villaFootprints.map((v) => {
        const kind = footprintKind(v)
        const status = footprintStatuses.get(v.id)
        const color = status ? SCHEDULE_COLORS[status] : '#64748b'
        return {
          id: v.id,
          color,
          chunks: v.ring.length >= 3 ? [v.ring] : [],
          active: v.id === selectedVillaId,
          label:
            kind === 'parent' || v.id === selectedVillaId ? (v.label ?? v.id) : undefined,
          labelAt: v.labelAt ?? polygonCentroid(v.ring),
          variant: kind,
        }
      })
    }
    if (!canTraceZones) return []
    return scaledZones.flatMap((zone) => {
      const fp = fpFor(zone.id)
      if (!fp || !isFootprintReady(fp)) return []
      const chunks = readyChunks(fp)
      const critical =
        pulseCriticalPath && zone.scheduleStatus === 'behind'
      return [
        {
          id: zone.id,
          color: critical ? '#dc2626' : zone.color,
          chunks,
          active: zone.id === selectedZoneId,
          label: `${zone.code} · ${zone.name}`,
          labelAt: [fp.labelAt.x, fp.labelAt.y],
        },
      ]
    })
  }, [
    showZones,
    villaMode,
    villaFootprints,
    footprintStatuses,
    selectedVillaId,
    canTraceZones,
    scaledZones,
    footprints,
    selectedZoneId,
    pulseCriticalPath,
  ])

  const onOrthoTap = (uv: Point2) => {
    if (!villaMode) return
    const hit = findVillaAtPoint(villaFootprints, uv)
    if (hit) {
      if (selectedVillaId === hit.id) {
        selectFootprint(null)
        return
      }
      selectFootprint(hit.id)
      if (footprintKind(hit) === 'parent') {
        void selectZone(hit.id)
      }
      if (!showZones) toggleLayer('zoning')
    }
  }

  const worldZoneLayers: ModelZoneLayer[] = useMemo(() => {
    if (!showZones) return []
    let villaIdx = 0
    let parentIdx = 0
    return modelFootprints.map((v) => {
      const kind = modelFootprintKind(v)
      const color =
        kind === 'parent'
          ? MODEL_PARENT_COLORS[parentIdx++ % MODEL_PARENT_COLORS.length]!
          : MODEL_VILLA_COLORS[villaIdx++ % MODEL_VILLA_COLORS.length]!
      return {
        id: v.id,
        color,
        ring: v.ring,
        active: v.id === selectedVillaId,
        label: v.label ?? v.id,
        labelAt: v.labelAt ?? xzCentroid(v.ring),
        variant: kind,
      }
    })
  }, [showZones, modelFootprints, selectedVillaId])

  const onModelTap = (xz: Point2) => {
    const hit = findModelAtPoint(modelFootprints, xz)
    if (hit) {
      if (selectedVillaId === hit.id) {
        selectFootprint(null)
        return
      }
      selectFootprint(hit.id)
      if (modelFootprintKind(hit) === 'parent') {
        void selectZone(hit.id)
      }
      if (!showZones) toggleLayer('zoning')
    }
  }

  const componentLabel =
    project?.type === 'mall'
      ? 'Mall zones'
      : project?.type === 'society'
        ? 'Society zones'
        : 'Township components'

  const show3d = planView === '3d' && canShow3d && Boolean(siteGlb)

  const mapBody = show3d ? (
    // Unmount card viewer while fullscreen so we don't run two WebGL contexts
    orthoFullscreen ? (
      <div className="absolute inset-0 bg-[#e8edf2]" aria-hidden />
    ) : (
      <SitePlan3DZoneView
        modelUrl={siteGlb!.url}
        orthoUrl={surveyOrthoSrc}
        projectId={project?.id}
        label={`3D · ${siteGlb!.label}`}
        worldZones={worldZoneLayers}
        className="absolute inset-0"
        onWorldTap={onModelTap}
      />
    )
  ) : surveyOrthoSrc ? (
    <OrthoZoneMap
      imageSrc={surveyOrthoSrc}
      label={mission?.label ?? 'Survey'}
      zones={zoneLayers}
      frame="contain"
      className="absolute inset-0"
      onMapTap={villaMode ? onOrthoTap : undefined}
    />
  ) : hasCapture ? (
    <OrthoZoneMap
      stageId={orthoStageId}
      label={`Top view · ${mission?.label ?? orthoStageId}`}
      zones={zoneLayers}
    />
  ) : (
    <MockSitePlanMap
      zones={scaledZones}
      selectedZoneId={selectedZoneId}
      onSelect={(id) => {
        if (!showZones) toggleLayer('zoning')
        void selectZone(id)
      }}
      showZones={showZones}
      label={mission?.label ?? project?.name ?? 'Demo'}
      tone={mockTone}
    />
  )

  const planTitle = show3d
    ? 'Site 3D · Home'
    : surveyOrthoSrc
      ? 'Survey ortho · Home'
      : hasCapture
        ? 'Top view ortho · Zones'
        : 'Mock site plan · Zones'

  return (
    <Panel
      title={planTitle}
      accent="sky"
      action={
        <div className="flex flex-wrap items-center gap-2">
          {canShow3d ? (
            <div
              className="inline-flex rounded-lg border border-slate-200/80 bg-slate-50/90 p-0.5"
              role="group"
              aria-label="Home map mode"
            >
              <button
                type="button"
                className={cn(
                  'rounded-md px-2 py-1 text-[10px] font-bold tracking-wide',
                  planView === '2d'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700',
                )}
                onClick={() => setPlanView('2d')}
              >
                2D
              </button>
              <button
                type="button"
                className={cn(
                  'rounded-md px-2 py-1 text-[10px] font-bold tracking-wide',
                  planView === '3d'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700',
                )}
                onClick={() => setPlanView('3d')}
              >
                3D
              </button>
            </div>
          ) : null}
          {planView === '3d' && siteGlbAssets.length > 1 ? (
            <select
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-800 outline-none focus:border-sky-400"
              value={siteGlb?.id ?? ''}
              onChange={(e) => {
                const nextId = e.target.value
                setSiteGlbId(nextId)
                const asset = siteGlbAssets.find((a) => a.id === nextId)
                const day = asset ? localGlbAssetDate(asset) : null
                if (day) setMissionIndex(missionIndexForDate(missions, day))
              }}
              aria-label="Home 3D model date"
            >
              {siteGlbAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          ) : null}
          <button
            type="button"
            className={cn('layer-chip', showZones && 'is-active')}
            onClick={() => toggleLayer('zoning')}
          >
            Zones {showZones ? 'on' : 'off'}
          </button>
          <button
            type="button"
            className="layer-chip inline-flex items-center gap-1"
            onClick={() => setOrthoFullscreen(true)}
          >
            <Maximize2 className="size-3" />
            Fullscreen
          </button>
        </div>
      }
      className="h-full max-lg:h-auto"
      bodyClassName="relative flex h-full min-h-0 flex-col gap-0 p-3 max-lg:h-auto"
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 max-lg:flex-none lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
      <div
        className={cn(
          'viz-frame site-plan-frame relative min-h-[min(48vh,420px)] w-full overflow-hidden sm:min-h-[420px] lg:min-h-0 lg:h-full',
          pulseCriticalPath && 'viz-frame--pulse',
        )}
      >
        <div className="absolute inset-0">{mapBody}</div>
        {villaMode && showZones && !show3d ? (
          <div className="pointer-events-none absolute bottom-2 left-2 z-20 rounded-md bg-white/90 px-2 py-1 shadow-sm backdrop-blur-sm">
            <PpmZoneStatusLegend />
          </div>
        ) : null}

        <AnimatePresence>
          {showNoZonesToast && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="absolute bottom-14 left-3 right-3 z-30 flex items-start gap-2 rounded-lg border border-slate-200/80 bg-white/95 px-3 py-2 shadow-md backdrop-blur-sm sm:left-auto sm:right-3 sm:max-w-[280px]"
            >
              <p className="min-w-0 flex-1 text-[11px] leading-snug text-slate-600">
                {villaMode
                  ? planView === '3d'
                    ? 'No 3D outlines yet. Mark zones → 3D model · Save model-footprints.json'
                    : 'No 2D outlines yet. Mark zones → 2D ortho · Save villa-footprints.json'
                  : 'No zones outlined yet. Use Edit outlines — Overview and tracer share the same map.'}
              </p>
              <button
                type="button"
                aria-label="Dismiss"
                className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                onClick={() => setToastDismissed(true)}
              >
                <X className="size-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="site-plan-zone-rail flex w-full flex-col max-lg:overflow-visible lg:min-h-0 lg:overflow-hidden">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <p className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">
            {componentLabel}
          </p>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {selectedZone && (
              <span className="inline-flex max-w-[11rem] items-center truncate rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 ring-1 ring-sky-200/80 sm:max-w-none">
                Selected · {selectedZone.name}
              </span>
            )}
            {villaMode ? (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-600 transition hover:text-sky-800"
                onClick={() => setVillaTraceOpen(true)}
                title="Draw parent zones (North/South) and villas on the ortho"
              >
                <PenLine className="size-3 opacity-70" />
                Mark zones
              </button>
            ) : canTraceZones ? (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 transition hover:text-slate-600"
                onClick={() => setTraceOpen(true)}
                title="Trace zones on the ortho"
              >
                <PenLine className="size-3 opacity-70" />
                Edit outlines
              </button>
            ) : null}
          </div>
        </div>

        {selectedVilla ? (
          <div className="mb-2 shrink-0 rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2.5">
            <p className="text-[10px] font-bold tracking-wide text-sky-700 uppercase">
              {selectedVilla.unitKind === 'amenity' ? 'Amenity' : 'Villa'} {selectedVilla.wing}
            </p>
            <p className="mt-0.5 text-[12px] font-semibold text-slate-800">{selectedVilla.section}</p>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
              <span className="text-slate-500">Progress</span>
              <span className="font-bold text-slate-800">{selectedVilla.actualPct}%</span>
              <span className="text-slate-500">Status</span>
              <span className="font-semibold text-slate-800">{selectedVilla.status || '—'}</span>
              {selectedVilla.areaSqm != null ? (
                <>
                  <span className="text-slate-500">Area</span>
                  <span className="font-semibold text-slate-800">
                    {selectedVilla.areaSqm.toLocaleString()} sq.m
                  </span>
                </>
              ) : null}
              {excelSnapDate &&
              selectedVilla.committedAsOf &&
              excelSnapDate.slice(0, 10) === selectedVilla.committedAsOf &&
              selectedVilla.committedPct != null ? (
                <>
                  <span className="text-slate-500">Committed</span>
                  <span className="font-semibold text-slate-800">{selectedVilla.committedPct}%</span>
                </>
              ) : null}
              {selectedVilla.delayMonths != null ? (
                <>
                  <span className="text-slate-500">Delay</span>
                  <span className="font-semibold text-rose-700">{selectedVilla.delayMonths} mo</span>
                </>
              ) : null}
              {selectedVilla.possessionCommitted ? (
                <>
                  <span className="text-slate-500">Possession</span>
                  <span className="font-semibold text-slate-800">
                    {selectedVilla.possessionActual || selectedVilla.possessionCommitted}
                  </span>
                </>
              ) : null}
              {selectedVilla.actualTimeToDeliveryMonths != null ? (
                <>
                  <span className="text-slate-500">To delivery</span>
                  <span className="font-semibold text-slate-800">
                    {selectedVilla.actualTimeToDeliveryMonths} mo
                  </span>
                </>
              ) : null}
            </div>
            {selectedVilla.remark ? (
              <p className="mt-2 text-[11px] leading-snug text-slate-600">{selectedVilla.remark}</p>
            ) : null}
            <UnitJumpLinks unitId={selectedVillaId ?? selectedVilla.wing} showPpm showProgress />
            <p className="mt-2 text-[9px] text-slate-400">From Excel · click another box on the map</p>
          </div>
        ) : selectedParentZone ? (
          <div className="mb-2 shrink-0 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2.5">
            <p className="text-[10px] font-bold tracking-wide text-amber-800 uppercase">
              Parent zone
            </p>
            <p className="mt-0.5 text-[12px] font-semibold text-slate-800">
              {selectedParentZone.code} · {selectedParentZone.name}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
              <span className="text-slate-500">Progress</span>
              <span className="font-bold text-slate-800">{formatProgressPct(selectedParentZone.overallProgress)}</span>
              <span className="text-slate-500">Status</span>
              <span className="font-semibold text-slate-800">
                <StatusBadge status={selectedParentZone.scheduleStatus} compact />
              </span>
            </div>
            {selectedVillaId ? (
              <UnitJumpLinks unitId={selectedVillaId} showPpm showProgress />
            ) : null}
            <p className="mt-2 text-[9px] text-slate-400">
              Outer zone · click a villa inside for unit stats
            </p>
          </div>
        ) : null}

        {/*
          Do not use data-lenis-prevent here: a forced tall rail + prevent creates a
          dead “white patch” where the page wheel does nothing. Lenis allowNestedScroll
          handles real overflow; otherwise the page keeps scrolling.
        */}
        <div className="scrollbar-thin flex flex-col gap-1.5 pr-0.5 max-lg:overflow-visible lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
          {scaledZones.map((zone) => {
            const active = zone.id === selectedZoneId
            const fp = fpFor(zone.id)
            const ready = canTraceZones && fp ? isFootprintReady(fp) : false
            const pads = canTraceZones && fp ? readyChunks(fp).length : 0
            return (
              <div key={zone.id} className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedVillaId === zone.id) {
                      selectFootprint(null)
                      return
                    }
                    if (!showZones) toggleLayer('zoning')
                    void selectZone(zone.id)
                    selectFootprint(zone.id)
                  }}
                  className={cn(
                    'flex w-full items-start gap-2.5 rounded-xl border px-2.5 py-2 text-left transition',
                    active
                      ? 'border-slate-300 bg-white shadow-sm'
                      : 'border-transparent bg-slate-50/90 hover:border-slate-200 hover:bg-white',
                  )}
                  style={active ? { boxShadow: `inset 3px 0 0 ${zone.color}` } : undefined}
                >
                  <span
                    className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md text-[10px] font-extrabold text-white"
                    style={{ background: zone.color }}
                  >
                    {zone.code}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[12px] font-bold text-slate-800">{zone.name}</span>
                      <span className="shrink-0 text-[10px] font-semibold text-slate-400">
                        {formatProgressPct(zone.overallProgress)}
                      </span>
                    </span>
                    <span className="mt-1 block">
                      <StatusBadge status={zone.scheduleStatus} compact />
                    </span>
                    {ready ? (
                      <span className="mt-0.5 block text-[9px] font-medium text-slate-400">
                        {pads} pad{pads === 1 ? '' : 's'} on map
                      </span>
                    ) : null}
                  </span>
                </button>
                {active ? (
                  <WorkRemarkField
                    remarkKey={zoneRemarkKey(zone.id)}
                    fallback={zone.remark}
                    placeholder="Add zone remark…"
                    compact
                    tone={
                      zone.scheduleStatus === 'behind'
                        ? 'behind'
                        : zone.scheduleStatus === 'ahead'
                          ? 'ahead'
                          : 'default'
                    }
                  />
                ) : null}
              </div>
            )
          })}
        </div>
      </div>
      </div>

      {canTraceZones && !villaMode && (
        <ZoneTraceEditor
          open={traceOpen}
          onClose={() => setTraceOpen(false)}
          stageId="final"
          imageSrc={surveyOrthoSrc}
        />
      )}
      {villaMode &&
      (latestOrthoUrl(project?.id) ?? surveyOrthoSrc) &&
      typeof document !== 'undefined'
        ? createPortal(
            <VillaTraceEditor
              open={villaTraceOpen}
              onClose={() => setVillaTraceOpen(false)}
              imageSrc={(latestOrthoUrl(project?.id) ?? surveyOrthoSrc)!}
              orthoRef="01-12-2026_TBSR_clipped_ortho_withoutbackground.png"
              modelUrl={siteGlb?.url ?? null}
              modelRef={siteGlb?.id}
            />,
            document.body,
          )
        : null}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {orthoFullscreen && (
              <motion.div
                key="ortho-fs"
                role="dialog"
                aria-modal
                aria-label={
                  show3d
                    ? 'Fullscreen site 3D'
                    : surveyOrthoSrc
                      ? 'Fullscreen survey ortho'
                      : hasCapture
                        ? 'Fullscreen top view ortho'
                        : 'Fullscreen mock site plan'
                }
                className="fixed inset-0 z-[200] flex flex-col bg-slate-950"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-3 text-white">
                  <div>
                    <p className="font-display text-sm font-bold">
                      {show3d
                        ? 'Site 3D'
                        : surveyOrthoSrc
                          ? 'Survey ortho'
                          : hasCapture
                            ? 'Top view ortho'
                            : 'Mock site plan'}{' '}
                      · {mission?.label}
                    </p>
                    <p className="text-[10px] text-white/60">
                      {show3d
                        ? 'Orbit · pan · pinch zoom · tap × to exit'
                        : surveyOrthoSrc || hasCapture
                          ? 'Pinch zoom · drag pan · tap × to exit'
                          : 'Tap × to exit'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="rounded-lg bg-white/10 p-2 hover:bg-white/20"
                    onClick={() => setOrthoFullscreen(false)}
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <div className="relative min-h-0 flex-1 p-3 sm:p-5">
                  <div className="relative h-full w-full overflow-hidden rounded-xl bg-[#d6d0c2]">
                    {show3d && siteGlb ? (
                      <SitePlan3DZoneView
                        modelUrl={siteGlb.url}
                        orthoUrl={surveyOrthoSrc}
                        projectId={project?.id}
                        label={`3D · ${siteGlb.label}`}
                        worldZones={worldZoneLayers}
                        className="absolute inset-0"
                        onWorldTap={onModelTap}
                      />
                    ) : surveyOrthoSrc ? (
                      <>
                        <OrthoZoneMap
                          imageSrc={surveyOrthoSrc}
                          label={mission?.label ?? ''}
                          zones={zoneLayers}
                          frame="contain"
                          className="absolute inset-0"
                          onMapTap={villaMode ? onOrthoTap : undefined}
                        />
                        {villaMode && showZones ? (
                          <div className="pointer-events-none absolute bottom-2 left-2 z-20 rounded-md bg-white/90 px-2 py-1 shadow-sm backdrop-blur-sm">
                            <PpmZoneStatusLegend />
                          </div>
                        ) : null}
                      </>
                    ) : hasCapture ? (
                      <OrthoZoneMap
                        stageId={orthoStageId}
                        label={`Top view · ${mission?.label ?? ''}`}
                        zones={zoneLayers}
                        frame="contain"
                        className="absolute inset-0"
                      />
                    ) : (
                      <MockSitePlanMap
                        zones={scaledZones}
                        selectedZoneId={selectedZoneId}
                        onSelect={(id) => void selectZone(id)}
                        showZones={showZones}
                        label={mission?.label ?? project?.name ?? 'Demo'}
                        tone={mockTone}
                      />
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </Panel>
  )
}
