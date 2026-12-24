import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { RotateCcw } from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import {
  ViewerInteractionGate,
  useViewerInteraction,
  useViewerReset,
} from '@/shared/ui/ViewerInteractionGate'
import { getCachedImageAspect, preloadImage, preloadImages } from '@/shared/lib/preloadImage'
import { usePinchZoom } from '@/shared/lib/usePinchZoom'
import { PpmZoneNameChip, PpmZoneOverlay } from '@/features/comparison/PpmZoneOverlay'
import { clientToPixel, transformToFitPixels } from '@/features/comparison/orthoViewMap'
import {
  usePpmZoneChips,
  usePpmZoneStatuses,
  useVillaFootprints,
  zoneAtPixel,
  zonesOnOrtho,
  type PpmZoneShape,
} from '@/features/comparison/ppmZones'
import { useAppStore } from '@/store/appStore'

function usePpmZonePick() {
  const selectedZoneId = useAppStore((s) => s.selectedFootprintId)
  const selectFootprint = useAppStore((s) => s.selectFootprint)
  const setPpmPopupOpen = useAppStore((s) => s.setPpmPopupOpen)
  const pickZone = (id: string | null) => {
    if (id && id === selectedZoneId) {
      selectFootprint(null)
      setPpmPopupOpen(false)
      return
    }
    selectFootprint(id)
    setPpmPopupOpen(Boolean(id))
  }
  return { selectedZoneId, pickZone }
}

const ZONE_TAP_PX = 5

function zoneShape(shapes: PpmZoneShape[], id: string | null): PpmZoneShape | null {
  if (!id) return null
  return shapes.find((shape) => shape.id === id) ?? null
}

function pickZoneAt(
  clientX: number,
  clientY: number,
  host: HTMLElement,
  transform: Transform,
  image: { w: number; h: number },
  shapes: PpmZoneShape[],
): string | null {
  const pixel = clientToPixel(clientX, clientY, host, transform, image)
  if (!pixel) return null
  return zoneAtPixel(shapes, pixel)?.id ?? null
}

const FIT_SCALE = 1
/** Default: cannot zoom out past fit-to-frame. */
const MIN_ZOOM = 1
const MAX_ZOOM = 24
type OrthoStillProps = {
  src: string | null
  label?: string
  className?: string
  fill?: 'absolute' | 'relative'
  /** Prefer contain so survey pixels are never cropped. */
  objectFit?: 'cover' | 'contain'
  /** Floor for scroll-zoom (1 = fit). */
  minZoom?: number
  scale?: number
  tx?: number
  ty?: number
  onTransformChange?: (t: { scale: number; tx: number; ty: number }) => void
  showReset?: boolean
  onReset?: () => void
  interactive?: boolean
  /** Skip double-click gate — side-by-side / always-on zoom. */
  skipGate?: boolean
  projectId?: string
  zonesOn?: boolean
}

type Transform = { scale: number; tx: number; ty: number }

const identity: Transform = { scale: FIT_SCALE, tx: 0, ty: 0 }

/** Load natural width/height for aspect-fit framing (shared preload cache). */
export function useImageAspect(src: string | null): number | null {
  const [aspect, setAspect] = useState<number | null>(() =>
    src ? getCachedImageAspect(src) : null,
  )

  useEffect(() => {
    if (!src) {
      setAspect(null)
      return
    }
    const cached = getCachedImageAspect(src)
    if (cached != null) {
      setAspect(cached)
      return
    }
    let alive = true
    void preloadImage(src)
      .then((img) => {
        if (!alive) return
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          setAspect(img.naturalWidth / img.naturalHeight)
        }
      })
      .catch(() => {
        if (alive) setAspect(null)
      })
    return () => {
      alive = false
    }
  }, [src])

  return aspect
}

/**
 * Frame uses full panel width; height follows ortho aspect (no side gutters).
 * Only shrinks width for very tall (portrait) orthos so the page stays usable.
 */
export function OrthoAspectFrame({
  aspect,
  className,
  children,
}: {
  aspect: number | null
  className?: string
  children: ReactNode
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const parent = host.parentElement
    if (!parent) return

    const measure = () => {
      const availW = parent.clientWidth
      const cs = getComputedStyle(parent)
      const padX =
        (Number.parseFloat(cs.paddingLeft) || 0) + (Number.parseFloat(cs.paddingRight) || 0)
      const maxW = Math.max(320, availW - padX)
      const a = aspect && aspect > 0.05 ? aspect : 16 / 9
      // Prefer full width so Then/Now spans the panel.
      let w = maxW
      let h = w / a
      const hardMaxH = window.innerHeight * 0.92
      if (h > hardMaxH) {
        h = hardMaxH
        w = h * a
      }
      setBox({ w: Math.round(w), h: Math.round(h) })
    }

    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(parent)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [aspect])

  return (
    <div
      ref={hostRef}
      className={cn('compare-frame relative w-full overflow-hidden', className)}
      style={
        box.w > 0
          ? { width: '100%', maxWidth: '100%', height: box.h }
          : {
              width: '100%',
              aspectRatio: aspect ? `${aspect}` : '16 / 9',
            }
      }
    >
      {children}
    </div>
  )
}

