import { useEffect, useId, useRef, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ClipboardList,
  Compass,
  Home,
  Layers,
  Mountain,
  Store,
  X,
} from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import { forceUnlockBodyScroll } from '@/shared/lib/bodyScrollLock'
import { useOverlayScrollLock } from '@/shared/lib/useOverlayScrollLock'
import { AJNHAWK_PRODUCT_NAME, AJNHAWK_TAGLINE } from '@/shared/lib/branding'
import { AjnhawkLogo } from '@/shared/ui/AjnhawkLogo'
import { useAppStore, type WorkspaceTab } from '@/store/appStore'

const tabs: {
  id: WorkspaceTab
  label: string
  hint: string
  icon: typeof Home
  soon?: boolean
}[] = [
  { id: 'overview', label: 'Home', hint: 'Ortho, zones & live KPIs', icon: Home },
  {
    id: 'survey',
    label: 'Periodic Progress Monitoring',
    hint: 'Survey compare across dates',
    icon: Layers,
  },
  {
    id: 'progress',
    label: 'Construction Progress',
    hint: 'Villa / package floor-wise',
    icon: ClipboardList,
  },
  {
    id: 'siteprep',
    label: 'Site Preparation',
    hint: 'Master plan & DEM stills',
    icon: Mountain,
  },
  {
    id: 'sales',
    label: 'Sales',
    hint: 'Publish plots · track sold · buyer views',
    icon: Store,
    soon: true,
  },
]

type WorkspaceNavProps = {
  /** Only the primary header instance should own the drawer portal. */
  hostDrawer?: boolean
}

