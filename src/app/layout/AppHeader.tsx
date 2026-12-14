import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, FileText, LayoutGrid, Crosshair, LogOut, X } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { formatDate, formatMonthYear, cn } from '@/shared/lib/utils'
import { AjnhawkLogo } from '@/shared/ui/AjnhawkLogo'
import { StatusBadge } from '@/shared/ui/StatusBadge'
import { WorkspaceNav } from '@/features/dashboard/WorkspaceNav'
import { TimelapseBar, useTimelapsePlayback } from '@/features/timelapse/TimelapseBar'
import { useAuth } from '@/features/auth/AuthContext'
import { filterAllowedProjects } from '@/features/auth/projectAccess'
import { useOverlayScrollLock } from '@/shared/lib/useOverlayScrollLock'

export function AppHeader() {
  const navigate = useNavigate()
  const { user, bypass, logout } = useAuth()
  const project = useAppStore((s) => s.project)
  const projects = useAppStore((s) => s.projects)
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const setSummaryOpen = useAppStore((s) => s.setSummaryOpen)
  const exitToPortfolio = useAppStore((s) => s.exitToPortfolio)
  const [menuOpen, setMenuOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)

  useTimelapsePlayback()
  useOverlayScrollLock(menuOpen)

  const mission = missions[activeMissionIndex]
  const otherProjects = useMemo(
    () =>
      filterAllowedProjects(projects, user, bypass).filter(
        (p) => p.id !== project?.id && (!project?.builderId || p.builderId === project.builderId),
      ),
    [projects, project?.id, project?.builderId, user, bypass],
  )

  // When the full header scrolls out, pin a slim timeline bar (no height flicker).
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        // rootMargin bottom negative = wait until header fully leaves
        setPinned(!entry.isIntersecting)
      },
      { root: null, threshold: 0, rootMargin: '-8px 0px 0px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  const goBuilderProjects = () => {
    closeMenu()
    exitToPortfolio()
    navigate(project?.builderId ? `/builders/${project.builderId}` : '/')
  }

  const projectSwitcher =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {menuOpen ? (
              <div className="project-switch-root" key="project-switch">
                <motion.button
                  type="button"
                  aria-label="Close project switcher"
                  className="project-switch-scrim"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={closeMenu}
                />
                <motion.div
                  ref={sheetRef}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Switch project"
                  className="project-switch-menu project-switch-menu--sheet"
                  initial={{ opacity: 0, y: 28 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 18 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.7 }}
                >
                  <div className="project-switch-menu__head">
                    <p className="project-switch-menu__title">Switch project</p>
                    <button
                      type="button"
                      className="project-switch-menu__close"
                      aria-label="Close"
                      onClick={closeMenu}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <button type="button" className="project-switch-menu__all" onClick={goBuilderProjects}>
                    <LayoutGrid className="size-3.5" />
                    Builder projects
                  </button>
                  {project ? (
                    <div className="project-switch-menu__current">
                      <span className="min-w-0 flex-1 text-left">
                        <span className="block truncate font-semibold text-slate-800">{project.name}</span>
                        <span className="block truncate text-[10px] text-slate-400">
                          Current · {project.location}
                        </span>
                      </span>
                      <StatusBadge status={project.scheduleStatus} remark={project.remark} />
                    </div>
                  ) : null}
                  {otherProjects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="project-switch-menu__item"
                      onClick={() => {
                        closeMenu()
                        void navigate(`/projects/${p.id}`)
                      }}
                    >
                      <span className="min-w-0 flex-1 text-left">
                        <span className="block truncate font-semibold text-slate-800">{p.name}</span>
                        <span className="block truncate text-[10px] text-slate-400">{p.location}</span>
                      </span>
                      <StatusBadge status={p.scheduleStatus} remark={p.remark} />
                    </button>
                  ))}
                </motion.div>
              </div>
            ) : null}
          </AnimatePresence>,
          document.body,
        )
      : null

  return (
    <>
      <header className="topbar-shell">
        <div className="topbar">
          <div className="topbar__main">
            <div className="topbar-brand">
              <WorkspaceNav hostDrawer />
              <AjnhawkLogo
                size="md"
                title="All project sites"
                onClick={() => {
                  exitToPortfolio()
                  navigate(project?.builderId ? `/builders/${project.builderId}` : '/')
                }}
              />

              <div className="topbar-brand__copy">
                <p className="badge">Ajnhawk · Progress Mapping</p>
                <button
                  ref={triggerRef}
                  type="button"
                  className="topbar-project-switch"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-expanded={menuOpen}
                  aria-haspopup="dialog"
                >
                  <h1>
                    <span className="topbar-project-name">{project?.name ?? 'Project'}</span>
                    {project ? (
                      <span className="topbar-project-type">{typeHint(project.type)}</span>
                    ) : null}
                  </h1>
                  <ChevronDown
                    className={cn('size-4 shrink-0 text-slate-400 transition', menuOpen && 'rotate-180')}
                  />
                </button>
                {project ? (
                  <p className="topbar-sub">
                    {project.location} · {project.totalAreaAcres} acres · Target{' '}
                    {formatDate(project.targetDate)}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="topbar__actions">
              <button
                type="button"
                className="layer-chip inline-flex items-center gap-1.5"
                onClick={goBuilderProjects}
              >
                <LayoutGrid className="size-3.5" />
                Sites
              </button>

              <button
                type="button"
                className="layer-chip inline-flex items-center gap-1.5"
                onClick={() => setSummaryOpen(true)}
              >
                <FileText className="size-3.5" />
                Exec summary
              </button>

              {mission ? (
                <div className="mission-chip hidden sm:inline-flex">
                  <Crosshair className="size-3.5 opacity-70" />
                  {mission.label} · {formatMonthYear(mission.date)}
                </div>
              ) : null}

              {user && !bypass ? (
                <button
                  type="button"
                  className="layer-chip layer-chip--logout inline-flex items-center gap-1.5"
                  title={user.email}
                  onClick={() => {
                    void logout().then(() => navigate('/login'))
                  }}
                >
                  <LogOut className="size-3.5" />
                  <span className="hidden sm:inline">{user.username}</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="topbar__timeline">
            <TimelapseBar embedded />
          </div>
        </div>
        {/* Detect when full header has left the viewport */}
        <div ref={sentinelRef} className="topbar-sentinel" aria-hidden />
      </header>

      {projectSwitcher}

      <AnimatePresence>
        {pinned ? (
          <motion.div
            key="pinned-timeline"
            className="topbar-pinned"
            initial={{ y: -28, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -20, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 36, mass: 0.7 }}
          >
            <div className="topbar-pinned__inner">
              <WorkspaceNav />
              <div className="topbar-pinned__project">
                <span className="topbar-pinned__name">{project?.name ?? 'Project'}</span>
                {mission ? (
                  <span className="topbar-pinned__stage">{mission.label}</span>
                ) : null}
              </div>
              <div className="topbar-pinned__timeline">
                <TimelapseBar embedded compact />
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  )
}

function typeHint(t: string) {
  if (t === 'township') return 'Township'
  if (t === 'mall') return 'Mall'
  if (t === 'society') return 'Society'
  return ''
}
