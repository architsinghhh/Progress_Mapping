import { useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ClipboardList,
  Compass,
  Home,
  Layers,
  Mountain,
  X,
} from 'lucide-react'
import { cn } from '@/shared/lib/utils'
import { forceUnlockBodyScroll } from '@/shared/lib/bodyScrollLock'
import { AJNHAWK_COMPANY_NAME, AJNHAWK_TAGLINE } from '@/shared/lib/branding'
import { AjnhawkLogo } from '@/shared/ui/AjnhawkLogo'
import { useAppStore, type WorkspaceTab } from '@/store/appStore'

const tabs: {
  id: WorkspaceTab
  label: string
  hint: string
  icon: typeof Home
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
    hint: 'Master plan, DEM & contours',
    icon: Mountain,
  },
]

/** Only one drawer portal — header mounts two burger buttons (shell + pinned). */
let drawerHostClaimed = false

/** Hamburger in the top header — opens left workspace sidebar. */
export function WorkspaceNav() {
  const workspaceTab = useAppStore((s) => s.workspaceTab)
  const setWorkspaceTab = useAppStore((s) => s.setWorkspaceTab)
  const project = useAppStore((s) => s.project)
  const open = useAppStore((s) => s.workspaceMenuOpen)
  const setOpen = useAppStore((s) => s.setWorkspaceMenuOpen)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const edgeOpenTimer = useRef<number | null>(null)
  const leaveCloseTimer = useRef<number | null>(null)
  const [isDrawerHost] = useState(() => {
    if (drawerHostClaimed) return false
    drawerHostClaimed = true
    return true
  })
  const panelId = useId()
  const activeTab = tabs.find((t) => t.id === workspaceTab) ?? tabs[0]

  useEffect(() => {
    return () => {
      if (isDrawerHost) drawerHostClaimed = false
    }
  }, [isDrawerHost])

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

  const scheduleLeaveClose = (e: ReactMouseEvent) => {
    const next = e.relatedTarget
    if (next instanceof Element && next.closest('.workspace-burger, .workspace-drawer')) return
    clearLeaveCloseTimer()
    leaveCloseTimer.current = window.setTimeout(() => {
      leaveCloseTimer.current = null
      setOpen(false)
    }, 200)
  }

  useEffect(
    () => () => {
      clearEdgeTimer()
      clearLeaveCloseTimer()
    },
    [],
  )

  useEffect(() => {
    if (!open || !isDrawerHost) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, isDrawerHost, setOpen])

  useEffect(() => {
    if (open || !isDrawerHost) return
    forceUnlockBodyScroll()
  }, [open, isDrawerHost])

  const go = (id: WorkspaceTab) => {
    clearLeaveCloseTimer()
    setWorkspaceTab(id)
    setOpen(false)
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
              onClick={() => {
                clearLeaveCloseTimer()
                setOpen(false)
              }}
            />

            <motion.aside
              id={panelId}
              className="workspace-drawer"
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
                  <p className="workspace-drawer__brand-name">{AJNHAWK_COMPANY_NAME}</p>
                  <p className="workspace-drawer__brand-tag">{AJNHAWK_TAGLINE}</p>
                </div>
                <button
                  type="button"
                  className="workspace-drawer__close"
                  aria-label="Close menu"
                  onClick={() => {
                    clearLeaveCloseTimer()
                    setOpen(false)
                  }}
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
                      className={cn('workspace-drawer__link', isActive && 'is-active')}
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
                      {isActive ? (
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
          setOpen(!open)
        }}
        onMouseEnter={clearLeaveCloseTimer}
      >
        <span className="workspace-burger__bars" aria-hidden>
          <span className="workspace-burger__bar workspace-burger__bar--top" />
          <span className="workspace-burger__bar workspace-burger__bar--mid" />
          <span className="workspace-burger__bar workspace-burger__bar--bot" />
        </span>
      </button>
      {isDrawerHost &&
        !open &&
        createPortal(
          <div
            className="fixed top-0 left-0 z-[150] h-full w-1"
            aria-hidden
            title="Hold at left edge to open menu"
            onMouseEnter={() => {
              clearEdgeTimer()
              edgeOpenTimer.current = window.setTimeout(() => {
                edgeOpenTimer.current = null
                setOpen(true)
              }, 280)
            }}
            onMouseLeave={clearEdgeTimer}
          />,
          document.body,
        )}
      {drawer}
    </>
  )
}
