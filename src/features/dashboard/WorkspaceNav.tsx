import { useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ClipboardList,
  Home,
  Layers,
  Menu,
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
  icon: typeof Home
}[] = [
  { id: 'overview', label: 'Home', icon: Home },
  { id: 'survey', label: 'Periodic Progress Monitoring', icon: Layers },
  { id: 'progress', label: 'Construction Progress', icon: ClipboardList },
  { id: 'siteprep', label: 'Site Preparation', icon: Mountain },
]

/** Only one drawer portal — header mounts two burger buttons (shell + pinned). */
let drawerHostClaimed = false

/** Hamburger in the top header — opens left workspace sidebar. */
export function WorkspaceNav() {
  const workspaceTab = useAppStore((s) => s.workspaceTab)
  const setWorkspaceTab = useAppStore((s) => s.setWorkspaceTab)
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
    // Do not lock body overflow here — restoring it after tab changes was
    // stranding overflow:hidden and killing the page scrollbar.
    return () => document.removeEventListener('keydown', onKey)
  }, [open, isDrawerHost, setOpen])

  // Whenever the menu closes, make sure the page can scroll again.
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
              transition={{ duration: 0.2 }}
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
              initial={{ x: '-105%' }}
              animate={{ x: 0 }}
              exit={{ x: '-105%' }}
              transition={{ type: 'spring', stiffness: 400, damping: 36, mass: 0.82 }}
              onMouseEnter={clearLeaveCloseTimer}
              onMouseLeave={scheduleLeaveClose}
            >
              <div className="workspace-drawer__brand">
                <AjnhawkLogo size="sm" className="workspace-drawer__logo" />
                <div>
                  <p className="workspace-drawer__brand-name">{AJNHAWK_COMPANY_NAME}</p>
                  <p className="workspace-drawer__brand-tag">{AJNHAWK_TAGLINE}</p>
                </div>
              </div>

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
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.04 + i * 0.04, duration: 0.28 }}
                      onClick={() => go(tab.id)}
                    >
                      <Icon className="workspace-drawer__link-icon" strokeWidth={1.85} />
                      <span>{tab.label}</span>
                    </motion.button>
                  )
                })}
              </nav>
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
        {open ? <X className="size-5" strokeWidth={2.25} /> : <Menu className="size-5" strokeWidth={2.25} />}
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
