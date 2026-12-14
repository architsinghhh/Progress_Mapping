import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowUpRight,
  MapPin,
  Building2,
  CalendarDays,
  Layers,
  FolderKanban,
  LogOut,
} from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { useAuth } from '@/features/auth/AuthContext'
import {
  canAccessBuilder,
  filterAllowedBuilders,
  filterAllowedProjects,
} from '@/features/auth/projectAccess'
import { AjnhawkLogo } from '@/shared/ui/AjnhawkLogo'
import { AppBrandFooter } from '@/shared/ui/AppBrandFooter'
import {
  AJNHAWK_COMPANY_NAME,
  AJNHAWK_PORTFOLIO_LEAD,
  AJNHAWK_PRODUCT_NAME,
} from '@/shared/lib/branding'
import { formatDate, cn, statusLabel, statusColor } from '@/shared/lib/utils'
import type { Builder, Project, ScheduleStatus } from '@/entities/types'
import { StatusBadge } from '@/shared/ui/StatusBadge'
import { ScheduleLegend } from '@/shared/ui/ScheduleLegend'

function projectDemoBadge(project: Project): { label: string; tone: 'live' | 'demo' } | null {
  if (project.illustrative) return { label: 'Illustrative demo', tone: 'demo' }
  if (project.excelSource) return { label: 'Live survey', tone: 'live' }
  if (project.hasSiteCapture) return { label: 'Pilot capture', tone: 'live' }
  return { label: 'Live survey', tone: 'live' }
}

function typeLabel(t: Project['type']) {
  const map: Record<Project['type'], string> = {
    township: 'Township',
    mall: 'Mall',
    plaza: 'Plaza',
    theme_park: 'Theme park',
    society: 'Society',
  }
  return map[t]
}

function BuilderCard({
  builder,
  projectCount,
  index,
  onOpen,
}: {
  builder: Builder
  projectCount: number
  index: number
  onOpen: () => void
}) {
  return (
    <motion.button
      type="button"
      layout
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.08 + index * 0.07 }}
      onClick={onOpen}
      className={cn('project-card', builder.illustrative && 'project-card--demo')}
    >
      <div className="project-card__top">
        <span className="project-card__type">Builder</span>
        <div className="project-card__badges">
          {builder.illustrative ? (
            <span className="project-card__pill project-card__pill--demo">Illustrative</span>
          ) : (
            <span className="project-card__pill project-card__pill--live">Live survey</span>
          )}
          <span className="project-card__pill project-card__pill--muted">
            {projectCount} site{projectCount === 1 ? '' : 's'}
          </span>
        </div>
      </div>
      <h2 className="project-card__title">{builder.name}</h2>
      <p className="project-card__headline">{builder.region}</p>
      <div className="project-card__meta">
        <span>
          <FolderKanban className="size-3.5 shrink-0" />
          <span className="min-w-0 break-words">Projects / {builder.name}</span>
        </span>
      </div>
      <div className="project-card__cta">
        View projects
        <ArrowUpRight className="size-4 shrink-0" />
      </div>
    </motion.button>
  )
}