/** Survey orthomosaic still with fit-to-frame, scroll-zoom, drag-pan, reset. */
function OrthoStillInner({
  src,
  label,
  className,
  fill = 'absolute',
  objectFit = 'contain',
  minZoom = MIN_ZOOM,
  scale: scaleProp,
  tx: txProp,
  ty: tyProp,
  onTransformChange,
  showReset = false,
  onReset,
  interactive = true,
  projectId,
  zonesOn = false,
}: OrthoStillProps) {
  const { allowInteract, active: viewerActive, activate } = useViewerInteraction()
  const zoomFloor = Math.max(0.25, minZoom)
  const hostRef = useRef<HTMLDivElement>(null)
  const [hostSize, setHostSize] = useState({ w: 0, h: 0 })
  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(null)
  const footprints = useVillaFootprints(zonesOn ? projectId : undefined)
  const zoneStatuses = usePpmZoneStatuses(zonesOn ? footprints : null)
  const zoneChips = usePpmZoneChips(zonesOn ? footprints : null)
  const { selectedZoneId, pickZone } = usePpmZonePick()
  const ppmZoomKey = useAppStore((s) => s.ppmZoomKey)
  const ppmFocusMode = useAppStore((s) => s.ppmFocusMode)
  const appliedZoom = useRef(0)
  const [local, setLocal] = useState<Transform>(identity)
  const controlled = scaleProp != null
  const scale = controlled ? scaleProp : local.scale
  const tx = controlled ? (txProp ?? 0) : local.tx
  const ty = controlled ? (tyProp ?? 0) : local.ty
  const transformRef = useRef({ scale, tx, ty })
  transformRef.current = { scale, tx, ty }
  const dragging = useRef(false)
  const last = useRef({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const applyRef = useRef<(next: Transform) => void>(() => {})
  const panCleanupRef = useRef<(() => void) | null>(null)
  const allowInteractRef = useRef(allowInteract)
  allowInteractRef.current = allowInteract
  const interactiveRef = useRef(interactive)
  interactiveRef.current = interactive

  useEffect(() => {
    if (!controlled) setLocal(identity)
  }, [src, controlled])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const measure = () => setHostSize({ w: host.clientWidth, h: host.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(host)
    return () => ro.disconnect()
  }, [src])

  useEffect(() => {
    if (!src) {
      setImageSize(null)
      return
    }
    let alive = true
    void preloadImage(src)
      .then((img) => {
        if (!alive) return
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          setImageSize({ w: img.naturalWidth, h: img.naturalHeight })
        }
      })
      .catch(() => {
        if (alive) setImageSize(null)
      })
    return () => {
      alive = false
    }
  }, [src])

  const zoneShapes = zonesOn
    ? zonesOnOrtho(footprints, projectId, src, imageSize, zoneStatuses, zoneChips)
    : []
  const zoneShapesRef = useRef(zoneShapes)
  zoneShapesRef.current = zoneShapes
  const imageSizeRef = useRef(imageSize)
  imageSizeRef.current = imageSize
  const zonesOnRef = useRef(zonesOn)
  zonesOnRef.current = zonesOn

  const apply = useCallback(
    (next: Transform) => {
      transformRef.current = next
      if (controlled) onTransformChange?.(next)
      else setLocal(next)
    },
    [controlled, onTransformChange],
  )
  applyRef.current = apply

  useEffect(() => {
    if (!zonesOn || ppmFocusMode !== 'ortho' || !ppmZoomKey || appliedZoom.current === ppmZoomKey) {
      return
    }
    const host = hostRef.current
    const image = imageSize
    const shape = zoneShapes.find((item) => item.id === selectedZoneId)
    if (!host || !image || !shape || host.clientWidth < 2) return
    appliedZoom.current = ppmZoomKey
    applyRef.current(
      transformToFitPixels(shape.pixels, host.clientWidth, host.clientHeight, image),
    )
  }, [zonesOn, ppmFocusMode, ppmZoomKey, imageSize, hostSize, selectedZoneId, zoneShapes])

  const endPan = useCallback(() => {
    panCleanupRef.current?.()
    panCleanupRef.current = null
    dragging.current = false
    setIsDragging(false)
  }, [])

  const reset = useCallback(() => {
    endPan()
    apply(identity)
    onReset?.()
  }, [apply, endPan, onReset])

  useViewerReset(reset)

  useEffect(() => {
    if (!interactive) return
    const host = hostRef.current
    if (!host) return
    const onWheel = (e: WheelEvent) => {
      if (!allowInteractRef.current()) return
      e.preventDefault()
      e.stopPropagation()
      const rect = host.getBoundingClientRect()
      const mx = e.clientX - rect.left - rect.width / 2
      const my = e.clientY - rect.top - rect.height / 2
      const { scale: s0, tx: tx0, ty: ty0 } = transformRef.current
      const intensity = e.deltaMode === 1 ? 0.045 : e.deltaMode === 2 ? 0.0025 : 0.0016
      const factor = Math.exp(-e.deltaY * intensity)
      const s1 = Math.min(MAX_ZOOM, Math.max(zoomFloor, s0 * factor))
      if (s1 === s0) return
      const k = s1 / s0
      applyRef.current({
        scale: s1,
        tx: mx - k * (mx - tx0),
        ty: my - k * (my - ty0),
      })
    }
    const onDragStart = (e: DragEvent) => e.preventDefault()
    host.addEventListener('wheel', onWheel, { passive: false })
    host.addEventListener('dragstart', onDragStart)
    return () => {
      host.removeEventListener('wheel', onWheel)
      host.removeEventListener('dragstart', onDragStart)
    }
  }, [interactive, zoomFloor])

  const pinchActiveRef = useRef(false)
  const activateRef = useRef(activate)
  activateRef.current = activate
  usePinchZoom(hostRef, {
    enabled: () => interactiveRef.current,
    onPinchStart: () => {
      activateRef.current()
      pinchActiveRef.current = true
      endPan()
    },
    onPinchEnd: () => {
      pinchActiveRef.current = false
    },
    onPinch: ({ factor, clientX, clientY }) => {
      const host = hostRef.current
      if (!host) return
      const rect = host.getBoundingClientRect()
      const mx = clientX - rect.left - rect.width / 2
      const my = clientY - rect.top - rect.height / 2
      const { scale: s0, tx: tx0, ty: ty0 } = transformRef.current
      const s1 = Math.min(MAX_ZOOM, Math.max(zoomFloor, s0 * factor))
      if (s1 === s0) return
      const k = s1 / s0
      applyRef.current({
        scale: s1,
        tx: mx - k * (mx - tx0),
        ty: my - k * (my - ty0),
      })
    },
  })

  useEffect(() => () => endPan(), [endPan])

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (e.button !== 0 && e.button !== 1) return
      if ((e.target as Element | null)?.closest?.('button')) return
      if (pinchActiveRef.current) return
      const middlePan = e.button === 1
      if (middlePan && interactive) activate()
      const canPan = middlePan ? interactive : interactive && viewerActive
      if (!canPan) {
        if (interactive) allowInteract()
        if (!zonesOnRef.current) return
      } else {
        e.preventDefault()
        e.stopPropagation()
      }

      endPan()
      const start = { x: e.clientX, y: e.clientY }
      let panned = false
      if (canPan) {
        dragging.current = true
        setIsDragging(true)
        last.current = start
      }

      const onMove = (ev: PointerEvent) => {
        if (pinchActiveRef.current) return
        if (!panned && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > ZONE_TAP_PX) {
          panned = true
        }
        if (!canPan || !dragging.current) return
        ev.preventDefault()
        const dx = ev.clientX - last.current.x
        const dy = ev.clientY - last.current.y
        last.current = { x: ev.clientX, y: ev.clientY }
        const t = transformRef.current
        applyRef.current({
          scale: t.scale,
          tx: t.tx + dx,
          ty: t.ty + dy,
        })
      }
      const onUp = (ev: PointerEvent) => {
        endPan()
        if (ev.type === 'pointercancel') return
        if (middlePan || panned || pinchActiveRef.current || !zonesOnRef.current) return
        const host = hostRef.current
        const image = imageSizeRef.current
        if (!host || !image) return
        pickZone(
          pickZoneAt(ev.clientX, ev.clientY, host, transformRef.current, image, zoneShapesRef.current),
        )
      }

      window.addEventListener('pointermove', onMove, { passive: false })
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
      panCleanupRef.current = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
      }
    },
    [interactive, allowInteract, viewerActive, activate, endPan],
  )

  const frame = (
    <div
      ref={hostRef}
      className={cn(
        'overflow-hidden bg-[#d6d0c2] select-none',
        fill === 'relative' ? 'relative h-full min-h-0 w-full' : 'absolute inset-0',
        interactive && viewerActive && 'touch-none',
        className,
      )}
      style={{
        cursor: interactive
          ? !viewerActive
            ? 'default'
            : isDragging
              ? 'grabbing'
              : 'grab'
          : undefined,
        // pan-y when idle: page can scroll; browser won't steal pinch (we handle it).
        touchAction: interactive ? (viewerActive ? 'none' : 'pan-y') : undefined,
      }}
      data-lenis-prevent={interactive && viewerActive ? true : undefined}
      onPointerDown={onPointerDown}
      onAuxClick={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {src ? (
        <img
          key={src}
          src={src}
          alt={label ?? 'Ortho'}
          className={cn(
            'pointer-events-none absolute inset-0 h-full w-full origin-center select-none',
            objectFit === 'cover' ? 'object-cover' : 'object-contain',
          )}
          style={{
            transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
            willChange: 'transform',
          }}
          loading="eager"
          decoding="async"
          draggable={false}
        />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="text-sm font-semibold text-slate-700">Survey still pending for this date</p>
          <p className="max-w-xs text-[11px] text-slate-500">
            {label ?? 'This checkpoint'} — drop a dated ortho/DEM still in the project folder.
          </p>
        </div>
      )}
      {zonesOn && imageSize ? (
        <PpmZoneOverlay
          shapes={zoneShapes}
          hostSize={hostSize}
          image={imageSize}
          transform={{ scale, tx, ty }}
          selectedId={selectedZoneId}
        />
      ) : null}
      {zonesOn ? (
        <PpmZoneNameChip
          label={zoneShape(zoneShapes, selectedZoneId)?.label ?? null}
          status={zoneShape(zoneShapes, selectedZoneId)?.status}
          chip={zoneShape(zoneShapes, selectedZoneId)?.chip}
        />
      ) : null}
      {label ? <div className="compare-tag left-2 z-20">{label}</div> : null}
      {src && showReset ? (
        <div className="pointer-events-none absolute right-2 bottom-2 z-30 flex items-center gap-1">
          {viewerActive ? (
            <>
              <button
                type="button"
                className="pointer-events-auto rounded-md bg-slate-900/70 px-2.5 py-1.5 text-[12px] font-bold text-white backdrop-blur hover:bg-slate-900/90"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  if (!allowInteract()) return
                  const { scale: s0, tx: tx0, ty: ty0 } = transformRef.current
                  const s1 = Math.min(MAX_ZOOM, Math.max(zoomFloor, s0 * 1.25))
                  if (s1 === s0) return
                  const k = s1 / s0
                  apply({
                    scale: s1,
                    tx: 0 - k * (0 - tx0),
                    ty: 0 - k * (0 - ty0),
                  })
                }}
                title="Zoom in"
              >
                +
              </button>
              <button
                type="button"
                className="pointer-events-auto rounded-md bg-slate-900/70 px-2.5 py-1.5 text-[12px] font-bold text-white backdrop-blur hover:bg-slate-900/90"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  if (!allowInteract()) return
                  const { scale: s0, tx: tx0, ty: ty0 } = transformRef.current
                  const s1 = Math.min(MAX_ZOOM, Math.max(zoomFloor, s0 / 1.25))
                  if (s1 === s0) return
                  const k = s1 / s0
                  apply({
                    scale: s1,
                    tx: 0 - k * (0 - tx0),
                    ty: 0 - k * (0 - ty0),
                  })
                }}
                title="Zoom out"
              >
                −
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="pointer-events-auto inline-flex items-center gap-1 rounded-md bg-slate-900/60 px-2 py-1.5 text-[10px] font-semibold text-white backdrop-blur hover:bg-slate-900/80"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              reset()
            }}
            title="Reset zoom / pan"
          >
            <RotateCcw className="size-3" />
            Reset
          </button>
        </div>
      ) : null}
    </div>
  )

  return frame
}

