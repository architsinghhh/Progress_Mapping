import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Pentagon, RotateCcw, Ruler, Save, Undo2 } from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import { preloadImage } from '@/shared/lib/preloadImage'
import { usePinchZoom } from '@/shared/lib/usePinchZoom'
import { OrthoAspectFrame, useImageAspect } from '@/features/comparison/OrthoStillPair'
import { PpmZoneNameChip, PpmZoneOverlay } from '@/features/comparison/PpmZoneOverlay'
import {
  clientToPixel,
  pixelToHost,
  type NaturalSize,
  type Transform,
} from '@/features/comparison/orthoViewMap'
import { usePpmZoneChips, usePpmZoneStatuses, useVillaFootprints, zoneAtPixel, zoneSnapCorners, zonesOnOrtho } from '@/features/comparison/ppmZones'
import { useAppStore } from '@/store/appStore'
import {
  calibratedToPixel,
  centreGsdM,
  formatAreaM2,
  formatMetres,
  georefForOrthoUrl,
  georefMatchesImage,
  pixelToCalibrated,
  polygonAreaM2,
  polygonPerimeterM,
  polylineLengthM,
  segmentLengthM,
  segmentLengthsM,
  type ImagePixel,
  type OrthoGeoref,
} from '@/features/comparison/orthoGeoref'

type MeasureTool = 'pan' | 'distance' | 'area'
type SavedMeasure = {
  id: string
  kind: 'distance' | 'area'
  points: ImagePixel[]
  closed: boolean
}

const identity: Transform = { scale: 1, tx: 0, ty: 0 }
const MIN_ZOOM = 1
const MAX_ZOOM = 24
const DRAG_PX = 5
const CLOSE_PX = 12
const SNAP_HOST_PX = 14
const VERTEX_HOST_PX = 11
const MEASURE_COLORS = ['#0f766e', '#b45309', '#1d4ed8', '#9f1239', '#6d28d9', '#0f766e']

function measureStoreKey(projectId: string) {
  return `pm.ppmMeasures.${projectId}`
}

function useNaturalSize(src: string | null): NaturalSize | null {
  const [size, setSize] = useState<NaturalSize | null>(null)

  useEffect(() => {
    if (!src) {
      setSize(null)
      return
    }
    let alive = true
    setSize(null)
    void preloadImage(src)
      .then((img) => {
        if (!alive) return
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          setSize({ w: img.naturalWidth, h: img.naturalHeight })
        }
      })
      .catch(() => {
        if (alive) setSize(null)
      })
    return () => {
      alive = false
    }
  }, [src])

  return size
}

function nearlySame(a: ImagePixel, b: ImagePixel): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < 0.75
}

