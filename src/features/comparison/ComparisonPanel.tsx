import { useEffect, useMemo, useRef, useState } from 'react'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { Columns2, Layers, Ruler, SplitSquareHorizontal } from 'lucide-react'
import { Panel } from '@/shared/ui/Panel'
import { useAppStore } from '@/store/appStore'
import { cn } from '@/shared/lib/utils'
import type { ComparisonMode } from '@/store/appStore'
import {
  DemSurveyScene,
  MallOrthoScene,
  OrthoSurveyScene,
  SocietyOrthoScene,
} from '@/features/comparison/SurveyVisuals'
import { OrthoCompareSideBySide, OrthoCompareSlider } from '@/features/comparison/OrthoComparePair'
import { demUrlForMission, hasSurveyDems, surveyDemsForProject } from '@/features/comparison/demSource'
import {
  hasSurveyOrthos,
  orthoUrlForMissionDate,
  surveyOrthosForProject,
} from '@/features/comparison/orthoSource'
import { OrthoStillSideBySide, OrthoStillSlider } from '@/features/comparison/OrthoStillPair'
import { OrthoMeasurePanel } from '@/features/comparison/OrthoMeasureView'
import { PpmZoneStatusLegend } from '@/features/comparison/PpmZoneOverlay'
import { PpmUnitPopup } from '@/features/comparison/PpmUnitPopup'
import { modelStageForMission } from '@/entities/constructionStages'
import type { Project } from '@/entities/types'
import { preloadImages } from '@/shared/lib/preloadImage'

type SurveyMode = Exclude<ComparisonMode, 'floor'>
type ViewLayout = 'slider' | 'side'
type SiteKind = Project['type']

const modes: { id: SurveyMode; label: string }[] = [
  { id: 'ortho', label: 'Ortho' },
  { id: 'dem', label: 'DEM' },
]

function missionVariant(missionIndex: number): 'before' | 'after' {
  return missionIndex <= 0 ? 'before' : 'after'
}

function MockOrtho({
  siteKind,
  variant,
  missionIndex,
}: {
  siteKind: SiteKind
  variant: 'before' | 'after'
  missionIndex: number
}) {
  if (siteKind === 'mall') return <MallOrthoScene variant={variant} missionIndex={missionIndex} />
  if (siteKind === 'society') return <SocietyOrthoScene variant={variant} missionIndex={missionIndex} />
  return <OrthoSurveyScene variant={variant} missionIndex={missionIndex} />
}

function Scene({
  kind,
  missionIndex = 5,
  siteKind = 'township',
  useMockOrtho = false,
}: {
  kind: SurveyMode
  missionIndex?: number
  modelStageId?: string
  siteKind?: SiteKind
  useMockOrtho?: boolean
}) {
  const variant = missionVariant(missionIndex)
  if (kind === 'dem') return <DemSurveyScene variant={variant} missionIndex={missionIndex} />
  if (useMockOrtho) return <MockOrtho siteKind={siteKind} variant={variant} missionIndex={missionIndex} />
  return null
}

function ScenePane({
  kind,
  missionIndex,
  label,
  modelStageId,
  siteKind,
  useMockOrtho,
}: {
  kind: SurveyMode
  missionIndex: number
  label: string
  modelStageId?: string
  siteKind: SiteKind
  useMockOrtho: boolean
}) {
  return (
    <div className="compare-frame compare-frame--static relative min-h-[420px] flex-1 overflow-hidden bg-[#d6d0c2]">
      <Scene
        kind={kind}
        missionIndex={missionIndex}
        modelStageId={modelStageId}
        siteKind={siteKind}
        useMockOrtho={useMockOrtho}
      />
      <div className="compare-tag left-2">{label}</div>
    </div>
  )
}