/** Survey orthomosaic still — double-click to arm zoom/pan when interactive. */
export function OrthoStill(props: OrthoStillProps) {
  const fill = props.fill ?? 'absolute'
  if (props.interactive === false || props.skipGate) {
    return <OrthoStillInner {...props} interactive={props.interactive !== false} />
  }
  // Gate always adds `relative`; nesting absolute+relative collapses height (img h=0).
  // Fill the frame with an outer absolute shell, then size the gate to 100%.
  return (
    <div
      className={
        fill === 'relative' ? 'relative h-full min-h-0 w-full' : 'absolute inset-0 min-h-0 min-w-0'
      }
    >
      <ViewerInteractionGate label="survey view" className="h-full w-full">
        <OrthoStillInner {...props} fill="relative" />
      </ViewerInteractionGate>
    </div>
  )
}

function SideStillPane({
  src,
  label,
  aspect,
  projectId,
  zonesOn,
}: {
  src: string | null
  label: string
  aspect: number | null
  projectId?: string
  zonesOn?: boolean
}) {
  const [ready, setReady] = useState(() => Boolean(src && getCachedImageAspect(src)))
  const [error, setError] = useState(false)

  useEffect(() => {
    setError(false)
    if (!src) {
      setReady(false)
      return
    }
    if (getCachedImageAspect(src) != null) {
      setReady(true)
      return
    }
    setReady(false)
    let alive = true
    void preloadImage(src)
      .then(() => {
        if (alive) setReady(true)
      })
      .catch(() => {
        if (alive) setError(true)
      })
    return () => {
      alive = false
    }
  }, [src])

  return (
    <OrthoAspectFrame aspect={aspect} className="compare-frame--static min-h-[280px]">
      <OrthoStill
        src={src}
        label={label}
        objectFit="contain"
        showReset
        projectId={projectId}
        zonesOn={zonesOn}
      />
      {!ready && src && !error ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#d6d0c2]/75 text-[11px] font-semibold text-slate-600">
          Loading {label}…
        </div>
      ) : null}
      {error ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-rose-50/90 px-4 text-center text-[11px] text-rose-800">
          Could not load {label}
        </div>
      ) : null}
    </OrthoAspectFrame>
  )
}