function ProjectCard({
  project,
  index,
  onOpen,
}: {
  project: Project
  index: number
  onOpen: () => void
}) {
  const accent = statusColor(project.scheduleStatus)
  const demoBadge = projectDemoBadge(project)

  return (
    <motion.button
      type="button"
      layout
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.08 + index * 0.07 }}
      onClick={onOpen}
      className={cn(
        'project-card',
        `project-card--status-${project.scheduleStatus}`,
        project.illustrative && 'project-card--demo',
      )}
      style={
        {
          ['--project-status' as string]: accent,
          borderColor: `${accent}48`,
          background: `linear-gradient(160deg, #ffffff 35%, ${accent}18 100%)`,
        } as CSSProperties
      }
    >
      <div
        className="project-card__glow"
        aria-hidden
        style={{ background: accent, opacity: 0.35 }}
      />
      <div className="project-card__top">
        <span className="project-card__type">{typeLabel(project.type)}</span>
        <div className="project-card__badges">
          {demoBadge ? (
            <span
              className={cn(
                'project-card__pill',
                demoBadge.tone === 'demo' ? 'project-card__pill--demo' : 'project-card__pill--live',
              )}
            >
              {demoBadge.label}
            </span>
          ) : null}
          <StatusBadge status={project.scheduleStatus} remark={project.remark} />
        </div>
      </div>

      <h2 className="project-card__title">{project.name}</h2>
      <p className="project-card__headline">{project.headline}</p>

      <div className="project-card__meta">
        <span>
          <MapPin className="size-3.5 shrink-0" />
          <span className="min-w-0 break-words">{project.location}</span>
        </span>
        <span>
          <Layers className="size-3.5 shrink-0" />
          {project.zoneCount} zones
        </span>
        <span>
          <CalendarDays className="size-3.5 shrink-0" />
          Survey {formatDate(project.lastSurveyDate)}
        </span>
      </div>

      <div className="project-card__progress">
        <div className="project-card__progress-row">
          <span>Overall progress</span>
          <strong style={{ color: accent }}>{project.overallProgress}%</strong>
        </div>
        <div className="project-card__bar">
          <motion.span
            initial={{ width: 0 }}
            animate={{ width: `${project.overallProgress}%` }}
            transition={{ duration: 0.8, delay: 0.2 + index * 0.08, ease: [0.22, 1, 0.36, 1] }}
            style={{ background: accent }}
          />
        </div>
        <div className="project-card__progress-row project-card__progress-row--muted">
          <span style={{ color: accent, fontWeight: 700 }}>{statusLabel(project.scheduleStatus)}</span>
          <span>{project.totalAreaAcres} acres</span>
        </div>
      </div>

      <div className="project-card__cta">
        Open workspace
        <ArrowUpRight className="size-4" />
      </div>
    </motion.button>
  )
}

