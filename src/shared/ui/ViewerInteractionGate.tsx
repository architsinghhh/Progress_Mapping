import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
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
}

const ViewerInteractionContext = createContext<ViewerInteractionContextValue | null>(null)

export function useViewerInteraction() {
  const ctx = useContext(ViewerInteractionContext)
  if (!ctx) {
    return {
      active: true,
      allowInteract: () => true,
      activate: () => {},
      deactivate: () => {},
    } satisfies ViewerInteractionContextValue
  }
  return ctx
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
  const [active, setActive] = useState(() => getActiveViewerId() === id)
  const [hint, setHint] = useState(false)
  const hintTimer = useRef<number | null>(null)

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

  useEffect(() => {
    if (!active) return
    const onPointerDown = (e: PointerEvent) => {
      const root = rootRef.current
      if (!root) return
      if (e.target instanceof Node && root.contains(e.target)) return
      deactivate()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') deactivate()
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
    () => ({ active, allowInteract, activate, deactivate }),
    [active, allowInteract, activate, deactivate],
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
        onDoubleClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          activate()
        }}
      >
        {children}

        {!active ? (
          <div className="viewer-interaction__badge" aria-hidden>
            Double-click to control
          </div>
        ) : (
          <div className="viewer-interaction__badge is-live" aria-hidden>
            Controls on · Esc or click outside to exit
          </div>
        )}

        {hint && !active ? (
          <div className="viewer-interaction__hint" role="status">
            <MousePointerClick className="size-4 shrink-0" />
            <span>
              Double-click this {label} to zoom and pan. Casual scrolling won&apos;t change the view.
            </span>
          </div>
        ) : null}
      </div>
    </ViewerInteractionContext.Provider>
  )
}
