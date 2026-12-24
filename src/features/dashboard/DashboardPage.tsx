import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AppHeader } from '@/app/layout/AppHeader'
import { useAppStore } from '@/store/appStore'
import { KpiStrip } from '@/features/dashboard/KpiStrip'
import { ZoneProgressStrip } from '@/features/dashboard/ZoneProgressStrip'
import { SitePlanPanel } from '@/features/site-plan/SitePlanPanel'
import { FloorWisePanel } from '@/features/progress/FloorWisePanel'
import { ProgressChartPanel } from '@/features/analytics/ProgressChartPanel'
import { StageGanttPanel } from '@/features/schedule/StagePanels'
import { ComparisonPanel } from '@/features/comparison/ComparisonPanel'
import { SitePrepDemPanel } from '@/features/comparison/SitePrepDemPanel'
import { SiteLayoutPdfPanel } from '@/features/site-plan/SiteLayoutPdfPanel'
import { SiteLayoutDxfPanel } from '@/features/site-plan/SiteLayoutDxfPanel'
import { InsightsPanel } from '@/features/insights/InsightsPanel'
import { VolumePanel } from '@/features/volume/VolumePanel'
import { ModelComparePanel } from '@/features/model3d/ModelComparePanel'
import { SalesTab } from '@/features/sales/SalesTab'
import { EvidenceDrawer } from '@/features/evidence/EvidenceDrawer'
import { ExecutiveSummaryModal } from '@/features/dashboard/ExecutiveSummaryModal'
import { AppBrandFooter } from '@/shared/ui/AppBrandFooter'
import { AjnhawkLogo } from '@/shared/ui/AjnhawkLogo'
import { useAuth } from '@/features/auth/AuthContext'
import { canAccessBuilder } from '@/features/auth/projectAccess'

function BootScreen({ label }: { label?: string }) {
  return (
    <div className="boot-screen app-bg">
      <div className="app-bg__grid" aria-hidden />
      <div className="app-bg__orb app-bg__orb--a" aria-hidden />
      <div className="app-bg__orb app-bg__orb--b" aria-hidden />
      <motion.div
        className="boot-card"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <AjnhawkLogo size="lg" className="mx-auto" />
        <p className="mt-4 text-sm font-medium text-[#64748b]">
          {label ?? 'Loading workspace…'}
        </p>
        <div className="boot-bar">
          <span />
        </div>
      </motion.div>
    </div>
  )
}

function HomeTab() {
  return (
    <div className="flex flex-col gap-5">
      {/* Desktop: fixed viewport split. Mobile: grow with content so township list isn't crushed. */}
      <div className="site-plan-home-shell min-h-[560px] h-[min(70vh,640px)] max-lg:h-auto max-lg:min-h-0 [&>*]:h-full max-lg:[&>*]:h-auto">
        <SitePlanPanel />
      </div>
      <div className="min-h-[360px] [&>*]:min-h-[360px]">
        <InsightsPanel />
      </div>
    </div>
  )
}

function SitePreparationTab() {
  const projectId = useAppStore((s) => s.project?.id)
  const volumes = useAppStore((s) => s.volumes)
  const isSage = projectId === 'prj_sage_repose'
  const showVolumes = volumes.length > 0

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 xl:grid-cols-12 xl:items-stretch">
        <div
          className={
            showVolumes
              ? 'siteprep-dem-shell siteprep-dem-shell--split xl:col-span-7'
              : 'siteprep-dem-shell siteprep-dem-shell--full xl:col-span-12'
          }
        >
          <SitePrepDemPanel />
        </div>
        {showVolumes ? (
          <div className="siteprep-dem-shell siteprep-dem-shell--split xl:col-span-5">
            <VolumePanel />
          </div>
        ) : null}
      </div>
      <div className="min-h-[min(72vh,780px)] [&>*]:min-h-[min(72vh,780px)]">
        {isSage ? <SiteLayoutDxfPanel /> : <SiteLayoutPdfPanel />}
      </div>
    </div>
  )
}