export function ProjectPortfolioPage() {
  const navigate = useNavigate()
  const { user, bypass, logout } = useAuth()
  const { builderId } = useParams<{ builderId?: string }>()
  const builders = useAppStore((s) => s.builders)
  const projects = useAppStore((s) => s.projects)
  const portfolioReady = useAppStore((s) => s.portfolioReady)
  const loading = useAppStore((s) => s.loading)
  const loadPortfolio = useAppStore((s) => s.loadPortfolio)
  const [filter, setFilter] = useState<'all' | ScheduleStatus>('all')

  useEffect(() => {
    void loadPortfolio()
  }, [loadPortfolio])

  const visibleBuilders = useMemo(() => {
    const list = filterAllowedBuilders(builders, user, bypass)
    return [...list].sort((a, b) => Number(Boolean(a.illustrative)) - Number(Boolean(b.illustrative)))
  }, [builders, user, bypass])
  const visibleProjects = useMemo(
    () => filterAllowedProjects(projects, user, bypass),
    [projects, user, bypass],
  )

  const activeBuilder = useMemo(
    () => (builderId ? visibleBuilders.find((b) => b.id === builderId) : null),
    [visibleBuilders, builderId],
  )

  const builderProjects = useMemo(() => {
    if (!builderId) return []
    return visibleProjects.filter((p) => p.builderId === builderId)
  }, [visibleProjects, builderId])

  const filtered = useMemo(() => {
    const list =
      filter === 'all'
        ? builderProjects
        : builderProjects.filter((p) => p.scheduleStatus === filter)
    // Live survey packages first; illustrative demos after.
    return [...list].sort(
      (a, b) => Number(Boolean(a.illustrative)) - Number(Boolean(b.illustrative)),
    )
  }, [builderProjects, filter])

  const avgProgress = builderProjects.length
    ? Math.round(builderProjects.reduce((s, p) => s + p.overallProgress, 0) / builderProjects.length)
    : 0

  const showBuilders = !builderId

  if (portfolioReady && builderId && !canAccessBuilder(user, builderId, bypass)) {
    return <Navigate to="/" replace />
  }
  if (portfolioReady && !builderId && visibleBuilders.length === 1) {
    return <Navigate to={`/builders/${visibleBuilders[0].id}`} replace />
  }

  return (
    <div className="app-bg min-h-screen">
      <div className="app-bg__grid" aria-hidden />
      <div className="app-bg__orb app-bg__orb--a" aria-hidden />
      <div className="app-bg__orb app-bg__orb--b" aria-hidden />

      <div className="app-content relative z-[1] flex min-h-screen flex-col">
        <header className="portfolio-hero">
          <div className="portfolio-hero__brand">
            <AjnhawkLogo size="lg" className="portfolio-hero__logo" />
            <div className="min-w-0">
              <p className="portfolio-hero__brand-name">{AJNHAWK_COMPANY_NAME}</p>
              <p className="badge">{AJNHAWK_PRODUCT_NAME}</p>
              <h1 className="portfolio-hero__title">
                {showBuilders
                  ? 'Builders'
                  : (activeBuilder?.name ?? 'Builder projects')}
              </h1>
              <p className="portfolio-hero__sub">
                {showBuilders
                  ? AJNHAWK_PORTFOLIO_LEAD
                  : activeBuilder?.illustrative
                    ? 'Illustrative demo sites — mock plans for product walkthroughs. Prefer Suryam for live survey stills.'
                    : 'Live survey packages — ortho, DEM, drawings, and 3D scoped to this builder.'}
              </p>
            </div>
          </div>

          <div className="portfolio-hero__stats">
            {user && !bypass ? (
              <button
                type="button"
                className="portfolio-stat"
                onClick={() => {
                  void logout().then(() => navigate('/login'))
                }}
                title={user.email}
              >
                <LogOut className="size-4 opacity-70" />
                <div>
                  <strong className="truncate">{user.username}</strong>
                  <span>Sign out</span>
                </div>
              </button>
            ) : null}
            {showBuilders ? (
              <div className="portfolio-stat">
                <Building2 className="size-4 opacity-70" />
                <div>
                  <strong>{visibleBuilders.length}</strong>
                  <span>Builders</span>
                </div>
              </div>
            ) : (
              <>
                <div className="portfolio-stat">
                  <Building2 className="size-4 opacity-70" />
                  <div>
                    <strong>{builderProjects.length}</strong>
                    <span>Active sites</span>
                  </div>
                </div>
                <div className="portfolio-stat">
                  <div>
                    <strong>{avgProgress}%</strong>
                    <span>Avg progress</span>
                  </div>
                </div>
                <div className="portfolio-stat">
                  <div>
                    <strong>{activeBuilder?.region ?? '—'}</strong>
                    <span>Region</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-10">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1.5">
              {!showBuilders && visibleBuilders.length > 1 ? (
                <button
                  type="button"
                  className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                  onClick={() => navigate('/')}
                >
                  <ArrowLeft className="size-3.5" />
                  All builders
                </button>
              ) : null}
              <h2 className="font-display text-lg font-bold text-slate-800">
                {showBuilders ? 'Builder organisations' : 'Project sites'}
              </h2>
              {!showBuilders ? <ScheduleLegend /> : null}
            </div>
            {!showBuilders ? (
              <div className="chip-row">
                {(
                  [
                    ['all', 'All'],
                    ['behind', 'Behind Schedule'],
                    ['on_track', 'On Schedule'],
                    ['ahead', 'Ahead of Schedule'],
                    ['completed', 'Completed'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={cn('layer-chip', filter === id && 'is-active')}
                    style={
                      id !== 'all' && filter === id
                        ? {
                            borderColor: statusColor(id as ScheduleStatus),
                            color: statusColor(id as ScheduleStatus),
                            background: `${statusColor(id as ScheduleStatus)}14`,
                          }
                        : undefined
                    }
                  >
                    {id !== 'all' ? (
                      <span
                        className="mr-1.5 inline-block size-1.5 rounded-full"
                        style={{ background: statusColor(id as ScheduleStatus) }}
                      />
                    ) : null}
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {!portfolioReady || loading ? (
            <div className="flex min-h-[280px] items-center justify-center text-sm text-slate-500">
              Loading portfolio…
            </div>
          ) : showBuilders && visibleBuilders.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">
              This login is not assigned to any builder. Ask an admin to set builderIds on the MongoDB user.
            </p>
          ) : showBuilders ? (
            <AnimatePresence mode="popLayout">
              <div className="project-grid">
                {visibleBuilders.map((b, i) => (
                  <BuilderCard
                    key={b.id}
                    builder={b}
                    projectCount={visibleProjects.filter((p) => p.builderId === b.id).length}
                    index={i}
                    onOpen={() => navigate(`/builders/${b.id}`)}
                  />
                ))}
              </div>
            </AnimatePresence>
          ) : (
            <AnimatePresence mode="popLayout">
              <div className="project-grid">
                {filtered.map((p, i) => (
                  <ProjectCard
                    key={p.id}
                    project={p}
                    index={i}
                    onOpen={() => void navigate(`/projects/${p.id}`)}
                  />
                ))}
              </div>
              {filtered.length === 0 && (
                <p className="py-16 text-center text-sm text-slate-500">
                  No sites match this filter.
                </p>
              )}
            </AnimatePresence>
          )}
        </main>

        <AppBrandFooter compact />
      </div>
    </div>
  )
}