export function OrthoStillSideBySide({
  thenSrc,
  nowSrc,
  thenLabel,
  nowLabel,
  projectId,
  zonesOn,
}: {
  thenSrc: string | null
  nowSrc: string | null
  thenLabel: string
  nowLabel: string
  projectId?: string
  zonesOn?: boolean
}) {
  const thenAspect = useImageAspect(thenSrc)
  const nowAspect = useImageAspect(nowSrc)
  const aspect = thenAspect ?? nowAspect ?? 16 / 9

  useEffect(() => {
    preloadImages([thenSrc, nowSrc])
  }, [thenSrc, nowSrc])

  return (
    <div className="grid min-h-0 w-full grid-cols-1 gap-3 lg:grid-cols-2">
      <SideStillPane
        src={thenSrc}
        label={thenLabel}
        aspect={thenAspect ?? aspect}
        projectId={projectId}
        zonesOn={zonesOn}
      />
      <SideStillPane
        src={nowSrc}
        label={nowLabel}
        aspect={nowAspect ?? aspect}
        projectId={projectId}
        zonesOn={zonesOn}
      />
    </div>
  )
}

type OrthoStillSliderProps = {
  thenSrc: string | null
  nowSrc: string | null
  sliderPosition: number
  thenLabel?: string
  nowLabel?: string
  rangeLabel?: string
  onSliderPosition?: (pct: number) => void
  projectId?: string
  zonesOn?: boolean
}

