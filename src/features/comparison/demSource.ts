import { projectAssetUrl } from '@/services/projects/projectAssets'
import { parseOrthoDateFromFileName } from '@/features/comparison/orthoSource'

/**
 * Survey DEM stills.
 * Prefer Projects/{…}/dem dated files; fall back to legacy Greenfield /media/DEMs stages.
 */

export type SurveyDem = {
  id: string
  /** ISO date YYYY-MM-DD from filename */
  date: string
  label: string
  fileName: string
  url: string
}

/**
 * DEM stills under Projects/.../dem/
 * Filename must start with DD-MM-YYYY (or DD_MM_YYYY) — used for timeline order.
 */
const DEM_FILES: Record<string, string[]> = {
  prj_sage_repose: [
    '02-11-2026_TBSR_Decimated_DEM.jpg',
    '01-12-2026_TSBR_Decimeted_DEM.jpg',
  ],
  prj_by_the_waters: [
    '02-11-2026_BTW_DEM.jpg',
    '01-12-2026_BTW_DEM_Clipped_Decimated.jpg',
  ],
}

/** Legacy Greenfield stage stills under public/media/DEMs. */
const BY_STAGE_ID: Record<string, string> = {
  initial: '/media/DEMs/Initial.png',
  stage1: '/media/DEMs/Stage1.png',
  stage2: '/media/DEMs/Stage2.png',
  stage3: '/media/DEMs/Stage3.png',
  stage4: '/media/DEMs/Stage4.png',
  stage5: '/media/DEMs/Stage5.png',
  final: '/media/DEMs/Stage6.png',
}

const BY_MISSION_INDEX: (string | null)[] = [
  '/media/DEMs/Initial.png',
  '/media/DEMs/Stage1.png',
  '/media/DEMs/Stage2.png',
  '/media/DEMs/Stage3.png',
  '/media/DEMs/Stage4.png',
  '/media/DEMs/Stage5.png',
  '/media/DEMs/Stage6.png',
]

function formatDemLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
    (m ?? 1) - 1
  ]
  return `${d} ${mon} ${y}`
}

/** DEM stills for a project, oldest → newest by filename date. */
export function surveyDemsForProject(projectId: string | undefined | null): SurveyDem[] {
  if (!projectId) return []
  const files = DEM_FILES[projectId] ?? []
  const list: SurveyDem[] = []
  for (const fileName of files) {
    const date = parseOrthoDateFromFileName(fileName)
    if (!date) continue
    const url = projectAssetUrl(projectId, 'dem', fileName)
    if (!url) continue
    list.push({
      id: `dem_${date}_${fileName}`,
      date,
      label: formatDemLabel(date),
      fileName,
      url,
    })
  }
  list.sort((a, b) => a.date.localeCompare(b.date))
  return list
}

export function hasSurveyDems(projectId: string | undefined | null): boolean {
  return surveyDemsForProject(projectId).length > 0
}

/**
 * Pick DEM for a mission date: exact match, else latest DEM on/before that date.
 * Earlier status snapshots with no prior DEM return null (pending).
 */
export function demUrlForMissionDate(
  projectId: string | undefined | null,
  missionDate: string | undefined,
): string | null {
  const list = surveyDemsForProject(projectId)
  if (!list.length) return null
  if (!missionDate) return list[list.length - 1]?.url ?? null
  const day = missionDate.slice(0, 10)
  const exact = list.find((d) => d.date === day)
  if (exact) return exact.url
  const onOrBefore = list.filter((d) => d.date <= day)
  if (onOrBefore.length) return onOrBefore[onOrBefore.length - 1]!.url
  return null
}

export function demUrlForStageId(stageId?: string | null): string | null {
  if (!stageId) return null
  return BY_STAGE_ID[stageId] ?? null
}

export function demUrlForMissionIndex(missionIndex: number): string | null {
  if (missionIndex < 0) return null
  return BY_MISSION_INDEX[missionIndex] ?? null
}

/** Resolve DEM still: project dated files first, else legacy Greenfield stage map. */
export function demUrlForMission(opts: {
  projectId?: string | null
  missionDate?: string | null
  missionIndex: number
  modelStageId?: string | null
}): string | null {
  if (opts.projectId && hasSurveyDems(opts.projectId)) {
    return demUrlForMissionDate(opts.projectId, opts.missionDate ?? undefined)
  }
  return demUrlForStageId(opts.modelStageId) ?? demUrlForMissionIndex(opts.missionIndex)
}