export function ComparisonPanel() {
  const project = useAppStore((s) => s.project)
  const comparisonMode = useAppStore((s) => s.comparisonMode)
  const setComparisonMode = useAppStore((s) => s.setComparisonMode)
  const sliderPosition = useAppStore((s) => s.sliderPosition)
  const setSliderPosition = useAppStore((s) => s.setSliderPosition)
  const missions = useAppStore((s) => s.missions)
  const compareThenIndex = useAppStore((s) => s.compareThenIndex)
  const compareNowIndex = useAppStore((s) => s.compareNowIndex)
  const setCompareThenIndex = useAppStore((s) => s.setCompareThenIndex)
  const setCompareNowIndex = useAppStore((s) => s.setCompareNowIndex)
  const setComparePair = useAppStore((s) => s.setComparePair)
  const thenMission = missions[compareThenIndex]
  const nowMission = missions[compareNowIndex]
  const deltaDays = useMemo(() => {
    if (!thenMission?.date || !nowMission?.date) return 0
    try {
      return Math.max(
        0,
        differenceInCalendarDays(parseISO(nowMission.date.slice(0, 10)), parseISO(thenMission.date.slice(0, 10))),
      )
    } catch {
      return 0
    }
  }, [thenMission?.date, nowMission?.date])
  const hasCapture = Boolean(project?.hasSiteCapture)
  const siteKind: SiteKind = project?.type ?? 'township'
  const surveyOrthos = hasSurveyOrthos(project?.id)
  const surveyDems = hasSurveyDems(project?.id)
  const useMockOrtho = !hasCapture && !surveyOrthos
  const thenOrthoSrc = surveyOrthos
    ? orthoUrlForMissionDate(project?.id, thenMission?.date)
    : null
  const nowOrthoSrc = surveyOrthos
    ? orthoUrlForMissionDate(project?.id, nowMission?.date)
    : null

  /** Ortho/DEM compare: only dates with a real survey still (Excel Aug baseline has no flight). */
  const surveyCompareIndexes = useMemo(() => {
    const preferDem = comparisonMode === 'dem' && surveyDems
    if (preferDem && project?.id) {
      const demDates = new Set(surveyDemsForProject(project.id).map((d) => d.date))
      return missions
        .map((m, i) => ({ i, day: m.date.slice(0, 10) }))
        .filter(({ day }) => demDates.has(day))
        .map(({ i }) => i)
    }
    if (!surveyOrthos || !project?.id) {
      return missions.map((_, i) => i)
    }
    const orthoDates = new Set(surveyOrthosForProject(project.id).map((o) => o.date))
    return missions
      .map((m, i) => ({ i, day: m.date.slice(0, 10) }))
      .filter(({ day }) => orthoDates.has(day))
      .map(({ i }) => i)
  }, [comparisonMode, surveyDems, surveyOrthos, project?.id, missions])

  useEffect(() => {
    if (surveyCompareIndexes.length === 0) return
    const thenOk = surveyCompareIndexes.includes(compareThenIndex)
    const nowOk = surveyCompareIndexes.includes(compareNowIndex)
    if (thenOk && nowOk && (compareThenIndex < compareNowIndex || surveyCompareIndexes.length === 1)) {
      return
    }
    const first = surveyCompareIndexes[0]!
    const last = surveyCompareIndexes[surveyCompareIndexes.length - 1]!
    if (surveyCompareIndexes.length === 1) {
      setComparePair(first, first)
      return
    }
    setComparePair(first, last)
  }, [surveyCompareIndexes, compareThenIndex, compareNowIndex, setComparePair])
  const thenDemSrc = demUrlForMission({
    projectId: project?.id,
    missionDate: thenMission?.date,
    missionIndex: compareThenIndex,
    modelStageId: thenMission?.modelStageId,
  })
  const nowDemSrc = demUrlForMission({
    projectId: project?.id,
    missionDate: nowMission?.date,
    missionIndex: compareNowIndex,
    modelStageId: nowMission?.modelStageId,
  })

  const trackRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const [viewLayout, setViewLayout] = useState<ViewLayout>('slider')
  const [measureOpen, setMeasureOpen] = useState(false)
  const [zonesOn, setZonesOn] = useState(true)
  const selectedFootprintId = useAppStore((s) => s.selectedFootprintId)
  const ppmFocusMode = useAppStore((s) => s.ppmFocusMode)

  useEffect(() => {
    if (selectedFootprintId) setZonesOn(true)
  }, [selectedFootprintId])

  useEffect(() => {
    if (ppmFocusMode !== 'ortho' || !selectedFootprintId) return
    document.getElementById('ppm-compare')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [ppmFocusMode, selectedFootprintId])

  // Floor-wise lives on Progress now — bounce stale mode back to ortho
  useEffect(() => {
    if (comparisonMode === 'floor') setComparisonMode('ortho')
  }, [comparisonMode, setComparisonMode])

  useEffect(() => {
    if (comparisonMode === 'dem') setMeasureOpen(false)
  }, [comparisonMode])

  const surveyMode: SurveyMode = comparisonMode === 'dem' ? 'dem' : 'ortho'
  const useDemStills = (hasCapture || surveyDems) && surveyMode === 'dem'

  // Warm every survey still for this site so DEM/ortho slider + side-by-side feel instant.
  useEffect(() => {
    if (!project?.id) return
    preloadImages([
      ...surveyOrthosForProject(project.id).map((o) => o.url),
      ...surveyDemsForProject(project.id).map((d) => d.url),
    ])
  }, [project?.id])

  useEffect(() => {
    if (surveyMode === 'dem') preloadImages([thenDemSrc, nowDemSrc])
    else preloadImages([thenOrthoSrc, nowOrthoSrc])
  }, [surveyMode, thenOrthoSrc, nowOrthoSrc, thenDemSrc, nowDemSrc])

  const labels = useMemo(() => {
    const thenL = thenMission?.label ?? 'Then'
    const nowL = nowMission?.label ?? 'Now'
    return { before: thenL, after: nowL }
  }, [thenMission?.label, nowMission?.label])

  const moveSliderTo = (clientX: number) => {
    const el = trackRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const pct = ((clientX - rect.left) / rect.width) * 100
    setSliderPosition(Math.min(98, Math.max(2, pct)))
  }

  const endSliderDrag = () => {
    draggingRef.current = false
  }

  const changeCues =
    surveyMode === 'ortho' && compareNowIndex > compareThenIndex
      ? siteKind === 'mall'
        ? [
            compareNowIndex >= 1 ? 'Basements / helix ramp visible' : null,
            compareNowIndex >= 2 ? 'Atrium spiral + koi void' : null,
            compareNowIndex >= 3 ? 'IMAX box · wall plumb check' : null,
            compareNowIndex >= 4 ? 'Rooftop Fun Zone still gravel' : null,
          ].filter(Boolean)
        : siteKind === 'society'
          ? [
              compareNowIndex >= 1 ? 'Twin rafts / Wing A rise' : null,
              compareNowIndex >= 2 ? 'Club lagoon shell' : null,
              compareNowIndex >= 3 ? 'Wing B pad sink · recovery' : null,
            ].filter(Boolean)
          : [
              compareNowIndex >= 1 ? 'Structural base / foundations visible' : null,
              compareNowIndex >= 2 ? 'Residential rise · commercial activity' : null,
              compareNowIndex >= 4 ? 'Amenity / open-space initiation' : null,
              compareNowIndex >= 6 ? 'Stage 6 handover massing' : null,
            ].filter(Boolean)
      : []

  return (
    <Panel
      title="Then / Now Comparison · Survey Viewer"
      accent="coral"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <div className="chip-row">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setComparisonMode(m.id)}
                className={cn('layer-chip', surveyMode === m.id && 'is-active--amber')}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="chip-row">
            <button
              type="button"
              onClick={() => {
                setMeasureOpen(false)
                setViewLayout('slider')
              }}
              className={cn(
                'layer-chip inline-flex items-center gap-1',
                !measureOpen && viewLayout === 'slider' && 'is-active',
              )}
            >
              <SplitSquareHorizontal className="size-3" />
              Slider
            </button>
            <button
              type="button"
              onClick={() => {
                setMeasureOpen(false)
                setViewLayout('side')
              }}
              className={cn(
                'layer-chip inline-flex items-center gap-1',
                !measureOpen && viewLayout === 'side' && 'is-active',
              )}
            >
              <Columns2 className="size-3" />
              Side-by-side
            </button>
          </div>
        </div>
      }
      className="relative h-full"
      bodyClassName="relative flex h-full min-h-0 flex-col gap-3 p-3"
    >
      <PpmUnitPopup />
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">
              Then
              <select
                className="ml-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700"
                value={compareThenIndex}
                onChange={(e) => setCompareThenIndex(Number(e.target.value))}
              >
                {((surveyMode === 'ortho' && surveyOrthos) ||
                (surveyMode === 'dem' && surveyDems)
                  ? surveyCompareIndexes
                  : missions.map((_, i) => i)
                ).map((i) => {
                  const m = missions[i]!
                  return (
                    <option
                      key={m.id}
                      value={i}
                      disabled={i >= compareNowIndex && surveyCompareIndexes.length !== 1}
                    >
                      {m.label}
                    </option>
                  )
                })}
              </select>
            </label>
            <span className="text-slate-300">→</span>
            <label className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">
              Now
              <select
                className="ml-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700"
                value={compareNowIndex}
                onChange={(e) => setCompareNowIndex(Number(e.target.value))}
              >
                {((surveyMode === 'ortho' && surveyOrthos) ||
                (surveyMode === 'dem' && surveyDems)
                  ? surveyCompareIndexes
                  : missions.map((_, i) => i)
                ).map((i) => {
                  const m = missions[i]!
                  return (
                    <option
                      key={m.id}
                      value={i}
                      disabled={i <= compareThenIndex && surveyCompareIndexes.length !== 1}
                    >
                      {m.label}
                    </option>
                  )
                })}
              </select>
            </label>
            <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-500">
              {deltaDays}d apart
            </span>
          </div>
        </div>
        {surveyMode === 'ortho' && surveyOrthos ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setZonesOn((on) => !on)}
              className={cn(
                'layer-chip inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px]',
                zonesOn && 'is-active',
              )}
            >
              <Layers className="size-3.5" />
              {zonesOn ? 'Zones on' : 'Zones off'}
            </button>
            <button
              type="button"
              onClick={() => setMeasureOpen((open) => !open)}
              className={cn(
                'layer-chip inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px]',
                measureOpen && 'is-active',
              )}
            >
              <Ruler className="size-3.5" />
              {measureOpen ? 'Measuring ortho' : 'Measure distance & area'}
            </button>
          </div>
        ) : null}
      </div>
      {surveyMode === 'ortho' && surveyOrthos && zonesOn ? <PpmZoneStatusLegend /> : null}

      {surveyMode === 'ortho' && surveyOrthos && !measureOpen ? (
        <p className="text-[11px] leading-relaxed text-slate-500">
          {zonesOn ? 'Zones use the same colour for the same structure status. Click a zone to open its workbook milestones. ' : ''}
          Measure distance & area opens this ortho so you can pick points for length in metres, or close a polygon for area. Middle mouse button pans.
        </p>
      ) : null}

      {changeCues.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <span className="text-[10px] font-bold tracking-wide text-amber-700/80 uppercase">
            Change cues
          </span>
          {changeCues.map((c) => (
            <span
              key={String(c)}
              className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
            >
              {c}
            </span>
          ))}
        </div>
      )}

      {measureOpen && surveyMode === 'ortho' && surveyOrthos ? (
        <OrthoMeasurePanel
          projectId={project?.id}
          thenSrc={thenOrthoSrc}
          nowSrc={nowOrthoSrc}
          thenLabel={labels.before}
          nowLabel={labels.after}
          zonesOn={zonesOn}
        />
      ) : surveyMode === 'ortho' && viewLayout === 'slider' && surveyOrthos ? (
        <OrthoStillSlider
          key={`ortho-slider:${thenOrthoSrc}:${nowOrthoSrc}`}
          thenSrc={thenOrthoSrc}
          nowSrc={nowOrthoSrc}
          sliderPosition={sliderPosition}
          onSliderPosition={setSliderPosition}
          thenLabel={labels.before}
          nowLabel={labels.after}
          rangeLabel={`${thenMission?.label ?? 'Then'} → ${nowMission?.label ?? 'Now'}`}
          projectId={project?.id}
          zonesOn={zonesOn}
        />
      ) : surveyMode === 'ortho' && viewLayout === 'side' && surveyOrthos ? (
        <OrthoStillSideBySide
          key={`ortho-side:${thenOrthoSrc}:${nowOrthoSrc}`}
          thenSrc={thenOrthoSrc}
          nowSrc={nowOrthoSrc}
          thenLabel={labels.before}
          nowLabel={labels.after}
          projectId={project?.id}
          zonesOn={zonesOn}
        />
      ) : useDemStills && viewLayout === 'slider' ? (
        <OrthoStillSlider
          key={`dem-slider:${thenDemSrc}:${nowDemSrc}`}
          thenSrc={thenDemSrc}
          nowSrc={nowDemSrc}
          sliderPosition={sliderPosition}
          onSliderPosition={setSliderPosition}
          thenLabel={labels.before}
          nowLabel={labels.after}
          rangeLabel={`${thenMission?.label ?? 'Then'} → ${nowMission?.label ?? 'Now'} · DEM`}
        />
      ) : useDemStills && viewLayout === 'side' ? (
        <OrthoStillSideBySide
          key={`dem-side:${thenDemSrc}:${nowDemSrc}`}
          thenSrc={thenDemSrc}
          nowSrc={nowDemSrc}
          thenLabel={labels.before}
          nowLabel={labels.after}
        />
      ) : surveyMode === 'ortho' && viewLayout === 'side' && hasCapture ? (
        <OrthoCompareSideBySide
          thenStageId={modelStageForMission(compareThenIndex, thenMission?.modelStageId)}
          nowStageId={modelStageForMission(compareNowIndex, nowMission?.modelStageId)}
          thenLabel={labels.before}
          nowLabel={labels.after}
        />
      ) : viewLayout === 'side' ? (
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
          <ScenePane
            kind={surveyMode}
            missionIndex={compareThenIndex}
            label={labels.before}
            modelStageId={thenMission?.modelStageId}
            siteKind={siteKind}
            useMockOrtho={useMockOrtho || surveyMode === 'ortho'}
          />
          <ScenePane
            kind={surveyMode}
            missionIndex={compareNowIndex}
            label={`${labels.after} | ${nowMission?.label ?? 'Now'}`}
            modelStageId={nowMission?.modelStageId}
            siteKind={siteKind}
            useMockOrtho={useMockOrtho || surveyMode === 'ortho'}
          />
        </div>
      ) : (
        <div
          ref={trackRef}
          className="compare-frame min-h-[min(70vh,640px)] flex-1 touch-none"
          onPointerDown={(e) => {
            if (e.button !== 0) return
            // Don’t steal clicks from Reset / other controls inside the frame.
            if ((e.target as Element | null)?.closest?.('button, a, input, select, label')) return
            // Ortho pan owns the image surface; only the handle strip starts a wipe.
            if (!(e.target as Element | null)?.closest?.('.compare-handle')) return
            draggingRef.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            moveSliderTo(e.clientX)
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return
            moveSliderTo(e.clientX)
          }}
          onPointerUp={endSliderDrag}
          onPointerCancel={endSliderDrag}
          onLostPointerCapture={endSliderDrag}
        >
          {surveyMode === 'ortho' && hasCapture ? (
            <OrthoCompareSlider
              thenStageId={modelStageForMission(compareThenIndex, thenMission?.modelStageId)}
              nowStageId={modelStageForMission(compareNowIndex, nowMission?.modelStageId)}
              sliderPosition={sliderPosition}
            />
          ) : (
            <>
              <Scene
                kind={surveyMode}
                missionIndex={compareNowIndex}
                modelStageId={nowMission?.modelStageId}
                siteKind={siteKind}
                useMockOrtho={useMockOrtho || surveyMode === 'ortho'}
              />
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - sliderPosition}% 0 0)` }}
              >
                <Scene
                  kind={surveyMode}
                  missionIndex={compareThenIndex}
                  modelStageId={thenMission?.modelStageId}
                  siteKind={siteKind}
                  useMockOrtho={useMockOrtho || surveyMode === 'ortho'}
                />
              </div>
            </>
          )}

          <div className="compare-handle" style={{ left: `${sliderPosition}%` }}>
            <div className="compare-knob">{'<>'}</div>
          </div>

          <div className="compare-tag left-2">{labels.before}</div>
          <div className="compare-tag right-2">{labels.after}</div>

          <div className="absolute bottom-3 left-3 z-30 text-[11px] font-semibold text-white/90">
            <span className="rounded-md bg-slate-900/55 px-2.5 py-1.5 backdrop-blur">
              {thenMission?.label} → {nowMission?.label}
            </span>
          </div>
        </div>
      )}
    </Panel>
  )
}
