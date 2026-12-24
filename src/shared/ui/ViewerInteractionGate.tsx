import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { MousePointerClick } from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import {
  getActiveViewerId,
  setActiveViewerId,
  subscribeActiveViewer,
} from '@/shared/lib/viewerInteraction'

type ViewerInteractionContextValue = {
  active: boolean
  /** Returns true when zoom/pan may run; otherwise shows the activate hint. */
  allowInteract: () => boolean
  activate: () => void
  deactivate: () => void
  /** Register the viewer's fit/reset handler (R while armed). */
  registerReset: (fn: (() => void) | null) => void
}

const ViewerInteractionContext = createContext<ViewerInteractionContextValue | null>(null)

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

export function useViewerInteraction() {
  const ctx = useContext(ViewerInteractionContext)
  if (!ctx) {
    return {
      active: true,
      allowInteract: () => true,
      activate: () => {},
      deactivate: () => {},
      registerReset: () => {},
    } satisfies ViewerInteractionContextValue
  }
  return ctx
}

/** Wire a viewer's reset/fit so pressing R while that viewer is armed restores the default framing. */
export function useViewerReset(reset: () => void) {
  const { registerReset } = useViewerInteraction()
  const resetRef = useRef(reset)
  resetRef.current = reset

  useEffect(() => {
    const run = () => resetRef.current()
    registerReset(run)
    return () => registerReset(null)
  }, [registerReset])
}

type ViewerInteractionGateProps = {
  children: ReactNode
  className?: string
  /** Short label in the hint, e.g. "DEM", "ortho", "3D". */
  label?: string
}

/**
 * Double-click to arm zoom/pan. Casual page scroll passes through until armed.
 * Click outside (or Escape) disarms.
 */
export function ViewerInteractionGate({
  children,
  className,
  label = 'viewer',
}: ViewerInteractionGateProps) {
  const id = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const resetHandlerRef = useRef<(() => void) | null>(null)
  const [active, setActive] = useState(() => getActiveViewerId() === id)
  const [hint, setHint] = useState(false)
  const hintTimer = useRef<number | null>(null)
  const [surface, setSurface] = useState<{
    top: number
    center: number
    width: number
    bottom: number
  } | null>(null)

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return

    const measure = () => {
      const el = root.querySelector<HTMLElement>('[data-viewer-surface]')
      if (!el) {
        setSurface((prev) => (prev ? null : prev))
        return
      }
      const rootBox = root.getBoundingClientRect()
      const box = el.getBoundingClientRect()
      const next = {
        top: box.top - rootBox.top,
        center: box.left - rootBox.left + box.width / 2,
        width: box.width,
        bottom: rootBox.bottom - box.bottom,
      }
      setSurface((prev) => {
        if (
          prev &&
          Math.abs(prev.top - next.top) < 0.5 &&
          Math.abs(prev.center - next.center) < 0.5 &&
          Math.abs(prev.width - next.width) < 0.5 &&
          Math.abs(prev.bottom - next.bottom) < 0.5
        ) {
          return prev
        }
        return next
      })
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    const watchSurface = () => {
      const surfaceEl = root.querySelector('[data-viewer-surface]')
      if (surfaceEl) observer.observe(surfaceEl)
    }
    watchSurface()
    const mutations = new MutationObserver(() => {
      watchSurface()
      measure()
    })
    mutations.observe(root, { childList: true, subtree: true })
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      mutations.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  useEffect(() => {
    return subscribeActiveViewer((next) => setActive(next === id))
  }, [id])

  useEffect(
    () => () => {
      if (getActiveViewerId() === id) setActiveViewerId(null)
      if (hintTimer.current != null) window.clearTimeout(hintTimer.current)
    },
    [id],
  )

  const activate = useCallback(() => {
    setActiveViewerId(id)
    setHint(false)
  }, [id])

  const deactivate = useCallback(() => {
    if (getActiveViewerId() === id) setActiveViewerId(null)
  }, [id])

  const registerReset = useCallback((fn: (() => void) | null) => {
    resetHandlerRef.current = fn
  }, [])

  const showHint = useCallback(() => {
    setHint(true)
    if (hintTimer.current != null) window.clearTimeout(hintTimer.current)
    hintTimer.current = window.setTimeout(() => {
      hintTimer.current = null
      setHint(false)
    }, 2200)
  }, [])

  const allowInteract = useCallback(() => {
    if (getActiveViewerId() === id) return true
    showHint()
    return false
  }, [id, showHint])

  const lastTapRef = useRef(0)

  useEffect(() => {
    if (!active) return
    const onPointerDown = (e: PointerEvent) => {
      const root = rootRef.current
      if (!root) return
      if (e.target instanceof Node && root.contains(e.target)) return
      deactivate()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        deactivate()
        return
      }
      if (e.key === 'r' || e.key === 'R') {
        if (e.metaKey || e.ctrlKey || e.altKey) return
        if (isEditableTarget(e.target)) return
        if (!resetHandlerRef.current) return
        e.preventDefault()
        resetHandlerRef.current()
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [active, deactivate])

  /** Casual scroll over an idle viewer → hint; do not block page scroll. */
  useEffect(() => {
    if (active) return
    const root = rootRef.current
    if (!root) return
    const onWheel = () => showHint()
    root.addEventListener('wheel', onWheel, { passive: true })
    return () => root.removeEventListener('wheel', onWheel)
  }, [active, showHint])

  const value = useMemo(
    () => ({ active, allowInteract, activate, deactivate, registerReset }),
    [active, allowInteract, activate, deactivate, registerReset],
  )

  return (
    <ViewerInteractionContext.Provider value={value}>
      <div
        ref={rootRef}
        className={cn(
          'viewer-interaction relative min-h-0 min-w-0',
          active && 'is-active',
          className,
        )}
        data-viewer-active={active ? 'true' : 'false'}
        data-lenis-prevent={active ? true : undefined}
        style={
          surface
            ? ({
                '--viewer-surface-top': `${surface.top}px`,
                '--viewer-surface-center': `${surface.center}px`,
                '--viewer-surface-width': `${surface.width}px`,
                '--viewer-surface-bottom': `${surface.bottom}px`,
              } as CSSProperties)
            : undefined
        }
        onDoubleClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          activate()
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== 'touch') return
          if ((e.target as Element | null)?.closest?.('button, .compare-handle, a, input')) return
          const now = Date.now()
          if (now - lastTapRef.current < 340) {
            e.preventDefault()
            activate()
            lastTapRef.current = 0
          } else {
            lastTapRef.current = now
          }
        }}
      >
        {children}

        {!active ? (
          <div className="viewer-interaction__badge" aria-hidden>
            <span className="viewer-interaction__badge-desktop">
              Double-click / double-tap to control
            </span>
            <span className="viewer-interaction__badge-mobile">Pinch to zoom · double-tap to pan</span>
          </div>
        ) : (
          <div className="viewer-interaction__badge is-live" aria-hidden>
            <span className="viewer-interaction__badge-desktop">
              Controls on · R reset · Esc to exit
            </span>
            <span className="viewer-interaction__badge-mobile">
              Pinch to zoom · drag to pan · tap outside to exit
            </span>
          </div>
        )}

        {hint && !active ? (
          <div className="viewer-interaction__hint" role="status">
            <MousePointerClick className="size-4 shrink-0" />
            <span>
              Pinch this {label} to zoom, or double-tap to pan. Casual scrolling won&apos;t change
              the view.
            </span>
          </div>
        ) : null}
      </div>
    </ViewerInteractionContext.Provider>
  )
}
