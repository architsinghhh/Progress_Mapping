import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { RotateCcw } from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import {
  ViewerInteractionGate,
  useViewerInteraction,
  useViewerReset,
} from '@/shared/ui/ViewerInteractionGate'
import { usePinchZoom } from '@/shared/lib/usePinchZoom'

type ContentBox = { x: number; y: number; w: number; h: number }
type View = { zoom: number; panX: number; panY: number }

const identityView: View = { zoom: 1, panX: 0, panY: 0 }

function isPaddingPixel(r: number, g: number, b: number, bg: [number, number, number]) {
  const dr = r - bg[0]
  const dg = g - bg[1]
  const db = b - bg[2]
  if (dr * dr + dg * dg + db * db < 55 * 55) return true
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const sat = max === 0 ? 0 : (max - min) / max
  // Survey nodata / beige / gray canvas around the elevation surface.
  if (sat < 0.14 && max > 70 && max < 235) return true
  return false
}

/** Find the non-empty elevation region inside a DEM still (ignores padding). */
function detectContentBox(img: HTMLImageElement): ContentBox {
  const maxEdge = 900
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    return { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }
  }
  ctx.drawImage(img, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)

  const sample = (x: number, y: number) => {
    const i = (y * w + x) * 4
    return [data[i], data[i + 1], data[i + 2]] as const
  }

  // Edge strip average = padding color (more reliable than 4 corners alone).
  let er = 0
  let eg = 0
  let eb = 0
  let en = 0
  const edge = Math.max(2, Math.floor(Math.min(w, h) * 0.02))
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (x >= edge && x < w - edge && y >= edge && y < h - edge) continue
      const [r, g, b] = sample(x, y)
      er += r
      eg += g
      eb += b
      en += 1
    }
  }
  const bg: [number, number, number] = en
    ? [er / en, eg / en, eb / en]
    : [...sample(2, 2)]

  let minX = w
  let minY = h
  let maxX = 0
  let maxY = 0
  let found = false
  const step = Math.max(1, Math.floor(Math.min(w, h) / 260))
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4
      if (isPaddingPixel(data[i], data[i + 1], data[i + 2], bg)) continue
      found = true
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }

  if (!found || maxX <= minX || maxY <= minY) {
    return { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }
  }

  const pad = Math.round(8 / scale)
  const x0 = Math.max(0, Math.floor(minX / scale) - pad)
  const y0 = Math.max(0, Math.floor(minY / scale) - pad)
  const x1 = Math.min(img.naturalWidth, Math.ceil((maxX + 1) / scale) + pad)
  const y1 = Math.min(img.naturalHeight, Math.ceil((maxY + 1) / scale) + pad)
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }
}

type DemFitViewerProps = {
  src: string
  className?: string
}

/**
 * DEM viewer: crop survey padding, size frame to content aspect, contain-fit
 * so nothing is trimmed (scroll zoom + drag pan).
 */