function ProgressTab() {
  return (
    <div className="flex flex-col gap-5">
      <FloorWisePanel />
      <div className="min-h-0">
        <ProgressChartPanel />
      </div>
      <div className="min-h-[260px]">
        <StageGanttPanel />
      </div>
    </div>
  )
}

function PeriodicMonitoringTab() {
  const ppmFocusMode = useAppStore((s) => s.ppmFocusMode)
  const selectedFootprintId = useAppStore((s) => s.selectedFootprintId)

  useEffect(() => {
    if (ppmFocusMode !== '3d' || !selectedFootprintId) return
    document.getElementById('ppm-3d')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [ppmFocusMode, selectedFootprintId])

  return (
    <div className="flex flex-col gap-5">
      <div id="ppm-compare" className="min-h-[580px]">
        <ComparisonPanel />
      </div>
      <div id="ppm-3d" className="min-h-[560px]">
        <ModelComparePanel />
      </div>
    </div>
  )
}

export function DashboardPage() {
  const { projectId } = useParams<{ projectId: string }>()
  const navigate = useNavigate()
  const ready = useAppStore((s) => s.ready)
  const openProject = useAppStore((s) => s.openProject)
  const exitToPortfolio = useAppStore((s) => s.exitToPortfolio)
  const workspaceTab = useAppStore((s) => s.workspaceTab)
  const project = useAppStore((s) => s.project)
  const selectedFootprintId = useAppStore((s) => s.selectedFootprintId)
  const selectFootprint = useAppStore((s) => s.selectFootprint)
  const orthoFullscreen = useAppStore((s) => s.orthoFullscreen)
  const { user, bypass } = useAuth()

  useEffect(() => {
    if (!projectId) {
      navigate('/', { replace: true })
      return
    }
    void openProject(projectId).catch(() => {
      exitToPortfolio()
      navigate('/', { replace: true })
    })
  }, [projectId, openProject, exitToPortfolio, navigate])

  useEffect(() => {
    if (!project || project.id !== projectId) return
    if (canAccessBuilder(user, project.builderId, bypass)) return
    exitToPortfolio()
    navigate('/', { replace: true })
  }, [project, projectId, user, bypass, exitToPortfolio, navigate])

  useEffect(() => {
    if (!selectedFootprintId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || orthoFullscreen) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return
      }
      selectFootprint(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedFootprintId, selectFootprint, orthoFullscreen])

  return (
    <AnimatePresence mode="wait">
      {!ready || !project || project.id !== projectId ? (
        <BootScreen key="boot" label={projectId ? 'Opening project workspace…' : undefined} />
      ) : !canAccessBuilder(user, project.builderId, bypass) ? (
        <BootScreen key="denied" label="This login cannot open that site…" />
      ) : (
        <motion.div
          key={projectId}
          className="app-bg flex h-full min-h-screen flex-col"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35 }}
        >
          <div className="app-bg__grid" aria-hidden />
          <div className="app-bg__orb app-bg__orb--a" aria-hidden />
          <div className="app-bg__orb app-bg__orb--b" aria-hidden />

          <div className="app-content flex min-h-screen flex-col">
            <AppHeader />

            <main className="mx-auto flex w-full max-w-[1720px] flex-1 flex-col gap-4 px-4 py-4">
              <KpiStrip />
              <ZoneProgressStrip />

              <AnimatePresence mode="wait">
                <motion.div
                  key={workspaceTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25 }}
                >
                  {workspaceTab === 'overview' && <HomeTab />}
                  {workspaceTab === 'siteprep' && <SitePreparationTab />}
                  {workspaceTab === 'progress' && <ProgressTab />}
                  {workspaceTab === 'survey' && <PeriodicMonitoringTab />}
                  {workspaceTab === 'sales' && <SalesTab />}
                </motion.div>
              </AnimatePresence>
            </main>

            <AppBrandFooter
              compact
              onLogoClick={() => {
                exitToPortfolio()
                navigate('/')
              }}
            />
            <EvidenceDrawer />
            <ExecutiveSummaryModal />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
