import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RE } from 'react'
import { cn } from '@/shared/lib/utils'
import { captureOrthoTopView } from '@/features/comparison/OrthoTopView'
import { footprintPath, type Point2 } from '@/features/site-plan/zoneFootprints'
import {
  ViewerInteractionGate,
  useViewerInteraction,
  useViewerReset,
} from '@/shared/ui/ViewerInteractionGate'
import { usePinchZoom } from '@/shared/lib/usePinchZoom'

export type OrthoZoneLayer = {
  id: string
  color: string
  chunks: Point2[][]
  active?: boolean
  label?: string
  labelAt?: Point2
  /** Parent zones get a wider dashed outline; villas stay solid/tight. */
  variant?: 'parent' | 'villa'
}

type OrthoZoneMapProps = {
  /** GLB stage id for nadir capture — ignored when `imageSrc` is set. */
  stageId?: string
  /** Survey orthomosaic URL (Home / Sage) — skips GLB capture. */
  imageSrc?: string | null
  label?: string
  className?: string
  zones?: OrthoZoneLayer[]
  draftPoints?: Point2[]
  /** When set, clicks add points in 0–1000 map UV (same space as saved footprints). */
  onMapClick?: (uv: Point2) => void
  /**
   * Fires on a tap (no drag) with map UV — used for selecting a villa on Home
   * even when not in pick/trace mode.
   */
  onMapTap?: (uv: Point2) => void
  pickMode?: boolean
  interactive?: boolean
  /**
   * `square` — square viewport (GLB nadir).
   * `contain` — fit ortho aspect inside the panel (survey).
   * `cover` — fill panel, may crop.
   */
  frame?: 'square' | 'contain' | 'cover'
}

type ContentBox = { x: number; y: number; w: number; h: number }

function fitContentBox(
  vw: number,
  vh: number,
  aspect: number,
  frame: 'square' | 'contain' | 'cover',
): ContentBox {
  if (vw <= 0 || vh <= 0) return { x: 0, y: 0, w: 0, h: 0 }
  if (frame === 'square') {
    const side = Math.min(vw, vh)
    return { x: (vw - side) / 2, y: (vh - side) / 2, w: side, h: side }
  }
  const a = aspect > 0.05 ? aspect : 1
  const boxA = vw / vh
  if (frame === 'contain') {
    if (a > boxA) {
      const w = vw
      const h = vw / a
      return { x: 0, y: (vh - h) / 2, w, h }
    }
    const h = vh
    const w = vh * a
    return { x: (vw - w) / 2, y: 0, w, h }
  }
  // cover
  if (a > boxA) {
    const h = vh
    const w = vh * a
    return { x: (vw - w) / 2, y: 0, w, h }
  }
  const w = vw
  const h = vw / a
  return { x: 0, y: (vh - h) / 2, w, h }
}

/**
 * Zone map over a locked still (GLB nadir or survey ortho).
 * Image + SVG share one content plane; clicks use SVG getScreenCTM so zoom/pan stay accurate.
 * Zoom/pan require double-click activation (tap/pick still work when idle).
 */
