import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Mountain, ZoomIn, ZoomOut } from 'lucide-react'
import { Panel } from '@/shared/ui/Panel'
import { useAppStore } from '@/store/appStore'
import { cn } from '@/shared/lib/utils'
import {
  demUrlForMission,
  surveyDemsForProject,
  type SurveyDem,
} from '@/features/comparison/demSource'
import { modelStageForMission } from '@/entities/constructionStages'

type ViewTransform = { scale: number; x: number; y: number }

/** Site Preparation — DEM elevation still with date picker + pan/zoom. */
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
        <DemZoomViewer src={demSrc} label={demLabel} />
      ) : (
        <div className="siteprep-dem">
          <DemEmpty hasCapture={hasCapture || surveyDems} />
        </div>
      )}
    </Panel>
  )
}

function DemZoomViewer({ src, label }: { src: string; label: string }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [transform, setTransform] = useState<ViewTransform>({ scale: 1, x: 0, y: 0 })
  const dragging = useRef(false)
  const last = useRef({ x: 0, y: 0 })

  useEffect(() => {
    setTransform({ scale: 1, x: 0, y: 0 })
  }, [src])

  const fit = useCallback(() => {
    setTransform({ scale: 1, x: 0, y: 0 })
  }, [])

  const zoomAt = useCallback((clientX: number, clientY: number, factor: number) => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const mx = clientX - rect.left
    const my = clientY - rect.top
    setTransform((prev) => {
      const next = Math.min(8, Math.max(1, prev.scale * factor))
      if (next <= 1) return { scale: 1, x: 0, y: 0 }
      const worldX = (mx - prev.x) / prev.scale
      const worldY = (my - prev.y) / prev.scale
      return {
        scale: next,
        x: mx - worldX * next,
        y: my - worldY * next,
      }
    })
  }, [])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const factor = e.deltaY > 0 ? 0.9 : 1.1
      zoomAt(e.clientX, e.clientY, factor)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const onPointerDown = (e: React.PointerEvent) => {
    if (transform.scale <= 1) return
    dragging.current = true
    last.current = { x: e.clientX, y: e.clientY }
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current) return
    const dx = e.clientX - last.current.x
    const dy = e.clientY - last.current.y
    last.current = { x: e.clientX, y: e.clientY }
    setTransform((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }))
  }
  const onPointerUp = () => {
    dragging.current = false
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className="pdf-viewer__icon-btn" title="Fit" onClick={fit}>
          <Maximize2 className="size-3.5" />
        </button>
        <button
          type="button"
          className="pdf-viewer__icon-btn"
          title="Zoom in"
          onClick={() => {
            const el = viewportRef.current
            if (!el) return
            const r = el.getBoundingClientRect()
            zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.25)
          }}
        >
          <ZoomIn className="size-3.5" />
        </button>
        <button
          type="button"
          className="pdf-viewer__icon-btn"
          title="Zoom out"
          onClick={() => {
            const el = viewportRef.current
            if (!el) return
            const r = el.getBoundingClientRect()
            zoomAt(r.left + r.width / 2, r.top + r.height / 2, 0.8)
          }}
        >
          <ZoomOut className="size-3.5" />
        </button>
        <span className="ml-auto text-[10px] font-medium text-slate-400">
          Scroll to zoom{transform.scale > 1 ? ' · drag to pan' : ''} · double-click to fit
        </span>
      </div>

      <div
        ref={viewportRef}
        className="siteprep-dem__viewport"
        data-lenis-prevent
        style={{
          cursor: transform.scale > 1 ? 'grab' : 'zoom-in',
          touchAction: 'none',
          overscrollBehavior: 'contain',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={fit}
      >
        <img
          src={src}
          alt={`Elevation ${label}`}
          className="siteprep-dem__img"
          draggable={false}
          loading="lazy"
          decoding="async"
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            transformOrigin: '0 0',
          }}
        />
      </div>
    </div>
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