export function OrthoStillSlider(props: OrthoStillSliderProps) {
  return (
    <ViewerInteractionGate label="compare slider" className="relative min-h-0 w-full">
      <OrthoStillSliderInner {...props} />
    </ViewerInteractionGate>
  )
}

function OrthoStillSliderInner({
  thenSrc,
  nowSrc,
  sliderPosition,
  thenLabel,
  nowLabel,
  rangeLabel,
  onSliderPosition,
  projectId,
  zonesOn = false,
}: OrthoStillSliderProps) {
  const [t, setT] = useState<Transform>(identity)
  const tRef = useRef(t)
  tRef.current = t
  const thenAspect = useImageAspect(thenSrc)
  const nowAspect = useImageAspect(nowSrc)
  const aspect =
    thenAspect && nowAspect ? Math.max(thenAspect, nowAspect) : (thenAspect ?? nowAspect)
  const trackRef = useRef<HTMLDivElement>(null)
  const [hostSize, setHostSize] = useState({ w: 0, h: 0 })
  const [thenSize, setThenSize] = useState<{ w: number; h: number } | null>(null)
  const [nowSize, setNowSize] = useState<{ w: number; h: number } | null>(null)
  const footprints = useVillaFootprints(zonesOn ? projectId : undefined)
  const zoneStatuses = usePpmZoneStatuses(zonesOn ? footprints : null)
  const zoneChips = usePpmZoneChips(zonesOn ? footprints : null)
  const { selectedZoneId, pickZone } = usePpmZonePick()
  const ppmZoomKey = useAppStore((s) => s.ppmZoomKey)
  const ppmFocusMode = useAppStore((s) => s.ppmFocusMode)
  const appliedZoom = useRef(0)
  const sliderDragging = useRef(false)
  const panDragging = useRef(false)
  const last = useRef({ x: 0, y: 0 })
  const tapStart = useRef({ x: 0, y: 0 })
  const tapMoved = useRef(false)
  const sliderPositionRef = useRef(sliderPosition)
  sliderPositionRef.current = sliderPosition
  const [nowReady, setNowReady] = useState(false)
  const [thenReady, setThenReady] = useState(false)
  const [nowError, setNowError] = useState(false)
  const [thenError, setThenError] = useState(false)

  useEffect(() => {
    setT(identity)
  }, [thenSrc, nowSrc])

  useEffect(() => {
    const host = trackRef.current
    if (!host) return
    const measure = () => setHostSize({ w: host.clientWidth, h: host.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(host)
    return () => ro.disconnect()
  }, [thenSrc, nowSrc])

  useEffect(() => {
    if (!thenSrc) {
      setThenSize(null)
      return
    }
    let alive = true
    void preloadImage(thenSrc)
      .then((img) => {
        if (!alive) return
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          setThenSize({ w: img.naturalWidth, h: img.naturalHeight })
        }
      })
      .catch(() => {
        if (alive) setThenSize(null)
      })
    return () => {
      alive = false
    }
  }, [thenSrc])

  useEffect(() => {
    if (!nowSrc) {
      setNowSize(null)
      return
    }
    let alive = true
    void preloadImage(nowSrc)
      .then((img) => {
        if (!alive) return
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          setNowSize({ w: img.naturalWidth, h: img.naturalHeight })
        }
      })
      .catch(() => {
        if (alive) setNowSize(null)
      })
    return () => {
      alive = false
    }
  }, [nowSrc])

  const thenZones = zonesOn
    ? zonesOnOrtho(footprints, projectId, thenSrc, thenSize, zoneStatuses, zoneChips)
    : []
  const nowZones = zonesOn
    ? zonesOnOrtho(footprints, projectId, nowSrc, nowSize, zoneStatuses, zoneChips)
    : []
  const thenZonesRef = useRef(thenZones)
  thenZonesRef.current = thenZones
  const nowZonesRef = useRef(nowZones)
  nowZonesRef.current = nowZones
  const thenSizeRef = useRef(thenSize)
  thenSizeRef.current = thenSize
  const nowSizeRef = useRef(nowSize)
  nowSizeRef.current = nowSize
  const zonesOnRef = useRef(zonesOn)
  zonesOnRef.current = zonesOn

  useEffect(() => {
    if (!zonesOn || ppmFocusMode !== 'ortho' || !ppmZoomKey || appliedZoom.current === ppmZoomKey) {
      return
    }
    const host = trackRef.current
    const image = nowSize ?? thenSize
    const shape =
      nowZones.find((item) => item.id === selectedZoneId) ??
      thenZones.find((item) => item.id === selectedZoneId)
    if (!host || !image || !shape || host.clientWidth < 2) return
    appliedZoom.current = ppmZoomKey
    setT(transformToFitPixels(shape.pixels, host.clientWidth, host.clientHeight, image))
  }, [
    zonesOn,
    ppmFocusMode,
    ppmZoomKey,
    nowSize,
    thenSize,
    hostSize,
    selectedZoneId,
    nowZones,
    thenZones,
  ])

  useEffect(() => {
    setNowError(false)
    if (!nowSrc) {
      setNowReady(false)
      return
    }
    if (getCachedImageAspect(nowSrc) != null) {
      setNowReady(true)
      return
    }
    setNowReady(false)
    let alive = true
    void preloadImage(nowSrc)
      .then(() => {
        if (alive) setNowReady(true)
      })
      .catch(() => {
        if (alive) setNowError(true)
      })
    return () => {
      alive = false
    }
  }, [nowSrc])

  useEffect(() => {
    setThenError(false)
    if (!thenSrc) {
      setThenReady(false)
      return
    }
    if (getCachedImageAspect(thenSrc) != null) {
      setThenReady(true)
      return
    }
    setThenReady(false)
    let alive = true
    void preloadImage(thenSrc)
      .then(() => {
        if (alive) setThenReady(true)
      })
      .catch(() => {
        if (alive) setThenError(true)
      })
    return () => {
      alive = false
    }
  }, [thenSrc])

  const { allowInteract, active: viewerActive, activate } = useViewerInteraction()
  const allowInteractRef = useRef(allowInteract)
  allowInteractRef.current = allowInteract
  const activateRef = useRef(activate)
  activateRef.current = activate
  useViewerReset(() => setT({ ...identity }))

  useEffect(() => {
    const host = trackRef.current
    if (!host) return
    const onWheel = (e: WheelEvent) => {
      if (!allowInteract()) return
      e.preventDefault()
      e.stopPropagation()
      const rect = host.getBoundingClientRect()
      const mx = e.clientX - rect.left - rect.width / 2
      const my = e.clientY - rect.top - rect.height / 2
      const { scale: s0, tx: tx0, ty: ty0 } = tRef.current
      const intensity = e.deltaMode === 1 ? 0.045 : e.deltaMode === 2 ? 0.0025 : 0.0016
      const factor = Math.exp(-e.deltaY * intensity)
      const s1 = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s0 * factor))
      if (s1 === s0) return
      const k = s1 / s0
      setT({
        scale: s1,
        tx: mx - k * (mx - tx0),
        ty: my - k * (my - ty0),
      })
    }
    host.addEventListener('wheel', onWheel, { passive: false })
    return () => host.removeEventListener('wheel', onWheel)
  }, [allowInteract])

  const pinchActiveRef = useRef(false)
  usePinchZoom(trackRef, {
    enabled: () => true,
    onPinchStart: () => {
      activateRef.current()
      pinchActiveRef.current = true
      panDragging.current = false
      sliderDragging.current = false
    },
    onPinchEnd: () => {
      pinchActiveRef.current = false
    },
    onPinch: ({ factor, clientX, clientY }) => {
      const host = trackRef.current
      if (!host) return
      const rect = host.getBoundingClientRect()
      const mx = clientX - rect.left - rect.width / 2
      const my = clientY - rect.top - rect.height / 2
      const { scale: s0, tx: tx0, ty: ty0 } = tRef.current
      const s1 = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s0 * factor))
      if (s1 === s0) return
      const k = s1 / s0
      setT({
        scale: s1,
        tx: mx - k * (mx - tx0),
        ty: my - k * (my - ty0),
      })
    },
  })

  const moveSliderTo = (clientX: number) => {
    const el = trackRef.current
    if (!el || !onSliderPosition) return
    const rect = el.getBoundingClientRect()
    const pct = ((clientX - rect.left) / rect.width) * 100
    onSliderPosition(Math.min(98, Math.max(2, pct)))
  }

  const resetView = () => setT({ ...identity })

  const imgStyle = {
    transform: `translate3d(${t.tx}px, ${t.ty}px, 0) scale(${t.scale})`,
    willChange: 'transform' as const,
  }

  return (
    <OrthoAspectFrame aspect={aspect}>
      <div
        ref={trackRef}
        className="absolute inset-0 select-none bg-[#d6d0c2]"
        data-lenis-prevent={viewerActive ? true : undefined}
        style={{
          cursor: panDragging.current ? 'grabbing' : viewerActive ? 'grab' : 'default',
          touchAction: viewerActive ? 'none' : 'pan-y',
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 && e.button !== 1) return
          if (pinchActiveRef.current) return
          if ((e.target as Element | null)?.closest?.('button')) return
          if (e.button === 0 && (e.target as Element | null)?.closest?.('.compare-handle')) {
            if (!onSliderPosition) return
            sliderDragging.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            moveSliderTo(e.clientX)
            return
          }
          const middlePan = e.button === 1
          if (middlePan) {
            e.preventDefault()
            activate()
          }
          const canPan = middlePan || viewerActive
          if (!canPan) {
            allowInteract()
            if (!zonesOnRef.current) return
          }
          tapStart.current = { x: e.clientX, y: e.clientY }
          tapMoved.current = middlePan
          if (canPan) {
            panDragging.current = true
            last.current = { x: e.clientX, y: e.clientY }
          }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onAuxClick={(e) => e.preventDefault()}
        onPointerMove={(e) => {
          if (pinchActiveRef.current) return
          if (sliderDragging.current) {
            moveSliderTo(e.clientX)
            return
          }
          if (
            !tapMoved.current &&
            Math.hypot(e.clientX - tapStart.current.x, e.clientY - tapStart.current.y) > ZONE_TAP_PX
          ) {
            tapMoved.current = true
          }
          if (!panDragging.current) return
          const dx = e.clientX - last.current.x
          const dy = e.clientY - last.current.y
          last.current = { x: e.clientX, y: e.clientY }
          setT((prev) => ({ ...prev, tx: prev.tx + dx, ty: prev.ty + dy }))
        }}
        onPointerUp={(e) => {
          const wasSlider = sliderDragging.current
          sliderDragging.current = false
          panDragging.current = false
          if (wasSlider || tapMoved.current || pinchActiveRef.current || !zonesOnRef.current) return
          const host = trackRef.current
          if (!host) return
          const rect = host.getBoundingClientRect()
          const onThen = ((e.clientX - rect.left) / rect.width) * 100 < sliderPositionRef.current
          const image = onThen ? thenSizeRef.current : nowSizeRef.current
          const shapes = onThen ? thenZonesRef.current : nowZonesRef.current
          if (!image) return
          pickZone(pickZoneAt(e.clientX, e.clientY, host, tRef.current, image, shapes))
        }}
        onPointerCancel={() => {
          sliderDragging.current = false
          panDragging.current = false
          tapMoved.current = true
        }}
        onLostPointerCapture={() => {
          sliderDragging.current = false
          panDragging.current = false
        }}
      >
        {/* Now = full base layer (right of wipe). key=src drops stale ortho when switching to DEM. */}
        {nowSrc && nowReady && !nowError ? (
          <img
            key={nowSrc}
            src={nowSrc}
            alt={nowLabel ?? 'Now'}
            className="pointer-events-none absolute inset-0 h-full w-full origin-center object-contain"
            style={imgStyle}
            draggable={false}
            decoding="async"
          />
        ) : null}
        {nowSrc && !nowReady && !nowError ? (
          <div
            className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center bg-[#d6d0c2] text-[11px] font-semibold text-slate-600"
            style={{ clipPath: `inset(0 0 0 ${sliderPosition}%)` }}
          >
            <span className="rounded-md bg-white/85 px-2 py-1 shadow-sm">
              Loading {nowLabel ?? 'Now'}…
            </span>
          </div>
        ) : null}
        {nowError ? (
          <div
            className="absolute inset-0 z-[5] flex items-center justify-center bg-rose-50/90 px-4 text-center text-[11px] text-rose-800"
            style={{ clipPath: `inset(0 0 0 ${sliderPosition}%)` }}
          >
            Could not load {nowLabel ?? 'Now'} survey still
          </div>
        ) : null}

        {/* Then = clipped left of wipe */}
        <div
          className="absolute inset-0 z-[1] overflow-hidden bg-[#d6d0c2]"
          style={{ clipPath: `inset(0 ${100 - sliderPosition}% 0 0)` }}
        >
          {thenSrc && thenReady && !thenError ? (
            <img
              key={thenSrc}
              src={thenSrc}
              alt={thenLabel ?? 'Then'}
              className="pointer-events-none absolute inset-0 h-full w-full origin-center object-contain"
              style={imgStyle}
              draggable={false}
              decoding="async"
            />
          ) : null}
          {thenSrc && !thenReady && !thenError ? (
            <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center text-[11px] font-semibold text-slate-600">
              <span className="rounded-md bg-white/85 px-2 py-1 shadow-sm">
                Loading {thenLabel ?? 'Then'}…
              </span>
            </div>
          ) : null}
          {thenError ? (
            <div className="absolute inset-0 z-[5] flex items-center justify-center bg-rose-50/90 px-4 text-center text-[11px] text-rose-800">
              Could not load {thenLabel ?? 'Then'} survey still
            </div>
          ) : null}
        </div>

        {zonesOn && nowSize ? (
          <PpmZoneOverlay
            shapes={nowZones}
            hostSize={hostSize}
            image={nowSize}
            transform={t}
            selectedId={selectedZoneId}
            clipPath={`inset(0 0 0 ${sliderPosition}%)`}
          />
        ) : null}
        {zonesOn && thenSize ? (
          <PpmZoneOverlay
            shapes={thenZones}
            hostSize={hostSize}
            image={thenSize}
            transform={t}
            selectedId={selectedZoneId}
            clipPath={`inset(0 ${100 - sliderPosition}% 0 0)`}
          />
        ) : null}
        {zonesOn ? (
          <PpmZoneNameChip
            label={
              zoneShape(nowZones, selectedZoneId)?.label ??
              zoneShape(thenZones, selectedZoneId)?.label ??
              null
            }
            status={
              zoneShape(nowZones, selectedZoneId)?.status ??
              zoneShape(thenZones, selectedZoneId)?.status
            }
            chip={
              zoneShape(nowZones, selectedZoneId)?.chip ??
              zoneShape(thenZones, selectedZoneId)?.chip
            }
          />
        ) : null}

        <div className="compare-handle" style={{ left: `${sliderPosition}%` }}>
          <div className="compare-knob">{'<>'}</div>
        </div>

        {thenLabel ? <div className="compare-tag left-2 z-20">{thenLabel}</div> : null}
        {nowLabel ? <div className="compare-tag right-2 z-20">{nowLabel}</div> : null}

        {rangeLabel ? (
          <div className="absolute bottom-3 left-3 z-30 text-[11px] font-semibold text-white/90">
            <span className="rounded-md bg-slate-900/55 px-2.5 py-1.5 backdrop-blur">
              {rangeLabel}
            </span>
          </div>
        ) : null}

        <button
          type="button"
          className="absolute right-3 bottom-3 z-40 inline-flex items-center gap-1 rounded-md bg-slate-900/70 px-2.5 py-1.5 text-[10px] font-semibold text-white backdrop-blur hover:bg-slate-900/90"
          onPointerDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
          }}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            resetView()
          }}
          title="Reset zoom / pan"
        >
          <RotateCcw className="size-3" />
          Reset view
        </button>
      </div>
    </OrthoAspectFrame>
  )
}