function OrthoZoneMapInner({
  stageId = 'final',
  imageSrc = null,
  label,
  className,
  zones = [],
  draftPoints,
  onMapClick,
  onMapTap,
  pickMode = false,
  interactive = true,
  frame = 'square',
}: OrthoZoneMapProps) {
  const { allowInteract, active: viewerActive, activate } = useViewerInteraction()
  const allowInteractRef = useRef(allowInteract)
  allowInteractRef.current = allowInteract
  const activateRef = useRef(activate)
  activateRef.current = activate
  const interactiveRef = useRef(interactive)
  interactiveRef.current = interactive
  const pickModeRef = useRef(pickMode)
  pickModeRef.current = pickMode
  const [src, setSrc] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [imgAspect, setImgAspect] = useState(1)
  const [content, setContent] = useState<ContentBox>({ x: 0, y: 0, w: 0, h: 0 })

  const [scale, setScale] = useState(1)
  const [tx, setTx] = useState(0)
  const [ty, setTy] = useState(0)

  const hostRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const dragging = useRef(false)
  const moved = useRef(false)
  const last = useRef({ x: 0, y: 0 })
  const transformRef = useRef({ scale: 1, tx: 0, ty: 0 })
  transformRef.current = { scale, tx, ty }

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    setSrc(null)
    setScale(1)
    setTx(0)
    setTy(0)
    setImgAspect(1)

    if (imageSrc) {
      const img = new Image()
      img.onload = () => {
        if (!alive) return
        const a =
          img.naturalWidth > 0 && img.naturalHeight > 0
            ? img.naturalWidth / img.naturalHeight
            : 1
        setImgAspect(a)
        setSrc(imageSrc)
        setLoading(false)
      }
      img.onerror = () => {
        if (!alive) return
        const short = imageSrc.length > 72 ? `…${imageSrc.slice(-72)}` : imageSrc
        setError(`Failed to load survey ortho (${short})`)
        setLoading(false)
      }
      // Use the canonical URL (no cache-buster) so prefetch + CDN Cache-Control can hit.
      img.src = imageSrc
      return () => {
        alive = false
      }
    }

    void captureOrthoTopView(stageId, 1280)
      .then((url) => {
        if (!alive) return
        setImgAspect(1)
        setSrc(url)
        setLoading(false)
      })
      .catch((e) => {
        if (!alive) return
        setError(e instanceof Error ? e.message : 'Failed to load map')
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [stageId, imageSrc])

  const measureContent = useCallback(() => {
    const vp = viewportRef.current
    if (!vp) return
    const { clientWidth: vw, clientHeight: vh } = vp
    setContent(fitContentBox(vw, vh, imgAspect, frame))
  }, [imgAspect, frame])

  useLayoutEffect(() => {
    measureContent()
    const vp = viewportRef.current
    if (!vp) return
    const ro = new ResizeObserver(measureContent)
    ro.observe(vp)
    return () => ro.disconnect()
  }, [measureContent, src])

  const zoomAtClient = useCallback((clientX: number, clientY: number, factor: number) => {
    const viewport = viewportRef.current
    const host = hostRef.current
    const el = viewport ?? host
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const { scale: s0, tx: tx0, ty: ty0 } = transformRef.current
    const next = Math.min(8, Math.max(1, s0 * factor))
    if (next === s0) return
    const lx = clientX - rect.left
    const ly = clientY - rect.top
    const cx = rect.width / 2
    const cy = rect.height / 2
    const localX = (lx - tx0 - cx) / s0 + cx
    const localY = (ly - ty0 - cy) / s0 + cy
    const nextTx = lx - cx - (localX - cx) * next
    const nextTy = ly - cy - (localY - cy) * next
    transformRef.current = { scale: next, tx: nextTx, ty: nextTy }
    setScale(next)
    setTx(nextTx)
    setTy(nextTy)
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host || (!interactive && !pickMode)) return
    const onWheelNative = (e: WheelEvent) => {
      if (!allowInteractRef.current()) return
      e.preventDefault()
      e.stopPropagation()
      zoomAtClient(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12)
    }
    host.addEventListener('wheel', onWheelNative, { passive: false })
    return () => host.removeEventListener('wheel', onWheelNative)
  }, [interactive, pickMode, zoomAtClient])

  const pinchActiveRef = useRef(false)
  usePinchZoom(hostRef, {
    enabled: () => interactiveRef.current || pickModeRef.current,
    onPinchStart: () => {
      activateRef.current()
      pinchActiveRef.current = true
      dragging.current = false
    },
    onPinchEnd: () => {
      pinchActiveRef.current = false
    },
    onPinch: ({ factor, clientX, clientY }) => {
      zoomAtClient(clientX, clientY, factor)
    },
  })

  /** Screen → viewBox UV via SVG CTM (includes CSS zoom/pan on ancestors). */
  const clientToUv = useCallback((clientX: number, clientY: number): Point2 | null => {
    const svg = svgRef.current
    if (!svg) return null
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const pt = svg.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const local = pt.matrixTransform(ctm.inverse())
    return [
      Math.min(1000, Math.max(0, local.x)),
      Math.min(1000, Math.max(0, local.y)),
    ]
  }, [])

  const onPointerDown = (e: RE<HTMLDivElement>) => {
    if (!interactive && !pickMode && !onMapTap) return
    if (pinchActiveRef.current) return
    dragging.current = true
    moved.current = false
    last.current = { x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: RE<HTMLDivElement>) => {
    if (!dragging.current || pinchActiveRef.current) return
    const dx = e.clientX - last.current.x
    const dy = e.clientY - last.current.y
    if (Math.abs(dx) + Math.abs(dy) > 4) moved.current = true
    if (!moved.current) return
    if (!interactive && !pickMode) return
    // Pan only when armed — idle drag still ends as tap for pick/select.
    if (!viewerActive) return
    last.current = { x: e.clientX, y: e.clientY }
    setTx((v) => v + dx)
    setTy((v) => v + dy)
  }

  const onPointerUp = (e: RE<HTMLDivElement>) => {
    dragging.current = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
    if (moved.current) return
    const uv = clientToUv(e.clientX, e.clientY)
    if (!uv) return
    if (pickMode && onMapClick) onMapClick(uv)
    else if (onMapTap) onMapTap(uv)
  }

  const resetView = useCallback(() => {
    setScale(1)
    setTx(0)
    setTy(0)
  }, [])

  useViewerReset(resetView)

  const canInteract = interactive || pickMode || Boolean(onMapTap)

  return (
    <div
      ref={hostRef}
      className={cn(
        'relative flex h-full w-full items-center justify-center overflow-hidden overscroll-none bg-[#d6d0c2]',
        className,
      )}
      data-lenis-prevent={viewerActive ? true : undefined}
      style={{ touchAction: canInteract ? (viewerActive ? 'none' : 'pan-y') : undefined }}
    >
      <div
        ref={viewportRef}
        className={cn(
          'relative h-full w-full select-none',
          canInteract && viewerActive && 'touch-none',
          !canInteract && 'pointer-events-none',
          pickMode
            ? 'cursor-crosshair'
            : interactive
              ? viewerActive
                ? 'cursor-grab active:cursor-grabbing'
                : 'cursor-default'
              : 'cursor-default',
        )}
        style={{ touchAction: canInteract ? (viewerActive ? 'none' : 'pan-y') : undefined }}
        onPointerDown={canInteract ? onPointerDown : undefined}
        onPointerMove={canInteract ? onPointerMove : undefined}
        onPointerUp={canInteract ? onPointerUp : undefined}
        onPointerCancel={canInteract ? onPointerUp : undefined}
      >
        {/*
          Zoom by layout size (not CSS scale) so SVG/text re-rasterize sharply.
          Pan = translate only.
        */}
        <div
          className="absolute overflow-hidden"
          style={{
            left: content.x + content.w / 2 - (content.w * scale) / 2 + tx,
            top: content.y + content.h / 2 - (content.h * scale) / 2 + ty,
            width: Math.max(1, content.w * scale),
            height: Math.max(1, content.h * scale),
          }}
        >
          {src ? (
            <img
              src={src}
              alt={label ?? 'Top view ortho'}
              className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
              draggable={false}
              decoding="async"
            />
          ) : (
            <div className="absolute inset-0 bg-[#d6d0c2]" />
          )}

          <svg
            ref={svgRef}
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            shapeRendering="geometricPrecision"
            textRendering="geometricPrecision"
          >
            {/* Parents under villas so unit boxes stay on top */}
            {[...zones]
              .sort((a, b) => {
                const ap = a.variant === 'parent' ? 0 : 1
                const bp = b.variant === 'parent' ? 0 : 1
                return ap - bp
              })
              .map((z) =>
                z.chunks.map((chunk, i) => {
                  if (chunk.length < 3) return null
                  const d = footprintPath(chunk)
                  const active = Boolean(z.active)
                  const parent = z.variant === 'parent'
                  // Stroke widths in screen px (non-scaling) — stay crisp at any zoom
                  const halo = parent ? (active ? 9 : 4) : active ? 7 : 3
                  const ink = parent ? (active ? 4 : 2.25) : active ? 3.25 : 1.75
                  return (
                    <g key={`${z.id}-${i}`}>
                      <path
                        d={d}
                        fill={
                          parent
                            ? active
                              ? `${z.color}55`
                              : `${z.color}14`
                            : active
                              ? `${z.color}66`
                              : `${z.color}1f`
                        }
                        stroke="none"
                      />
                      {active ? (
                        <path
                          d={d}
                          fill="none"
                          stroke="rgba(14,165,233,0.85)"
                          strokeWidth={parent ? 12 : 10}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                          opacity={0.55}
                        />
                      ) : null}
                      <path
                        d={d}
                        fill="none"
                        stroke="rgba(255,255,255,0.95)"
                        strokeWidth={halo}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                      <path
                        d={d}
                        fill="none"
                        stroke={z.color}
                        strokeWidth={ink}
                        strokeDasharray={parent && !active ? '8 5' : undefined}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  )
                }),
              )}

            {draftPoints && draftPoints.length >= 2 ? (
              <g>
                <polyline
                  points={draftPoints.map(([x, y]) => `${x},${y}`).join(' ')}
                  fill="none"
                  stroke="rgba(255,255,255,0.95)"
                  strokeWidth={3.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
                <polyline
                  points={draftPoints.map(([x, y]) => `${x},${y}`).join(' ')}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ) : null}
            {draftPoints?.map(([x, y], i) => {
              const last = i === draftPoints.length - 1
              return (
                <circle
                  key={i}
                  cx={x}
                  cy={y}
                  r={last ? 5.5 : 4}
                  fill="#0ea5e9"
                  stroke="#fff"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}
          </svg>

          {/* HTML labels — stay sharp (SVG text + CSS zoom was soft) */}
          {zones.map((z) => {
            if (!z.label) return null
            const chunk = z.chunks.find((c) => c.length >= 3)
            if (!chunk) return null
            let sx = 0
            let sy = 0
            for (const [x, y] of chunk) {
              sx += x
              sy += y
            }
            const lx = z.labelAt?.[0] ?? sx / chunk.length
            const ly = z.labelAt?.[1] ?? sy / chunk.length
            const parent = z.variant === 'parent'
            return (
              <div
                key={`lbl-${z.id}`}
                className="pointer-events-none absolute z-[5] -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${(lx / 1000) * 100}%`,
                  top: `${(ly / 1000) * 100}%`,
                }}
              >
                <span
                  className={cn(
                    'block max-w-[160px] truncate rounded border px-1.5 py-0.5 text-center font-bold tracking-wide text-white shadow-sm',
                    parent ? 'text-[10px] sm:text-[11px]' : 'text-[9px] sm:text-[10px]',
                    z.active && 'ring-2 ring-sky-400 ring-offset-1 ring-offset-transparent',
                  )}
                  style={{
                    background: z.active ? z.color : 'rgba(15,23,42,0.82)',
                    borderColor: z.active ? '#fff' : z.color,
                    boxShadow: z.active
                      ? `0 0 0 2px rgba(255,255,255,0.95), 0 4px 14px rgba(15,23,42,0.45)`
                      : `0 0 0 1px rgba(255,255,255,0.35), 0 1px 2px rgba(0,0,0,0.35)`,
                    textShadow: '0 1px 0 rgba(0,0,0,0.45)',
                    transform: z.active ? 'scale(1.08)' : undefined,
                  }}
                  title={z.label}
                >
                  {z.active ? `● ${z.label}` : z.label}
                </span>
              </div>
            )
          })}
        </div>

        {label ? (
          <div className="pointer-events-none absolute left-2 top-2 z-10 rounded bg-ink/75 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white">
            {label}
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#d6d0c2]/90 text-[11px] font-semibold text-slate-600">
          Loading top view…
        </div>
      ) : null}
      {error ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-1 bg-rose-50 px-4 text-center text-[11px] text-rose-800">
          <span className="font-semibold">Could not load top view</span>
          <span className="max-w-sm text-rose-600/90">{error}</span>
        </div>
      ) : null}

      {!loading && src && (interactive || pickMode) ? (
        <div className="pointer-events-none absolute bottom-2 right-2 z-30 flex flex-wrap items-center justify-end gap-1">
          {viewerActive ? (
            <>
              <button
                type="button"
                className="pointer-events-auto rounded bg-white/95 px-2 py-1 text-[11px] font-bold text-slate-700 shadow sm:text-[9px] sm:py-0.5"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  const host = hostRef.current
                  if (!host) return
                  const r = host.getBoundingClientRect()
                  zoomAtClient(r.left + r.width / 2, r.top + r.height / 2, 1.25)
                }}
              >
                +
              </button>
              <button
                type="button"
                className="pointer-events-auto rounded bg-white/95 px-2 py-1 text-[11px] font-bold text-slate-700 shadow sm:text-[9px] sm:py-0.5"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  const host = hostRef.current
                  if (!host) return
                  const r = host.getBoundingClientRect()
                  zoomAtClient(r.left + r.width / 2, r.top + r.height / 2, 1 / 1.25)
                }}
              >
                −
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="pointer-events-auto rounded bg-white/90 px-1.5 py-1 text-[10px] font-semibold text-slate-600 shadow hover:bg-white sm:py-0.5 sm:text-[9px]"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              resetView()
            }}
          >
            Reset
          </button>
          <span className="rounded bg-white/85 px-1.5 py-1 text-[10px] text-slate-500 sm:py-0.5 sm:text-[9px]">
            {viewerActive ? 'Pinch to zoom · drag to pan' : 'Pinch to zoom'}
          </span>
        </div>
      ) : null}
    </div>
  )
}

export function OrthoZoneMap(props: OrthoZoneMapProps) {
  const needsGate = props.interactive !== false || Boolean(props.pickMode)
  if (!needsGate) return <OrthoZoneMapInner {...props} />
  return (
    <ViewerInteractionGate label="zone map" className={cn('h-full min-h-0', props.className)}>
      <OrthoZoneMapInner {...props} className="h-full min-h-0" />
    </ViewerInteractionGate>
  )
}
