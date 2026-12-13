import { excelSourceForProject } from '@/services/excel/loadSiteExcel'
import { latestOrthoUrl, surveyOrthosForProject } from '@/features/comparison/orthoSource'
import { surveyDemsForProject } from '@/features/comparison/demSource'
import { localGlbAssetsForProject } from '@/features/model3d/modelSource'
import type { Project } from '@/entities/types'

const warmed = new Set<string>()
let siblingTimer: ReturnType<typeof setTimeout> | null = null

function unique(urls: (string | null | undefined)[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const u of urls) {
    if (!u || seen.has(u)) continue
    seen.add(u)
    out.push(u)
  }
  return out
}

/** Home-critical URLs only — excel + latest ortho (not both GLBs / every DEM). */
export function homeMediaUrlsForProject(projectId: string): string[] {
  const orthos = surveyOrthosForProject(projectId)
  const latest = latestOrthoUrl(projectId) ?? orthos[orthos.length - 1]?.url
  return unique([excelSourceForProject(projectId), latest])
}

/** Heavier follow-ups once the user is idle on a site (prior ortho, default GLB, latest DEM). */
export function secondaryMediaUrlsForProject(projectId: string): string[] {
  const orthos = surveyOrthosForProject(projectId)
  const dems = surveyDemsForProject(projectId)
  const glbs = localGlbAssetsForProject(projectId)
  return unique([
    orthos[0]?.url, // older / Then ortho
    dems[dems.length - 1]?.url,
    glbs[0]?.url, // default open GLB only
  ])
}

/** Browser HTTP cache warm — fire-and-forget, never blocks UI. */
export function prefetchUrls(urls: string[], label?: string): void {
  for (const url of urls) {
    const key = `${label ?? ''}:${url}`
    if (warmed.has(key)) continue
    warmed.add(key)
    // link prefetch hints the browser; fetch ensures Workers CDN populates cache
    try {
      const link = document.createElement('link')
      link.rel = 'prefetch'
      link.as = url.endsWith('.xlsx') ? 'fetch' : url.endsWith('.glb') ? 'fetch' : 'image'
      link.href = url
      document.head.appendChild(link)
    } catch {
      /* ignore */
    }
    void fetch(url, { credentials: 'same-origin', cache: 'force-cache' }).catch(() => {
      warmed.delete(key)
    })
  }
}

/** Start the active project's Home assets as soon as we know the id. */
export function prefetchActiveProjectHome(projectId: string): void {
  prefetchUrls(homeMediaUrlsForProject(projectId), `home:${projectId}`)
}

/**
 * After the active site is interactive, warm its secondary media, then sibling
 * Suryam projects (excel + home ortho) so switching feels instant.
 */
export function scheduleSiblingProjectPrefetch(
  activeProjectId: string,
  projects: Project[],
): void {
  if (siblingTimer) {
    clearTimeout(siblingTimer)
    siblingTimer = null
  }

  const run = () => {
    // 1) Finish warming the site you're already on (DEM / default GLB / prior ortho)
    prefetchUrls(secondaryMediaUrlsForProject(activeProjectId), `sec:${activeProjectId}`)

    // 2) Sibling projects under the same builder — Home payloads only (not all GLBs)
    const active = projects.find((p) => p.id === activeProjectId)
    if (!active) return
    const siblings = projects.filter(
      (p) => p.id !== activeProjectId && p.builderId === active.builderId,
    )
    for (const s of siblings) {
      prefetchUrls(homeMediaUrlsForProject(s.id), `sib:${s.id}`)
    }
  }

  const idle = (window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
  }).requestIdleCallback

  siblingTimer = setTimeout(() => {
    siblingTimer = null
    if (typeof idle === 'function') {
      idle(run, { timeout: 4000 })
    } else {
      run()
    }
  }, 1200)
}
