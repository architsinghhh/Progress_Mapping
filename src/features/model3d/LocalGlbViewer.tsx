import { useCallback, useEffect, useMemo, useState } from 'react'
import { SiteModelCanvas } from '@/features/model3d/SiteModelCanvas'
import {
  localGlbAssetDate,
  localGlbAssetForDate,
  localGlbAssetsForProject,
  missionIndexForDate,
  type LocalGlbAsset,
} from '@/features/model3d/modelSource'
import { useAppStore } from '@/store/appStore'
import { Maximize2, Minimize2, RotateCcw, RotateCw } from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import { lockBodyScroll, unlockBodyScroll } from '@/shared/lib/bodyScrollLock'
import {
  ViewerInteractionGate,
  useViewerInteraction,
  useViewerReset,
} from '@/shared/ui/ViewerInteractionGate'

type LocalGlbViewerProps = {
  projectId: string
  siteName?: string
  className?: string
  /** Follow the project timeline date instead of a local default. */
  followTimeline?: boolean
}

/** Local public/.glb viewer — separate from Drive stage pipeline. */
function LocalGlbViewerInner({
  projectId,
  siteName,
  className,
  followTimeline = false,
}: LocalGlbViewerProps) {
  const { active: viewerActive } = useViewerInteraction()
  const assets = useMemo(() => localGlbAssetsForProject(projectId), [projectId])
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const setMissionIndex = useAppStore((s) => s.setMissionIndex)
  const timelineDate = missions[activeMissionIndex]?.date
  const timelineAsset = followTimeline ? localGlbAssetForDate(assets, timelineDate) : undefined
  const [assetId, setAssetId] = useState(timelineAsset?.id ?? assets[0]?.id ?? '')
  const [autoRotate, setAutoRotate] = useState(false)
  const [fitKey, setFitKey] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)

  const resetView = useCallback(() => setFitKey((k) => k + 1), [])
  useViewerReset(resetView)

  useEffect(() => {
    if (followTimeline && timelineAsset) {
      setAssetId(timelineAsset.id)
      return
    }
    if (!assets.some((a) => a.id === assetId)) {
      setAssetId(assets[0]?.id ?? '')
    }
  }, [assets, assetId, followTimeline, timelineAsset])

  const active: LocalGlbAsset | undefined =
    assets.find((a) => a.id === assetId) ?? assets[0]

  useEffect(() => {
    if (!fullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    lockBodyScroll()
    const t = window.setTimeout(() => setFitKey((k) => k + 1), 80)
    return () => {
      window.removeEventListener('keydown', onKey)
      unlockBodyScroll()
      window.clearTimeout(t)
    }
  }, [fullscreen])

  if (!active) {
    return (
      <div
        className={cn(
          'flex h-[320px] items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500',
          className,
        )}
      >
        No local GLB registered for this site.
      </div>
    )
  }

  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden',
        fullscreen
          ? 'fixed inset-0 z-[200] bg-slate-950'
          : 'h-full rounded-2xl border border-slate-200/80 bg-white shadow-sm',
        !fullscreen && className,
      )}
      role={fullscreen ? 'dialog' : undefined}
      aria-modal={fullscreen || undefined}
      aria-label={fullscreen ? `${siteName ?? 'Site'} 3D model fullscreen` : undefined}
    >
      <div
        className={cn(
          'flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-3',
          fullscreen ? 'border-white/10 text-white' : 'border-slate-100',
        )}
      >
        <div className="min-w-0">
          <p
            className={cn(
              'font-display text-sm font-bold',
              fullscreen ? 'text-white' : 'text-slate-900',
            )}
          >
            {siteName ?? 'Site'} · 3D model
          </p>
          <p className={cn('text-[10px]', fullscreen ? 'text-white/60' : 'text-slate-500')}>
            {fullscreen
              ? 'Drag to orbit · scroll to zoom · Escape to exit'
              : active.label}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {assets.length > 1 && (
            <select
              className={cn(
                'rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold outline-none',
                fullscreen
                  ? 'border-white/20 bg-white/10 text-white'
                  : 'border-slate-200 bg-white text-slate-800 focus:border-indigo-400',
              )}
              value={active.id}
              onChange={(e) => {
                const nextId = e.target.value
                setAssetId(nextId)
                const asset = assets.find((a) => a.id === nextId)
                const day = asset ? localGlbAssetDate(asset) : null
                if (day) setMissionIndex(missionIndexForDate(missions, day))
              }}
            >
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={cn(
              'layer-chip inline-flex items-center gap-1',
              autoRotate && 'is-active--amber',
              fullscreen && 'border-white/20 bg-white/10 text-white hover:bg-white/20',
            )}
          >
            <RotateCw
              className={cn('size-3', autoRotate && 'animate-spin')}
              style={{ animationDuration: '2.8s' }}
            />
            Auto-spin
          </button>
          <button
            type="button"
            onClick={() => setFitKey((k) => k + 1)}
            className={cn(
              'layer-chip inline-flex items-center gap-1',
              fullscreen && 'border-white/20 bg-white/10 text-white hover:bg-white/20',
            )}
          >
            <RotateCcw className="size-3" />
            Reset view
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            className={cn(
              'layer-chip inline-flex items-center gap-1',
              fullscreen && 'border-white/20 bg-white/10 text-white hover:bg-white/20',
            )}
            title={fullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen'}
          >
            {fullscreen ? <Minimize2 className="size-3" /> : <Maximize2 className="size-3" />}
            {fullscreen ? 'Exit' : 'Fullscreen'}
          </button>
        </div>
      </div>

      <div
        data-viewer-surface=""
        className={cn(
          'relative min-h-0 w-full flex-1 overflow-hidden bg-[#f3f4f6]',
          !fullscreen && 'model3d-frame model3d-frame--tall m-3 !flex-none',
        )}
      >
        <SiteModelCanvas
          key={active.url}
          modelUrl={active.url}
          label={active.label}
          autoRotate={autoRotate && viewerActive}
          fitKey={fitKey}
          performance="balanced"
          active
          interactionEnabled={viewerActive || fullscreen}
        />
      </div>
    </div>
  )
}

export function LocalGlbViewer(props: LocalGlbViewerProps) {
  return (
    <ViewerInteractionGate label="3D model" className={cn('h-full min-h-0', props.className)}>
      <LocalGlbViewerInner {...props} className="h-full min-h-0" />
    </ViewerInteractionGate>
  )
}
