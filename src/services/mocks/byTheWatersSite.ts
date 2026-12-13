/** By the Waters — seeded from Projects/Suryam Developers/By the Waters. */
import type {
  ComparisonFrame,
  DelayForecast,
  Insight,
  ProgressItem,
  ProgressSnapshot,
  Project,
  ScheduleStatus,
  SurveyMission,
  TerrainFeature,
  VolumeDiff,
  Zone,
} from '@/entities/types'
import { buildFloorComparisons } from '@/shared/lib/floorProgress'
import { BY_THE_WATERS_ANALYSIS_XLSX } from '@/services/projects/projectAssets'

export const byTheWatersProject: Project = {
  id: 'prj_by_the_waters',
  name: 'By the Waters',
  type: 'township',
  location: 'Ahmedabad',
  client: 'Suryam Developers',
  builderId: 'bld_suryam',
  startDate: '2024-06-01',
  targetDate: '2027-12-31',
  totalAreaAcres: 35,
  description:
    'Villa township — Blocks A–M from Projects / Suryam / By the Waters Villa Analysis workbook.',
  overallProgress: 0,
  scheduleStatus: 'on_track',
  zoneCount: 0,
  lastSurveyDate: '2026-12-01',
  headline: 'Zones from Excel · Projects / Suryam / By the Waters',
  remark: 'Villa Analysis · Nov/Dec actual progress drives block zones and status',
  coverTone: 'sky',
  hasSiteCapture: true,
  excelSource: BY_THE_WATERS_ANALYSIS_XLSX,
}

/** Fallback only if Excel fails — replaced at runtime from Villa Analysis. */
export const byTheWatersZones: Zone[] = []

function statusFromPct(onsite: number, planned: number): ScheduleStatus {
  if (onsite >= 95) return 'completed'
  if (onsite + 8 < planned) return 'behind'
  if (onsite > planned + 5) return 'ahead'
  return 'on_track'
}

function byTheWatersProgress(zoneId: string): ProgressItem[] {
  const z = byTheWatersZones.find((x) => x.id === zoneId)
  const p = z?.overallProgress ?? 0
  return [
    {
      id: `${zoneId}_excel`,
      zoneId,
      phase: 'plinth',
      label: 'From Excel villa remarks',
      plannedDays: '—',
      plannedPercent: p,
      onsitePercent: p,
      status: statusFromPct(p, p),
      remark: z?.remark ?? 'Reload workbook for live rows',
      lastUpdated: '2026-11-02',
    },
  ]
}

const byTheWatersMissions: SurveyMission[] = [
  {
    id: 'btw_m0',
    date: '2026-11-02',
    label: '02 Nov 2026',
    dayOffset: 0,
    notes: 'Survey ortho · DEM · 3D model.',
    layers: ['ortho', 'dem'],
    constructionStage: 3,
  },
  {
    id: 'btw_m1',
    date: '2026-12-01',
    label: '01 Dec 2026',
    dayOffset: 1,
    notes: 'Survey ortho · DEM · 3D model.',
    layers: ['ortho', 'dem'],
    constructionStage: 4,
  },
]

const byTheWatersSnapshots: ProgressSnapshot[] = [
  {
    date: 'Nov 26',
    residential: 12,
    commercial: 0,
    openSpaces: 5,
    amenities: 18,
    clubHouse: 20,
    plannedResidential: 35,
    plannedCommercial: 10,
    plannedOpenSpaces: 25,
    plannedAmenities: 40,
    plannedClubHouse: 45,
  },
]

const byTheWatersInsights: Insight[] = [
  {
    id: 'btw_i1',
    severity: 'info',
    title: 'Blocks load from Excel remarks',
    body: 'Villa No. + Remark on Sheet1 become Block A–M and Services. Empty remark = not started.',
    action: 'Reload Excel on the zone strip',
  },
]

export const byTheWatersBundle = {
  project: byTheWatersProject,
  zones: byTheWatersZones,
  missions: byTheWatersMissions,
  terrain: [] as TerrainFeature[],
  snapshots: byTheWatersSnapshots,
  insights: byTheWatersInsights,
  comparisons: [] as ComparisonFrame[],
  forecasts: [] as DelayForecast[],
  volumes: [] as VolumeDiff[],
  getProgress: byTheWatersProgress,
  getFloors: (zoneId: string) => {
    const z = byTheWatersZones.find((x) => x.id === zoneId)
    return z ? buildFloorComparisons(z) : []
  },
}