function DemFitViewerInner({ src, className }: DemFitViewerProps) {
  const { allowInteract, active, activate } = useViewerInteraction()
  const outerRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const [box, setBox] = useState<ContentBox | null>(null)
  const [hostSize, setHostSize] = useState({ w: 0, h: 0 })
  const [frameH, setFrameH] = useState(640)
  const [view, setView] = useState<View>(identityView)
  const dragging = useRef(false)
  const last = useRef({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const panCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    setView(identityView)
    setBox(null)
    setNatural({ w: 0, h: 0 })
    let alive = true
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (!alive) return
      setNatural({ w: img.naturalWidth, h: img.naturalHeight })
      try {
        setBox(detectContentBox(img))
      } catch {
        setBox({ x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight })
      }
    }
    img.src = src
    return () => {
      alive = false
    }
  }, [src])

  useEffect(() => {
    const outer = outerRef.current
    if (!outer) return
    const measure = () => {
      const w = outer.clientWidth
      if (w <= 0) return
      const content = box ?? { w: natural.w || 16, h: natural.h || 9 }
      const aspect = content.w > 0 ? content.h / content.w : 9 / 16
      const ideal = Math.round(w * aspect)
      const maxH = Math.round(window.innerHeight * 0.88)
      const minH = w < 640 ? Math.min(ideal, Math.round(window.innerHeight * 0.55)) : 520
      const nextH = Math.min(Math.max(ideal, minH), maxH)
      setFrameH(nextH)
      const host = hostRef.current
      if (host) setHostSize({ w: host.clientWidth || w, h: host.clientHeight || nextH })
      else setHostSize({ w, h: nextH })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(outer)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [box, natural.w, natural.h])

  const content = box ?? { x: 0, y: 0, w: natural.w || 1, h: natural.h || 1 }
  // Contain — never trim the elevation surface.
  const baseScale =
    hostSize.w > 0 && hostSize.h > 0 && content.w > 0 && content.h > 0
      ? Math.min(hostSize.w / content.w, hostSize.h / content.h)
      : 1
  const scale = baseScale * view.zoom
  const contentCx = content.x + content.w / 2
  const contentCy = content.y + content.h / 2
  const tx = hostSize.w / 2 - contentCx * scale + view.panX
  const ty = hostSize.h / 2 - contentCy * scale + view.panY

  const endPan = useCallback(() => {
    panCleanupRef.current?.()
    panCleanupRef.current = null
    dragging.current = false
    setIsDragging(false)
  }, [])

  const reset = useCallback(() => {
    endPan()
    setView(identityView)
  }, [endPan])

  useViewerReset(reset)

  const allowInteractRef = useRef(allowInteract)
  allowInteractRef.current = allowInteract

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const onWheel = (e: WheelEvent) => {
      if (!allowInteractRef.current()) return
      e.preventDefault()
      e.stopPropagation()
      const intensity = e.deltaMode === 1 ? 0.045 : e.deltaMode === 2 ? 0.0025 : 0.0016
      const factor = Math.exp(-e.deltaY * intensity)
      setView((prev) => {
        const nextZoom = Math.min(8, Math.max(1, prev.zoom * factor))
        if (nextZoom === prev.zoom) return prev
        const rect = host.getBoundingClientRect()
        const mx = e.clientX - rect.left - rect.width / 2
        const my = e.clientY - rect.top - rect.height / 2
        const k = nextZoom / prev.zoom
        return {
          zoom: nextZoom,
          panX: mx - k * (mx - prev.panX),
          panY: my - k * (my - prev.panY),
        }
      })
    }
    host.addEventListener('wheel', onWheel, { passive: false })
    return () => host.removeEventListener('wheel', onWheel)
  }, [])

  const pinchActiveRef = useRef(false)
  const activateRef = useRef(activate)
  activateRef.current = activate
  usePinchZoom(hostRef, {
    enabled: () => true,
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
      setView((prev) => {
        const nextZoom = Math.min(8, Math.max(1, prev.zoom * factor))
        if (nextZoom === prev.zoom) return prev
        const rect = host.getBoundingClientRect()
        const mx = clientX - rect.left - rect.width / 2
        const my = clientY - rect.top - rect.height / 2
        const k = nextZoom / prev.zoom
        return {
          zoom: nextZoom,
          panX: mx - k * (mx - prev.panX),
          panY: my - k * (my - prev.panY),
        }
      })
    },
  })

  useEffect(() => () => endPan(), [endPan])

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (e.button !== 0) return
      if ((e.target as Element | null)?.closest?.('button')) return
      if (pinchActiveRef.current) return
      if (!allowInteract()) return
      e.preventDefault()
      endPan()
      dragging.current = true
      setIsDragging(true)
      last.current = { x: e.clientX, y: e.clientY }
      const onMove = (ev: PointerEvent) => {
        if (!dragging.current || pinchActiveRef.current) return
        const dx = ev.clientX - last.current.x
        const dy = ev.clientY - last.current.y
        last.current = { x: ev.clientX, y: ev.clientY }
        setView((prev) => ({
          ...prev,
          panX: prev.panX + dx,
          panY: prev.panY + dy,
        }))
      }
      const onUp = () => endPan()
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
      panCleanupRef.current = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
      }
    },
    [allowInteract, endPan],
  )

  return (
    <div
      ref={outerRef}
      className={cn('siteprep-dem-stage', className)}
      style={{ height: frameH, minHeight: frameH }}
    >
      <div
        ref={hostRef}
        className="absolute inset-0 select-none overflow-hidden bg-[#0f172a]"
        style={{
          cursor: !active ? 'default' : isDragging ? 'grabbing' : 'grab',
          touchAction: active ? 'none' : 'pan-y',
        }}
        data-lenis-prevent={active ? true : undefined}
        onPointerDown={onPointerDown}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={(e) => {
          if (!active) return
          e.stopPropagation()
          reset()
        }}
      >
        {natural.w > 0 ? (
          <img
            src={src}
            alt="Digital elevation model"
            className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left select-none"
            style={{
              width: natural.w,
              height: natural.h,
              transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
              willChange: 'transform',
            }}
            draggable={false}
            decoding="async"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs font-semibold text-slate-400">
            Loading elevation…
          </div>
        )}
        <button
          type="button"
          className="absolute right-2 bottom-2 z-30 inline-flex items-center gap-1 rounded-md bg-slate-900/65 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur hover:bg-slate-900/85"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            reset()
          }}
          title="Fit full elevation in frame"
        >
          <RotateCcw className="size-3" />
          Fit
        </button>
      </div>
    </div>
  )
}

export function DemFitViewer({ src, className }: DemFitViewerProps) {
  return (
    <ViewerInteractionGate label="DEM" className="w-full">
      <DemFitViewerInner src={src} className={className} />
    </ViewerInteractionGate>
  )
}