function newMeasureId(): string {
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function readSavedMeasures(projectId: string | undefined): SavedMeasure[] {
  if (!projectId || typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(measureStoreKey(projectId))
    if (!raw) return []
    const parsed = JSON.parse(raw) as { items?: SavedMeasure[] }
    if (!Array.isArray(parsed.items)) return []
    return parsed.items.filter(
      (item) =>
        item &&
        (item.kind === 'distance' || item.kind === 'area') &&
        Array.isArray(item.points) &&
        item.points.length >= 2,
    )
  } catch {
    return []
  }
}

function writeSavedMeasures(projectId: string, items: SavedMeasure[]) {
  localStorage.setItem(
    measureStoreKey(projectId),
    JSON.stringify({ projectId, updatedAt: new Date().toISOString(), items }),
  )
}

function toViewPixel(stored: ImagePixel, georef: OrthoGeoref | null): ImagePixel {
  return georef ? calibratedToPixel(georef, stored) : stored
}

function toStoredPixel(view: ImagePixel, georef: OrthoGeoref | null): ImagePixel {
  return georef ? pixelToCalibrated(georef, view) : view
}

function viewPoints(points: ImagePixel[], georef: OrthoGeoref | null): ImagePixel[] {
  return points.map((p) => toViewPixel(p, georef))
}

function measureSummary(
  item: SavedMeasure,
  georef: OrthoGeoref | null,
): { title: string; detail: string } {
  if (!georef) return { title: item.kind === 'area' ? 'Area' : 'Distance', detail: 'Scale pending' }
  const pixels = viewPoints(item.points, georef)
  if (item.kind === 'distance') {
    return { title: 'Distance', detail: formatMetres(polylineLengthM(georef, pixels)) }
  }
  const area = polygonAreaM2(georef, pixels)
  const peri = polygonPerimeterM(georef, pixels)
  return {
    title: 'Area',
    detail: `${area != null ? formatAreaM2(area) : '—'} · ${formatMetres(peri)}`,
  }
}

type OrthoMeasureViewProps = {
  projectId: string | undefined
  src: string | null
  label: string
  zonesOn: boolean
  snapOn: boolean
  saved: SavedMeasure[]
  onSavedChange: (items: SavedMeasure[]) => void
  thenSrc: string | null
  nowSrc: string | null
  thenLabel: string
  nowLabel: string
}

export function OrthoMeasureView({
  projectId,
  src,
  label,
  zonesOn,
  snapOn,
  saved,
  onSavedChange,
  thenSrc,
  nowSrc,
  thenLabel,
  nowLabel,
}: OrthoMeasureViewProps) {
  const aspect = useImageAspect(src)
  const image = useNaturalSize(src)
  const footprints = useVillaFootprints(projectId)
  const zoneStatuses = usePpmZoneStatuses(footprints)
  const zoneChips = usePpmZoneChips(footprints)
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
  const hostRef = useRef<HTMLDivElement>(null)
  const [hostSize, setHostSize] = useState({ w: 0, h: 0 })
  const [transform, setTransform] = useState<Transform>(identity)
  const transformRef = useRef(transform)
  transformRef.current = transform
  const [tool, setTool] = useState<MeasureTool>('distance')
  const [measureKind, setMeasureKind] = useState<'distance' | 'area'>('distance')
  const [points, setPoints] = useState<ImagePixel[]>([])
  const [closed, setClosed] = useState(false)
  const [hover, setHover] = useState<ImagePixel | null>(null)
  const [snapHint, setSnapHint] = useState<ImagePixel | null>(null)
  const [dragging, setDragging] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const panCleanupRef = useRef<(() => void) | null>(null)
  const pinchActiveRef = useRef(false)
  const draftRef = useRef({ points, closed, measureKind, tool })
  draftRef.current = { points, closed, measureKind, tool }
  const savedRef = useRef(saved)
  savedRef.current = saved

  const georef = useMemo(() => georefForOrthoUrl(projectId, src), [projectId, src])
  const scaled =
    georef && image && georefMatchesImage(georef, image.w, image.h) ? georef : null
  const thenGeoref = useMemo(() => georefForOrthoUrl(projectId, thenSrc), [projectId, thenSrc])
  const nowGeoref = useMemo(() => georefForOrthoUrl(projectId, nowSrc), [projectId, nowSrc])

  const zoneShapes = useMemo(
    () => zonesOnOrtho(footprints, projectId, src, image, zoneStatuses, zoneChips),
    [footprints, projectId, src, image, zoneStatuses, zoneChips],
  )
  const snapCorners = useMemo(() => zoneSnapCorners(zoneShapes), [zoneShapes])
  const zoneShapesRef = useRef(zoneShapes)
  zoneShapesRef.current = zoneShapes
  const zonesOnRef = useRef(zonesOn)
  zonesOnRef.current = zonesOn

  useEffect(() => {
    setHover(null)
    setSnapHint(null)
    setTransform(identity)
  }, [src])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const measure = () => {
      setHostSize({ w: host.clientWidth, h: host.clientHeight })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(host)
    return () => ro.disconnect()
  }, [src, aspect])

  const applyTransform = useCallback((next: Transform) => {
    transformRef.current = next
    setTransform(next)
  }, [])

  const zoomAt = useCallback(
    (clientX: number, clientY: number, factor: number) => {
      const host = hostRef.current
      if (!host) return
      const rect = host.getBoundingClientRect()
      const mx = clientX - rect.left - rect.width / 2
      const my = clientY - rect.top - rect.height / 2
      const { scale: s0, tx: tx0, ty: ty0 } = transformRef.current
      const s1 = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s0 * factor))
      if (s1 === s0) return
      const k = s1 / s0
      applyTransform({
        scale: s1,
        tx: mx - k * (mx - tx0),
        ty: my - k * (my - ty0),
      })
    },
    [applyTransform],
  )

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const intensity = e.deltaMode === 1 ? 0.045 : e.deltaMode === 2 ? 0.0025 : 0.0016
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * intensity))
    }
    const onDragStart = (e: DragEvent) => e.preventDefault()
    host.addEventListener('wheel', onWheel, { passive: false })
    host.addEventListener('dragstart', onDragStart)
    return () => {
      host.removeEventListener('wheel', onWheel)
      host.removeEventListener('dragstart', onDragStart)
    }
  }, [zoomAt, src])

  usePinchZoom(hostRef, {
    enabled: () => Boolean(src),
    onPinchStart: () => {
      pinchActiveRef.current = true
    },
    onPinchEnd: () => {
      pinchActiveRef.current = false
    },
    onPinch: ({ factor, clientX, clientY }) => {
      zoomAt(clientX, clientY, factor)
    },
  })

  const endPan = useCallback(() => {
    panCleanupRef.current?.()
    panCleanupRef.current = null
    setDragging(false)
  }, [])

  useEffect(() => () => endPan(), [endPan])

  const snapViewPixel = useCallback(
    (pixel: ImagePixel): ImagePixel => {
      const host = hostRef.current
      if (!snapOn || !host || !image || snapCorners.length === 0) return pixel
      const here = pixelToHost(pixel, host.clientWidth, host.clientHeight, image, transformRef.current)
      let best: ImagePixel | null = null
      let bestD = SNAP_HOST_PX
      for (const corner of snapCorners) {
        const at = pixelToHost(corner, host.clientWidth, host.clientHeight, image, transformRef.current)
        const d = Math.hypot(at.x - here.x, at.y - here.y)
        if (d <= bestD) {
          bestD = d
          best = corner
        }
      }
      return best ?? pixel
    },
    [snapOn, image, snapCorners],
  )

  const hitVertex = useCallback(
    (clientX: number, clientY: number): { scope: 'draft' | 'saved'; id?: string; index: number } | null => {
      const host = hostRef.current
      if (!host || !image) return null
      const rect = host.getBoundingClientRect()
      const hx = ((clientX - rect.left) / rect.width) * host.clientWidth
      const hy = ((clientY - rect.top) / rect.height) * host.clientHeight
      const check = (stored: ImagePixel[], scope: 'draft' | 'saved', id?: string) => {
        for (let i = stored.length - 1; i >= 0; i--) {
          const view = toViewPixel(stored[i]!, scaled)
          const at = pixelToHost(view, host.clientWidth, host.clientHeight, image, transformRef.current)
          if (Math.hypot(at.x - hx, at.y - hy) <= VERTEX_HOST_PX) {
            return { scope, id, index: i }
          }
        }
        return null
      }
      const draftHit = check(draftRef.current.points, 'draft')
      if (draftHit) return draftHit
      for (let s = savedRef.current.length - 1; s >= 0; s--) {
        const item = savedRef.current[s]!
        const savedHit = check(item.points, 'saved', item.id)
        if (savedHit) return savedHit
      }
      return null
    },
    [image, scaled],
  )

  const undoPoint = useCallback(() => {
    setClosed(false)
    setPoints((prev) => prev.slice(0, -1))
  }, [])

  const clearDraft = useCallback(() => {
    setPoints([])
    setClosed(false)
    setHover(null)
    setSnapHint(null)
  }, [])

  const commitDraft = useCallback(() => {
    const draft = draftRef.current
    const ready =
      draft.measureKind === 'distance' ? draft.points.length >= 2 : draft.points.length >= 3
    if (!ready) return false
    const next: SavedMeasure = {
      id: newMeasureId(),
      kind: draft.measureKind,
      points: draft.points,
      closed: true,
    }
    onSavedChange([...savedRef.current, next])
    setPoints([])
    setClosed(false)
    setHover(null)
    setSnapHint(null)
    return true
  }, [onSavedChange])

  const finishMeasure = useCallback(() => {
    commitDraft()
  }, [commitDraft])

  const stopMarking = useCallback(
    (e: { preventDefault: () => void }) => {
      e.preventDefault()
      finishMeasure()
    },
    [finishMeasure],
  )

  const closeDraftAsPolygon = useCallback(() => {
    if (draftRef.current.points.length < 3) return false
    draftRef.current = { ...draftRef.current, measureKind: 'area', closed: true }
    setMeasureKind('area')
    setTool('area')
    return commitDraft()
  }, [commitDraft])

  const nearFirstDraftPoint = useCallback(
    (pixel: ImagePixel) => {
      const draft = draftRef.current.points
      if (draft.length < 3) return false
      const host = hostRef.current
      if (!host || !image) return false
      const first = toViewPixel(draft[0]!, scaled)
      const a = pixelToHost(first, host.clientWidth, host.clientHeight, image, transformRef.current)
      const b = pixelToHost(pixel, host.clientWidth, host.clientHeight, image, transformRef.current)
      return Math.hypot(a.x - b.x, a.y - b.y) <= CLOSE_PX
    },
    [image, scaled],
  )

  const addPoint = useCallback(
    (pixel: ImagePixel) => {
      if (tool === 'pan') return
      const snapped = snapViewPixel(pixel)
      const stored = toStoredPixel(snapped, scaled)
      if (closed) {
        setClosed(false)
        setPoints([stored])
        return
      }
      if (nearFirstDraftPoint(snapped)) {
        closeDraftAsPolygon()
        return
      }
      setPoints((prev) => {
        const last = prev[prev.length - 1]
        if (last && nearlySame(toViewPixel(last, scaled), snapped)) return prev
        const next = [...prev, stored]
        draftRef.current = { ...draftRef.current, points: next }
        return next
      })
    },
    [tool, closed, snapViewPixel, scaled, nearFirstDraftPoint, closeDraftAsPolygon],
  )

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if ((e.button !== 0 && e.button !== 1) || !src || !image) return
      if ((e.target as Element | null)?.closest?.('button')) return
      if (pinchActiveRef.current) return
      e.preventDefault()
      e.stopPropagation()
      hostRef.current?.focus({ preventScroll: true })

      const middlePan = e.button === 1
      const vertex = middlePan ? null : hitVertex(e.clientX, e.clientY)
      const start = { x: e.clientX, y: e.clientY }
      let panned = middlePan
      let movedVertex = false
      let last = start
      endPan()
      if (middlePan) setDragging(true)

      const onMove = (ev: PointerEvent) => {
        if (pinchActiveRef.current) return
        const dx = ev.clientX - last.x
        const dy = ev.clientY - last.y
        if (vertex) {
          if (!movedVertex && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > DRAG_PX) {
            movedVertex = true
            setDragging(true)
          }
          if (!movedVertex) return
          ev.preventDefault()
          const host = hostRef.current
          if (!host) return
          const raw = clientToPixel(ev.clientX, ev.clientY, host, transformRef.current, image)
          if (!raw) return
          const snapped = snapViewPixel(raw)
          const stored = toStoredPixel(snapped, scaled)
          setSnapHint(snapOn ? snapped : null)
          if (vertex.scope === 'draft') {
            setPoints((prev) => {
              const next = prev.map((p, i) => (i === vertex.index ? stored : p))
              draftRef.current = { ...draftRef.current, points: next }
              return next
            })
          } else if (vertex.id) {
            onSavedChange(
              savedRef.current.map((item) =>
                item.id === vertex.id
                  ? { ...item, points: item.points.map((p, i) => (i === vertex.index ? stored : p)) }
                  : item,
              ),
            )
          }
          return
        }
        if (!panned && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > DRAG_PX) {
          panned = true
          setDragging(true)
        }
        if (panned || middlePan) {
          ev.preventDefault()
          last = { x: ev.clientX, y: ev.clientY }
          const t = transformRef.current
          applyTransform({ scale: t.scale, tx: t.tx + dx, ty: t.ty + dy })
          return
        }
        const host = hostRef.current
        if (!host || tool === 'pan' || closed) return
        const pixel = clientToPixel(ev.clientX, ev.clientY, host, transformRef.current, image)
        if (!pixel) {
          setHover(null)
          setSnapHint(null)
          return
        }
        const snapped = snapViewPixel(pixel)
        setHover(snapped)
        setSnapHint(snapOn && !nearlySame(pixel, snapped) ? snapped : null)
      }

      const onUp = (ev: PointerEvent) => {
        endPan()
        if (ev.type === 'pointercancel') return
        if (middlePan || movedVertex || panned || pinchActiveRef.current) return
        const host = hostRef.current
        if (!host) return
        const pixel = clientToPixel(ev.clientX, ev.clientY, host, transformRef.current, image)
        if (
          vertex?.scope === 'draft' &&
          vertex.index === 0 &&
          !closed &&
          tool !== 'pan' &&
          draftRef.current.points.length >= 3
        ) {
          if (zonesOnRef.current && pixel) {
            const hit = zoneAtPixel(zoneShapesRef.current, pixel)
            pickZone(hit?.id ?? null)
          }
          closeDraftAsPolygon()
          return
        }
        if (vertex) return
        if (zonesOnRef.current) {
          const hit = pixel ? zoneAtPixel(zoneShapesRef.current, pixel) : null
          pickZone(hit?.id ?? null)
        }
        if (tool === 'pan') return
        if (pixel) addPoint(pixel)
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
    [
      src,
      image,
      endPan,
      applyTransform,
      tool,
      closed,
      addPoint,
      closeDraftAsPolygon,
      hitVertex,
      snapViewPixel,
      scaled,
      snapOn,
      onSavedChange,
    ],
  )

  useEffect(() => {
    const host = hostRef.current
    if (!host || !image) return
    const onMove = (e: PointerEvent) => {
      if (tool === 'pan' || dragging) return
      const pixel = clientToPixel(e.clientX, e.clientY, host, transformRef.current, image)
      if (!pixel) {
        setHover(null)
        setSnapHint(null)
        return
      }
      const snapped = snapViewPixel(pixel)
      setHover(closed ? null : snapped)
      setSnapHint(snapOn && !nearlySame(pixel, snapped) ? snapped : null)
    }
    const onLeave = () => {
      setHover(null)
      setSnapHint(null)
    }
    host.addEventListener('pointermove', onMove)
    host.addEventListener('pointerleave', onLeave)
    return () => {
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerleave', onLeave)
    }
  }, [tool, closed, dragging, image, snapViewPixel, snapOn])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undoPoint()
        return
      }
      if (e.key === 'Escape') {
        clearDraft()
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        finishMeasure()
        return
      }
      if (e.key === 'Backspace') {
        e.preventDefault()
        undoPoint()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undoPoint, clearDraft, finishMeasure])

  const onDoubleClick = useCallback(() => {
    if (tool === 'pan') return
    setPoints((prev) => {
      if (prev.length >= 2 && nearlySame(prev[prev.length - 1]!, prev[prev.length - 2]!)) {
        const next = prev.slice(0, -1)
        draftRef.current = { ...draftRef.current, points: next }
        return next
      }
      if (prev.length >= 2) {
        const a = prev[prev.length - 1]!
        const b = prev[prev.length - 2]!
        if (Math.hypot(a.x - b.x, a.y - b.y) < 3) {
          const next = prev.slice(0, -1)
          draftRef.current = { ...draftRef.current, points: next }
          return next
        }
      }
      return prev
    })
    window.setTimeout(() => finishMeasure(), 0)
    setHover(null)
  }, [tool, finishMeasure])

  const draftView = useMemo(() => viewPoints(points, scaled), [points, scaled])

  const readout = useMemo(() => {
    if (!scaled) return null
    if (measureKind === 'distance') {
      const lengths = segmentLengthsM(scaled, draftView)
      const live =
        !closed && hover && draftView.length > 0
          ? segmentLengthM(scaled, draftView[draftView.length - 1]!, hover)
          : null
      return {
        kind: 'distance' as const,
        lengths,
        total: polylineLengthM(scaled, draftView),
        live,
      }
    }
    const area = closed ? polygonAreaM2(scaled, draftView) : null
    const perimeter = closed ? polygonPerimeterM(scaled, draftView) : null
    return { kind: 'area' as const, area, perimeter }
  }, [scaled, measureKind, draftView, hover, closed])

  const overlayDraft = useMemo(() => {
    if (!image || hostSize.w < 2) return []
    return draftView.map((p) => pixelToHost(p, hostSize.w, hostSize.h, image, transform))
  }, [draftView, image, hostSize, transform])

  const overlayHover =
    hover && image && hostSize.w >= 2 && !closed && tool !== 'pan'
      ? pixelToHost(hover, hostSize.w, hostSize.h, image, transform)
      : null

  const overlaySnap =
    snapHint && image && hostSize.w >= 2
      ? pixelToHost(snapHint, hostSize.w, hostSize.h, image, transform)
      : null

  const draftPath = useMemo(() => {
    if (overlayDraft.length === 0) return ''
    const cmds = overlayDraft.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    if (closed && overlayDraft.length >= 3) cmds.push('Z')
    else if (overlayHover && overlayDraft.length > 0) {
      cmds.push(`L ${overlayHover.x.toFixed(2)} ${overlayHover.y.toFixed(2)}`)
      if (measureKind === 'area' && overlayDraft.length >= 2) {
        const first = overlayDraft[0]!
        cmds.push(`L ${first.x.toFixed(2)} ${first.y.toFixed(2)}`)
      }
    }
    return cmds.join(' ')
  }, [overlayDraft, overlayHover, closed, measureKind])

  const savedOverlays = useMemo(() => {
    if (!image || hostSize.w < 2) return []
    return saved.map((item, index) => {
      const view = viewPoints(item.points, scaled)
      const host = view.map((p) => pixelToHost(p, hostSize.w, hostSize.h, image, transform))
      const color = MEASURE_COLORS[index % MEASURE_COLORS.length]!
      const cmds = host.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
      if (item.kind === 'area' && host.length >= 3) cmds.push('Z')
      return { item, host, color, d: cmds.join(' '), view }
    })
  }, [saved, image, hostSize, transform, scaled])

  const gsd = scaled ? centreGsdM(scaled) : null
  const sameSrc = Boolean(thenSrc && nowSrc && thenSrc === nowSrc)

  const saveResult = useCallback(() => {
    if (!projectId) return
    writeSavedMeasures(projectId, saved)
    setStatus('Saved result')
  }, [projectId, saved])

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="chip-row">
          <button
            type="button"
            className={cn('layer-chip inline-flex items-center gap-1', tool === 'distance' && 'is-active')}
            onClick={() => {
              setTool('distance')
              setMeasureKind('distance')
              clearDraft()
            }}
          >
            <Ruler className="size-3" />
            Distance
          </button>
          <button
            type="button"
            className={cn('layer-chip inline-flex items-center gap-1', tool === 'area' && 'is-active')}
            onClick={() => {
              setTool('area')
              setMeasureKind('area')
              clearDraft()
            }}
          >
            <Pentagon className="size-3" />
            Polygon area
          </button>
          <button
            type="button"
            className={cn('layer-chip', tool === 'pan' && 'is-active')}
            onClick={() => setTool('pan')}
          >
            Pan
          </button>
        </div>
        <div className="chip-row">
          <button
            type="button"
            className="layer-chip inline-flex items-center gap-1"
            onClick={undoPoint}
            disabled={points.length === 0}
          >
            <Undo2 className="size-3" />
            Undo point
          </button>
          <button
            type="button"
            className="layer-chip"
            onClick={finishMeasure}
            disabled={measureKind === 'distance' ? points.length < 2 : points.length < 3}
          >
            {measureKind === 'area' ? 'Close polygon' : 'Finish'}
          </button>
          <button type="button" className="layer-chip" onClick={clearDraft} disabled={points.length === 0}>
            Clear draft
          </button>
          <button
            type="button"
            className="layer-chip"
            onClick={() => onSavedChange([])}
            disabled={saved.length === 0}
          >
            Clear all
          </button>
        </div>
        <div className="chip-row">
          <button
            type="button"
            className="layer-chip inline-flex items-center gap-1"
            onClick={saveResult}
            disabled={!projectId || saved.length === 0}
          >
            <Save className="size-3" />
            Save
          </button>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">
        {tool === 'pan'
          ? 'Drag or hold the middle mouse button to pan, scroll to zoom. Switch to Distance or Polygon area to pick points. Drag a placed corner to adjust it.'
          : tool === 'distance'
            ? 'Click points on this ortho. Snap pulls onto villa corners. Return to the first point to close a polygon. Right-click to finish a distance. Middle mouse button pans. Drag a placed point to adjust.'
            : 'Click polygon corners on this ortho. Snap pulls onto villa corners. Click the first point to close and keep the area, then measure another. Middle mouse button pans. Drag a placed point to adjust.'}
        {scaled && gsd != null
          ? ` Plan scale on ${label}: about ${gsd.toFixed(2)} m per pixel.`
          : ' Metre scale is available on The Sage by Repose survey orthos.'}
        {' '}The same polygon stays on Then and Now.
        {zonesOn ? ' Click a zone to see its name.' : ''}
      </p>

      <OrthoAspectFrame aspect={aspect} className="compare-frame--static min-h-[280px]">
        <div
          ref={hostRef}
          tabIndex={0}
          data-ortho-measure-host=""
          data-ortho-w={image?.w ?? ''}
          data-ortho-h={image?.h ?? ''}
          data-measure-saved={saved.length}
          data-ppm-zones={zonesOn ? 'on' : 'off'}
          className="absolute inset-0 overflow-hidden bg-[#d6d0c2] outline-none select-none touch-none"
          style={{ cursor: dragging ? 'grabbing' : tool === 'pan' ? 'grab' : 'crosshair' }}
          onPointerDown={onPointerDown}
          onAuxClick={(e) => e.preventDefault()}
          onDoubleClick={onDoubleClick}
          onContextMenu={stopMarking}
        >
          {src ? (
            <img
              key={src}
              src={src}
              alt={label}
              className="pointer-events-none absolute inset-0 h-full w-full origin-center object-contain select-none"
              style={{
                transform: `translate3d(${transform.tx}px, ${transform.ty}px, 0) scale(${transform.scale})`,
                willChange: 'transform',
              }}
              draggable={false}
            />
          ) : (
            <div className="flex h-full items-center justify-center px-6 text-center text-sm font-semibold text-slate-700">
              Survey still pending for this date
            </div>
          )}

          {zonesOn && image ? (
            <PpmZoneOverlay
              shapes={zoneShapes}
              hostSize={hostSize}
              image={image}
              transform={transform}
              selectedId={selectedZoneId}
            />
          ) : null}
          {zonesOn ? (
            <PpmZoneNameChip
              label={zoneShapes.find((shape) => shape.id === selectedZoneId)?.label ?? null}
              status={zoneShapes.find((shape) => shape.id === selectedZoneId)?.status}
              chip={zoneShapes.find((shape) => shape.id === selectedZoneId)?.chip}
            />
          ) : null}

          <svg className="pointer-events-none absolute inset-0 z-[6] h-full w-full" aria-hidden>
            {savedOverlays.map(({ item, host, color, d }) => (
              <g key={item.id}>
                <path
                  d={d}
                  fill={item.kind === 'area' ? `${color}38` : 'none'}
                  stroke={color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {host.map((p, i) => (
                  <circle
                    key={`${item.id}-${i}`}
                    cx={p.x}
                    cy={p.y}
                    r={4.5}
                    fill="#ecfdf5"
                    stroke={color}
                    strokeWidth={1.5}
                  />
                ))}
              </g>
            ))}
            {draftPath ? (
              <path
                d={draftPath}
                fill={closed && measureKind === 'area' ? 'rgba(14, 116, 144, 0.22)' : 'none'}
                stroke="#0f766e"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}
            {overlayDraft.map((p, i) => (
              <circle
                key={`draft-${i}-${p.x}-${p.y}`}
                cx={p.x}
                cy={p.y}
                r={i === 0 && measureKind === 'area' ? 5.5 : 4.5}
                fill={i === 0 && measureKind === 'area' ? '#f59e0b' : '#ecfdf5'}
                stroke="#0f766e"
                strokeWidth={1.5}
              />
            ))}
            {overlaySnap ? (
              <circle
                cx={overlaySnap.x}
                cy={overlaySnap.y}
                r={8}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={1.5}
              />
            ) : null}
            {scaled && measureKind === 'distance'
              ? overlayDraft.slice(1).map((p, i) => {
                  const a = overlayDraft[i]!
                  const metres = segmentLengthsM(scaled, draftView)[i]
                  if (metres == null) return null
                  return (
                    <text
                      key={`seg-${i}`}
                      x={(a.x + p.x) / 2}
                      y={(a.y + p.y) / 2 - 8}
                      textAnchor="middle"
                      className="fill-slate-900"
                      style={{ fontSize: 11, fontWeight: 700, paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3 }}
                    >
                      {formatMetres(metres)}
                    </text>
                  )
                })
              : null}
          </svg>

          <div className="compare-tag left-2 z-20">{label}</div>
          <div className="pointer-events-none absolute right-2 bottom-2 z-30 flex items-center gap-1">
            <button
              type="button"
              className="pointer-events-auto rounded-md bg-slate-900/70 px-2.5 py-1.5 text-[12px] font-bold text-white backdrop-blur hover:bg-slate-900/90"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                const host = hostRef.current
                if (!host) return
                const rect = host.getBoundingClientRect()
                zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1.25)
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
                const host = hostRef.current
                if (!host) return
                const rect = host.getBoundingClientRect()
                zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1 / 1.25)
              }}
              title="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              className="pointer-events-auto inline-flex items-center gap-1 rounded-md bg-slate-900/60 px-2 py-1.5 text-[10px] font-semibold text-white backdrop-blur hover:bg-slate-900/80"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                endPan()
                applyTransform(identity)
              }}
              title="Reset zoom / pan"
            >
              <RotateCcw className="size-3" />
              Reset
            </button>
          </div>
        </div>
      </OrthoAspectFrame>

      <div
        className="rounded-lg border border-slate-200 bg-white px-3 py-2.5"
        data-measure-readout=""
      >
        {!scaled ? (
          <p className="text-[12px] font-semibold text-slate-600">
            Pick points on the ortho. Metre distance and area need the Sage survey scale.
          </p>
        ) : measureKind === 'distance' ? (
          <DistanceReadout
            points={draftView}
            readout={readout?.kind === 'distance' ? readout : null}
          />
        ) : (
          <AreaReadout
            points={draftView}
            closed={closed}
            readout={readout?.kind === 'area' ? readout : null}
          />
        )}
        {status ? <p className="mt-1 text-[11px] font-semibold text-teal-800">{status}</p> : null}
      </div>

      {saved.length > 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5" data-measure-saved-list="">
          <div className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">
            Measurements on this ortho
          </div>
          <ul className="mt-2 flex flex-col gap-2">
            {saved.map((item, index) => {
              const current = measureSummary(item, scaled)
              const thenSum = thenGeoref ? measureSummary(item, thenGeoref) : null
              const nowSum = nowGeoref ? measureSummary(item, nowGeoref) : null
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-2"
                >
                  <div>
                    <div className="text-[12px] font-bold text-slate-800">
                      {index + 1}. {current.title} · {current.detail}
                    </div>
                    {!sameSrc && thenSum && nowSum ? (
                      <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                        {thenLabel}: {thenSum.detail} · {nowLabel}: {nowSum.detail}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="layer-chip"
                    onClick={() => onSavedChange(saved.filter((row) => row.id !== item.id))}
                  >
                    Remove
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function DistanceReadout({
  points,
  readout,
}: {
  points: ImagePixel[]
  readout: {
    kind: 'distance'
    lengths: number[]
    total: number
    live: number | null
  } | null
}) {
  if (!readout || readout.kind !== 'distance') return null
  if (points.length < 2) {
    return (
      <p className="text-[12px] font-semibold text-slate-600">
        {points.length === 0 ? 'Click the first point.' : 'Click the next point to read the distance.'}
        {readout.live != null ? ` Live ${formatMetres(readout.live)}.` : ''}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">Draft total</span>
        <span className="text-lg font-bold text-slate-800" data-measure-total="">
          {formatMetres(readout.total)}
        </span>
        {readout.live != null ? (
          <span className="text-[11px] font-semibold text-slate-500">
            Next segment {formatMetres(readout.live)}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {readout.lengths.map((metres, i) => (
          <span
            key={`len-${i}`}
            className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-900"
          >
            {i + 1}→{i + 2} {formatMetres(metres)}
          </span>
        ))}
      </div>
    </div>
  )
}

function AreaReadout({
  points,
  closed,
  readout,
}: {
  points: ImagePixel[]
  closed: boolean
  readout: { kind: 'area'; area: number | null; perimeter: number | null } | null
}) {
  if (!readout || readout.kind !== 'area') return null
  if (!closed || readout.area == null) {
    return (
      <p className="text-[12px] font-semibold text-slate-600">
        {points.length < 3
          ? `Click polygon corners. ${points.length} placed, 3 minimum.`
          : 'Close the polygon to read its area.'}
      </p>
    )
  }
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <div>
        <div className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">Area</div>
        <div className="text-lg font-bold text-slate-800" data-measure-area="">
          {formatAreaM2(readout.area)}
        </div>
      </div>
      {readout.perimeter != null ? (
        <div>
          <div className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">Perimeter</div>
          <div className="text-sm font-bold text-slate-700" data-measure-perimeter="">
            {formatMetres(readout.perimeter)}
          </div>
        </div>
      ) : null}
    </div>
  )
}

type OrthoMeasurePanelProps = {
  projectId: string | undefined
  thenSrc: string | null
  nowSrc: string | null
  thenLabel: string
  nowLabel: string
  zonesOn: boolean
}

export function OrthoMeasurePanel({
  projectId,
  thenSrc,
  nowSrc,
  thenLabel,
  nowLabel,
  zonesOn,
}: OrthoMeasurePanelProps) {
  const same = Boolean(thenSrc && nowSrc && thenSrc === nowSrc)
  const [side, setSide] = useState<'then' | 'now'>('now')
  const [snapOn, setSnapOn] = useState(true)
  const [saved, setSaved] = useState<SavedMeasure[]>(() => readSavedMeasures(projectId))
  const src = same || side === 'now' ? nowSrc : thenSrc
  const label = same || side === 'now' ? nowLabel : thenLabel

  useEffect(() => {
    setSaved(readSavedMeasures(projectId))
  }, [projectId])

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {!same ? (
          <div className="chip-row">
            <button
              type="button"
              className={cn('layer-chip', side === 'then' && 'is-active')}
              onClick={() => setSide('then')}
            >
              {thenLabel}
            </button>
            <button
              type="button"
              className={cn('layer-chip', side === 'now' && 'is-active')}
              onClick={() => setSide('now')}
            >
              {nowLabel}
            </button>
          </div>
        ) : null}
        <button
          type="button"
          className={cn('layer-chip', snapOn && 'is-active')}
          onClick={() => setSnapOn((on) => !on)}
        >
          {snapOn ? 'Snap on' : 'Snap off'}
        </button>
      </div>
      <OrthoMeasureView
        projectId={projectId}
        src={src}
        label={label}
        zonesOn={zonesOn}
        snapOn={snapOn}
        saved={saved}
        onSavedChange={setSaved}
        thenSrc={thenSrc}
        nowSrc={nowSrc}
        thenLabel={thenLabel}
        nowLabel={nowLabel}
      />
    </div>
  )
}