/** Hamburger in the top header — opens left workspace sidebar. */
export function WorkspaceNav({ hostDrawer = false }: WorkspaceNavProps) {
  const workspaceTab = useAppStore((s) => s.workspaceTab)
  const setWorkspaceTab = useAppStore((s) => s.setWorkspaceTab)
  const project = useAppStore((s) => s.project)
  const open = useAppStore((s) => s.workspaceMenuOpen)
  const setOpen = useAppStore((s) => s.setWorkspaceMenuOpen)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const edgeOpenTimer = useRef<number | null>(null)
  const leaveCloseTimer = useRef<number | null>(null)
  /** After close, ignore left-edge reopen for a beat (stops open/close flicker). */
  const edgeCooldownUntil = useRef(0)
  /**
   * While the pointer stays in the left margin after an open/close, block another
   * edge-open. Clears only after the pointer leaves past EXIT_X (hysteresis).
   */
  const edgeLatch = useRef(false)
  const openRef = useRef(open)
  openRef.current = open
  const isDrawerHost = hostDrawer
  const panelId = useId()
  const activeTab = tabs.find((t) => t.id === workspaceTab) ?? tabs[0]

  const EDGE_OPEN_X = 8
  const EDGE_KEEP_X = 28
  const EDGE_EXIT_X = 44

  const clearEdgeTimer = () => {
    if (edgeOpenTimer.current != null) {
      window.clearTimeout(edgeOpenTimer.current)
      edgeOpenTimer.current = null
    }
  }

  const clearLeaveCloseTimer = () => {
    if (leaveCloseTimer.current != null) {
      window.clearTimeout(leaveCloseTimer.current)
      leaveCloseTimer.current = null
    }
  }

  const closeMenu = (cooldownMs = 900) => {
    clearEdgeTimer()
    clearLeaveCloseTimer()
    edgeCooldownUntil.current = Date.now() + cooldownMs
    edgeLatch.current = true
    setOpen(false)
  }

  const scheduleLeaveClose = (e: ReactMouseEvent) => {
    const next = e.relatedTarget
    if (next instanceof Element && next.closest('.workspace-burger, .workspace-drawer, .workspace-drawer__scrim'))
      return
    // Drawer is inset ~0.55rem — pointer in the left margin / over scrim should keep menu open.
    if (e.clientX <= EDGE_KEEP_X) return
    clearLeaveCloseTimer()
    leaveCloseTimer.current = window.setTimeout(() => {
      leaveCloseTimer.current = null
      closeMenu(1100)
    }, 320)
  }

  useEffect(
    () => () => {
      clearEdgeTimer()
      clearLeaveCloseTimer()
    },
    [],
  )

  /** Document edge peek — latch prevents open/close flicker while parked on the left. */
  useEffect(() => {
    if (!isDrawerHost) return
    const onPointerMove = (e: PointerEvent) => {
      const x = e.clientX

      if (openRef.current) {
        clearEdgeTimer()
        if (x <= EDGE_KEEP_X) edgeLatch.current = true
        return
      }

      if (edgeLatch.current) {
        if (x > EDGE_EXIT_X) edgeLatch.current = false
        else {
          clearEdgeTimer()
          return
        }
      }

      if (Date.now() < edgeCooldownUntil.current) {
        clearEdgeTimer()
        return
      }

      if (x <= EDGE_OPEN_X) {
        if (edgeOpenTimer.current != null) return
        edgeOpenTimer.current = window.setTimeout(() => {
          edgeOpenTimer.current = null
          if (openRef.current) return
          if (edgeLatch.current) return
          if (Date.now() < edgeCooldownUntil.current) return
          edgeLatch.current = true
          setOpen(true)
        }, 480)
      } else {
        clearEdgeTimer()
      }
    }
    document.addEventListener('pointermove', onPointerMove, { passive: true })
    return () => document.removeEventListener('pointermove', onPointerMove)
  }, [isDrawerHost, setOpen])

  useEffect(() => {
    if (!open || !isDrawerHost) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, isDrawerHost])

  useOverlayScrollLock(Boolean(isDrawerHost && open))

  const go = (id: WorkspaceTab) => {
    setWorkspaceTab(id)
    closeMenu(400)
    forceUnlockBodyScroll()
    window.setTimeout(() => triggerRef.current?.focus(), 180)
  }

  const drawer =
    isDrawerHost &&
    createPortal(
      <AnimatePresence>
        {open ? (
          <div className="workspace-drawer-root" role="presentation">
            <motion.button
              type="button"
              className="workspace-drawer__scrim"
              aria-label="Close menu"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              onClick={() => closeMenu()}
            />

            <motion.aside
              id={panelId}
              className="workspace-drawer"
              data-lenis-prevent
              role="dialog"
              aria-modal="true"
              aria-label="Workspace menu"
              initial={{ x: '-105%', opacity: 0.85 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '-105%', opacity: 0.9 }}
              transition={{ type: 'spring', stiffness: 380, damping: 34, mass: 0.78 }}
              onMouseEnter={clearLeaveCloseTimer}
              onMouseLeave={scheduleLeaveClose}
            >
              <div className="workspace-drawer__glow" aria-hidden />
              <div className="workspace-drawer__grid" aria-hidden />

              <div className="workspace-drawer__brand">
                <AjnhawkLogo size="sm" className="workspace-drawer__logo" />
                <div className="min-w-0 flex-1">
                  <p className="workspace-drawer__brand-name">{AJNHAWK_PRODUCT_NAME}</p>
                  <p className="workspace-drawer__brand-tag">{AJNHAWK_TAGLINE}</p>
                </div>
                <button
                  type="button"
                  className="workspace-drawer__close"
                  aria-label="Close menu"
                  onClick={() => closeMenu()}
                >
                  <X className="size-4" strokeWidth={2.25} />
                </button>
              </div>

              {project ? (
                <div className="workspace-drawer__project">
                  <span className="workspace-drawer__project-kicker">
                    <Compass className="size-3 opacity-80" strokeWidth={2} />
                    Active site
                  </span>
                  <p className="workspace-drawer__project-name">{project.name}</p>
                  <p className="workspace-drawer__project-meta">
                    {project.location}
                    {project.totalAreaAcres ? ` · ${project.totalAreaAcres} acres` : ''}
                  </p>
                  <p className="workspace-drawer__project-now">
                    Viewing · {activeTab.label}
                  </p>
                </div>
              ) : null}

              <p className="workspace-drawer__section-label">Workspace</p>

              <nav className="workspace-drawer__nav" aria-label="Workspace sections">
                {tabs.map((tab, i) => {
                  const Icon = tab.icon
                  const isActive = tab.id === workspaceTab
                  return (
                    <motion.button
                      key={tab.id}
                      type="button"
                      className={cn(
                        'workspace-drawer__link',
                        isActive && 'is-active',
                        tab.soon && 'workspace-drawer__link--soon',
                      )}
                      aria-current={isActive ? 'page' : undefined}
                      initial={{ opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.05 + i * 0.045, duration: 0.28 }}
                      onClick={() => go(tab.id)}
                    >
                      <span className="workspace-drawer__link-icon-wrap" aria-hidden>
                        <Icon className="workspace-drawer__link-icon" strokeWidth={1.9} />
                      </span>
                      <span className="workspace-drawer__link-copy">
                        <span className="workspace-drawer__link-label">{tab.label}</span>
                        <span className="workspace-drawer__link-hint">{tab.hint}</span>
                      </span>
                      {tab.soon ? (
                        <span className="workspace-drawer__link-pill workspace-drawer__link-pill--soon">
                          Soon
                        </span>
                      ) : isActive ? (
                        <span className="workspace-drawer__link-pill">Now</span>
                      ) : null}
                    </motion.button>
                  )
                })}
              </nav>

              <div className="workspace-drawer__footer">
                <span>Esc to close</span>
                <span>Edge peek opens menu</span>
              </div>
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>,
      document.body,
    )

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={cn('workspace-burger', open && 'is-open')}
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        aria-label={open ? 'Close workspace menu' : 'Open workspace menu'}
        onClick={(e) => {
          e.stopPropagation()
          clearLeaveCloseTimer()
          clearEdgeTimer()
          if (open) closeMenu(500)
          else {
            edgeCooldownUntil.current = 0
            edgeLatch.current = true
            setOpen(true)
          }
        }}
        onMouseEnter={clearLeaveCloseTimer}
      >
        <span className="workspace-burger__bars" aria-hidden>
          <span className="workspace-burger__bar workspace-burger__bar--top" />
          <span className="workspace-burger__bar workspace-burger__bar--mid" />
          <span className="workspace-burger__bar workspace-burger__bar--bot" />
        </span>
      </button>
      {drawer}
    </>
  )
}
