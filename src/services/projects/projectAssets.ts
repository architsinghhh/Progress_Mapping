/**
 * Canonical public asset roots: Projects / {Builder} / {Project} / {kind}
 * Keep display names human; URLs are encoded.
 */

export type ProjectAssetKind =
  | 'analysis'
  | 'models'
  | 'orthos'
  | 'dem'
  | 'drawings'
  | 'documents'
  | 'zones'
  | 'Layout'

const SURYAM = 'Suryam Developers'

const PROJECT_FOLDERS: Record<
  string,
  { builderFolder: string; projectFolder: string }
> = {
  prj_sage_repose: {
    builderFolder: SURYAM,
    projectFolder: 'The Sage by Repose',
  },
  prj_by_the_waters: {
    builderFolder: SURYAM,
    projectFolder: 'By the Waters',
  },
}

function enc(segment: string): string {
  return encodeURIComponent(segment).replace(/%2F/gi, '/')
}

/** `/Projects/Suryam%20Developers/The%20Sage%20by%20Repose` */
export function projectRootUrl(projectId: string): string | null {
  const meta = PROJECT_FOLDERS[projectId]
  if (!meta) return null
  return `/Projects/${enc(meta.builderFolder)}/${enc(meta.projectFolder)}`
}

export function projectAssetUrl(
  projectId: string,
  kind: ProjectAssetKind,
  fileName: string,
): string | null {
  const root = projectRootUrl(projectId)
  if (!root) return null
  return `${root}/${kind}/${enc(fileName)}`
}

export const SAGE_ANALYSIS_XLSX = projectAssetUrl(
  'prj_sage_repose',
  'analysis',
  '01-12-2026_The_Sage_by_Repose_Villa_Progress_Updated.xlsx',
)!

export const SAGE_MASTER_DXF = projectAssetUrl(
  'prj_sage_repose',
  'drawings',
  'Master plan_Villa Plotting.dxf',
)!

/** Sage site GLB — 01 Dec 2026 latest Final_1 export (~23 MB). December switch. */
export const SAGE_SITE_GLB = projectAssetUrl(
  'prj_sage_repose',
  'models',
  '01-12-2026_Model_TSBR_Model_Final_1.glb',
)!

/** Earlier Sage site GLB (kept for Periodic Monitoring stage list). */
export const SAGE_SITE_GLB_PRIOR = projectAssetUrl(
  'prj_sage_repose',
  'models',
  'The_Sage_Final.glb',
)!

export const SAGE_CLUBHOUSE_SKP = projectAssetUrl(
  'prj_sage_repose',
  'models',
  'clubhouse 3D.skp',
)!

export const BY_THE_WATERS_ANALYSIS_XLSX = projectAssetUrl(
  'prj_by_the_waters',
  'analysis',
  'By_The_Waters_02-11-2026.xlsx',
)!

/** By the Waters master layout PDF (Site Preparation → Site layout). */
export const BY_THE_WATERS_MASTER_LAYOUT_PDF = projectAssetUrl(
  'prj_by_the_waters',
  'Layout',
  'R2_MASTER LAYOUT.pdf',
)!

/** By the Waters site GLB — 01 Dec 2026 decimated (~18 MB). December switch. */
export const BY_THE_WATERS_SITE_GLB = projectAssetUrl(
  'prj_by_the_waters',
  'models',
  '01-12-2026_BTW_Model_Decimated.glb',
)!

/** Earlier By the Waters site GLB (default open / Nov switch). */
export const BY_THE_WATERS_SITE_GLB_PRIOR = projectAssetUrl(
  'prj_by_the_waters',
  'models',
  '02-11-2026_By_The_Waters_model.glb',
)!

export const SAGE_GANTT_XLSX = projectAssetUrl(
  'prj_sage_repose',
  'documents',
  'GANTT CHART THE SAGE BY REPOSE-27726.xlsx',
)!

export const SAGE_MASTER_DWG = projectAssetUrl(
  'prj_sage_repose',
  'drawings',
  'Master plan_Villa Plotting.dwg',
)!
