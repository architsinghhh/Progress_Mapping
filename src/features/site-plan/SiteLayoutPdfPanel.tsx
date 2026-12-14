import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  Download,
  ExternalLink,
  FileText,
  Maximize2,
  Minimize2,
  RefreshCw,
} from 'lucide-react'
import { Panel } from '@/shared/ui/Panel'
import { useAppStore } from '@/store/appStore'
import { cn } from '@/shared/lib/utils'
import { BY_THE_WATERS_MASTER_LAYOUT_PDF } from '@/services/projects/projectAssets'

type PlanDoc = {
  id: string
  title: string
  subtitle: string
  src: string
}

const GREENFIELD_PLANS: PlanDoc[] = [
  {
    id: 'master',
    title: 'Master site layout',
    subtitle: 'Township plot / zoning layout',
    src: '/media/plans/greenfield-master-layout.pdf',
  },
  {
    id: 'infra',
    title: 'Infrastructure layout',
    subtitle: 'Roads · utilities · grading',
    src: '/media/plans/greenfield-infra-layout.pdf',
  },
]

const BTW_PLANS: PlanDoc[] = [
  {
    id: 'master',
    title: 'R2 master layout',
    subtitle: 'By the Waters · master site layout',
    src: BY_THE_WATERS_MASTER_LAYOUT_PDF,
  },
]

function plansForProject(projectId: string | undefined): PlanDoc[] {
  if (projectId === 'prj_by_the_waters') return BTW_PLANS
  if (projectId === 'prj_greenfield_s7') return GREENFIELD_PLANS
  return []
}

/** Site Preparation — embedded PDF viewer for layout plans. */
export function SiteLayoutPdfPanel() {
  const { projectId: routeProjectId } = useParams<{ projectId: string }>()
  const storeProjectId = useAppStore((s) => s.project?.id)
  const projectId = storeProjectId ?? routeProjectId
  const plans = useMemo(() => plansForProject(projectId), [projectId])
  const [activeId, setActiveId] = useState(plans[0]?.id ?? 'master')
  const [expanded, setExpanded] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [embedLoaded, setEmbedLoaded] = useState(false)

  useEffect(() => {
    setActiveId(plans[0]?.id ?? 'master')
  }, [plans])

  const active = plans.find((p) => p.id === activeId) ?? plans[0]

  useEffect(() => {
    setEmbedLoaded(false)
    if (!active?.src) return
    const fallback = window.setTimeout(() => setEmbedLoaded(true), 12_000)
    return () => window.clearTimeout(fallback)
  }, [active?.src, reloadKey])

  const hasPlans = plans.length > 0 && Boolean(active?.src)

  return (
    <Panel
      title="Site layout plans"
      accent="indigo"
      action={
        <span className="text-[10px] font-semibold text-slate-500">Site layout</span>
      }
      className="h-full"
      bodyClassName="flex flex-col gap-3 p-3"
    >
      {!hasPlans ? (
        <div className="pdf-viewer__empty min-h-[480px] rounded-xl border border-slate-200">
          <FileText className="size-8 text-slate-400" />
          <h4>No layout package for this site</h4>
          <p>Switch to By the Waters or the greenfield pilot to view a master layout PDF.</p>
        </div>
      ) : (
        <>
          <div className="pdf-viewer__toolbar">
            <div className="pdf-viewer__tabs" role="tablist" aria-label="Layout documents">
              {plans.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={p.id === active?.id}
                  className={cn('pdf-viewer__tab', p.id === active?.id && 'is-active')}
                  onClick={() => setActiveId(p.id)}
                >
                  <FileText className="size-3.5 shrink-0" />
                  <span className="min-w-0 text-left">
                    <span className="block truncate font-semibold">{p.title}</span>
                    <span className="block truncate text-[10px] font-medium opacity-70">
                      {p.subtitle}
                    </span>
                  </span>
                </button>
              ))}
            </div>

            <div className="pdf-viewer__actions">
              <button
                type="button"
                className="pdf-viewer__icon-btn"
                title="Reload"
                onClick={() => setReloadKey((k) => k + 1)}
              >
                <RefreshCw className="size-3.5" />
              </button>
              <button
                type="button"
                className="pdf-viewer__icon-btn"
                title={expanded ? 'Compact height' : 'Expand viewer'}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              </button>
              {active ? (
                <>
                  <a
                    className="pdf-viewer__icon-btn"
                    href={active.src}
                    target="_blank"
                    rel="noreferrer"
                    title="Open in new tab"
                  >
                    <ExternalLink className="size-3.5" />
                  </a>
                  <a className="pdf-viewer__icon-btn" href={active.src} download title="Download PDF">
                    <Download className="size-3.5" />
                  </a>
                </>
              ) : null}
            </div>
          </div>

          <div className={cn('pdf-viewer__frame', expanded && 'is-expanded')}>
            {!embedLoaded ? (
              <div className="pdf-viewer__loading">Loading layout PDF…</div>
            ) : null}

            {active ? (
              <iframe
                key={`${active.id}-${reloadKey}`}
                title={active.title}
                src={`${active.src}#toolbar=1&navpanes=0&view=FitH`}
                className="pdf-viewer__embed"
                onLoad={() => setEmbedLoaded(true)}
              />
            ) : null}
          </div>
        </>
      )}
    </Panel>
  )
}