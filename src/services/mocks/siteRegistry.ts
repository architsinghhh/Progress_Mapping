import type {
  Builder,
  ComparisonFrame,
  ConstructionStageId,
  DelayForecast,
  FloorComparison,
  Insight,
  ProgressItem,
  ProgressSnapshot,
  Project,
  SurveyMission,
  TerrainFeature,
  VolumeDiff,
  Zone,
} from '@/entities/types'
import {
  comparisonFrames as gfComparisons,
  delayForecasts as gfForecasts,
  getProgressForZone as gfProgress,
  insights as gfInsights,
  missions as gfMissions,
  project as greenfieldProject,
  snapshots as gfSnapshots,
  terrainFeatures as gfTerrain,
  volumeDiffs as gfVolumes,
  zones as gfZones,
} from '@/services/mocks/pilotData'
import { buildFloorComparisons } from '@/shared/lib/floorProgress'
import { byTheWatersBundle, byTheWatersProject } from '@/services/mocks/byTheWatersSite'
import { sageBundle, sageProject } from '@/services/mocks/sageSite'

export type SiteBundle = {
  project: Project
  zones: Zone[]
  missions: SurveyMission[]
  terrain: TerrainFeature[]
  snapshots: ProgressSnapshot[]
  insights: Insight[]
  comparisons: ComparisonFrame[]
  forecasts: DelayForecast[]
  volumes: VolumeDiff[]
  getProgress: (zoneId: string) => ProgressItem[]
  getFloors: (zoneId: string) => FloorComparison[]
}

/** @deprecated prefer `builders` — kept for single-builder API callers */
export const builder: Builder = {
  id: 'bld_suryam',
  name: 'Suryam Developers',
  region: 'Ahmedabad',
  siteCount: 2,
}

export const builders: Builder[] = [
  {
    id: 'bld_suryam',
    name: 'Suryam Developers',
    region: 'Ahmedabad · live survey packages',
    siteCount: 2,
  },
  {
    id: 'bld_horizon',
    name: 'Horizon Developers Pvt. Ltd.',
    region: 'Pune · Mumbai corridor',
    siteCount: 3,
    illustrative: true,
  },
]

const riversideProject: Project = {
  id: 'prj_riverside_mall',
  name: 'Riverside Galleria',
  type: 'mall',
  location: 'Baner, Pune',
  client: 'Horizon Developers Pvt. Ltd.',
  builderId: 'bld_horizon',
  startDate: '2024-08-01',
  targetDate: '2027-02-28',
  totalAreaAcres: 12.4,
  description:
    'Lifestyle mall — triple basements, glass atrium spiral, IMAX wing, rooftop fun zone. Demo site with mock plan (no GLB).',
  overallProgress: 64,
  scheduleStatus: 'behind',
  zoneCount: 5,
  lastSurveyDate: '2026-08-01',
  headline: 'Behind · IMAX wall redo · atrium koi pond surprise',
  remark: 'Cinema wing + rooftop Fun Zone dragging soft-open',
  coverTone: 'ember',
  hasSiteCapture: false,
  illustrative: true,
}

const lakeviewProject: Project = {
  id: 'prj_lakeview_society',
  name: 'Lakeview Residences',
  type: 'society',
  location: 'Hinjewadi Phase 2',
  client: 'Horizon Developers Pvt. Ltd.',
  builderId: 'bld_horizon',
  startDate: '2025-02-01',
  targetDate: '2028-01-31',
  totalAreaAcres: 9.8,
  description:
    'Twin G+14 towers + club lagoon. Wing B crane pad sank mid-monsoon. Demo site with mock plan (no GLB).',
  overallProgress: 34,
  scheduleStatus: 'behind',
  zoneCount: 4,
  lastSurveyDate: '2026-08-05',
  headline: 'Critical · Wing B pad sink · pink pool forms inbound',
  remark: 'Tower South pad sink · OC EV change order mid-slab',
  coverTone: 'forest',
  hasSiteCapture: false,
  illustrative: true,
}

const riversideZones: Zone[] = [
  {
    id: 'rm_a',
    code: 'A',
    name: 'Anchor Hypermarket',
    type: 'Retail · G+3',
    color: '#ea580c',
    overallProgress: 91,
    scheduleStatus: 'completed',
    remark: 'Shell handed to tenant fit-out',
    floorsPlanned: 4,
    floorsComplete: 4,
    pathD: 'M40 40 H250 V190 H40 Z',
    center: { x: 145, y: 115 },
  },
  {
    id: 'rm_b',
    code: 'B',
    name: 'Glass Atrium Spiral',
    type: 'Atrium · F&B',
    color: '#b45309',
    overallProgress: 76,
    scheduleStatus: 'ahead',
    remark: 'Steel closed early · glass packs inbound',
    floorsPlanned: 5,
    floorsComplete: 3,
    pathD: 'M270 40 H500 V190 H270 Z',
    center: { x: 385, y: 115 },
  },
  {
    id: 'rm_c',
    code: 'C',
    name: 'IMAX & Multiplex',
    type: 'Cinema · 8 screens',
    color: '#c2410c',
    overallProgress: 54,
    scheduleStatus: 'behind',
    remark: 'IMAX screen wall 11° off plumb — redo mid-pour',
    floorsPlanned: 6,
    floorsComplete: 2,
    pathD: 'M40 210 H230 V340 H40 Z',
    center: { x: 135, y: 275 },
  },
  {
    id: 'rm_d',
    code: 'D',
    name: 'Triple Basement Maze',
    type: 'Parking · B1–B3',
    color: '#9a3412',
    overallProgress: 88,
    scheduleStatus: 'on_track',
    remark: 'Dewatering stable after B3 monsoon lake',
    floorsPlanned: 3,
    floorsComplete: 3,
    pathD: 'M250 210 H500 V280 H250 Z',
    center: { x: 375, y: 245 },
  },
  {
    id: 'rm_e',
    code: 'E',
    name: 'Rooftop Fun Zone',
    type: 'Entertainment deck',
    color: '#f59e0b',
    overallProgress: 18,
    scheduleStatus: 'behind',
    remark: 'Trampoline slab not poured · gravel only',
    floorsPlanned: 1,
    floorsComplete: 0,
    pathD: 'M250 290 H500 V340 H250 Z',
    center: { x: 375, y: 315 },
  },
]

const lakeviewZones: Zone[] = [
  {
    id: 'lv_a',
    code: 'A',
    name: 'Tower North · Monsoon',
    type: 'Residential · G+14',
    color: '#059669',
    overallProgress: 49,
    scheduleStatus: 'behind',
    remark: 'Slab cycle ~6 pts behind Wing A plan',
    floorsPlanned: 15,
    floorsComplete: 6,
    pathD: 'M40 40 H240 V280 H40 Z',
    center: { x: 140, y: 160 },
  },
  {
    id: 'lv_b',
    code: 'B',
    name: 'Tower South · Crane Pad',
    type: 'Residential · G+14',
    color: '#047857',
    overallProgress: 22,
    scheduleStatus: 'behind',
    remark: 'Crane pad sank ~40 cm after rains',
    floorsPlanned: 15,
    floorsComplete: 2,
    pathD: 'M270 40 H500 V280 H270 Z',
    center: { x: 385, y: 160 },
  },
  {
    id: 'lv_c',
    code: 'C',
    name: 'Club & Lagoon Deck',
    type: 'Amenities',
    color: '#10b981',
    overallProgress: 58,
    scheduleStatus: 'on_track',
    remark: 'Pink pool forms inbound — swap pending',
    floorsPlanned: 3,
    floorsComplete: 2,
    pathD: 'M40 300 H300 V400 H40 Z',
    center: { x: 170, y: 350 },
  },
  {
    id: 'lv_d',
    code: 'D',
    name: 'Podium EV Forest',
    type: 'Parking · EV',
    color: '#34d399',
    overallProgress: 14,
    scheduleStatus: 'behind',
    remark: 'OC surprise: +47 EV points mid-slab',
    floorsPlanned: 2,
    floorsComplete: 0,
    pathD: 'M320 300 H500 V400 H320 Z',
    center: { x: 410, y: 350 },
  },
]

function simpleMissions(
  prefix: string,
  startIso: string,
  labels: string[],
  coverageHa: number,
  notes: string[],
): SurveyMission[] {
  const start = new Date(startIso)
  return labels.map((label, i) => {
    const d = new Date(start)
    d.setMonth(d.getMonth() + i * 6)
    const iso = d.toISOString().slice(0, 10)
    return {
      id: `${prefix}_m${i}`,
      date: iso,
      label,
      dayOffset: i * 183,
      notes: notes[i] ?? `${label} — 6‑month cadence survey.`,
      layers: i === 0 ? ['ortho', 'dem', 'contours'] : ['ortho', 'dem', 'contours', 'model'],
      gsdCm: Math.max(2.0, 2.8 - i * 0.1),
      altitudeM: 120 - i * 3,
      droneId: i % 2 === 0 ? 'AJN-M300-07' : 'AJN-M300-09',
      coverageHa,
      constructionStage: Math.min(6, i + 1) as ConstructionStageId,
    }
  })
}

function mallProgress(zoneId: string): ProgressItem[] {
  const catalog: Record<string, ProgressItem[]> = {
    rm_a: [
      {
        id: 'rm_a_exc',
        zoneId: 'rm_a',
        phase: 'excavation',
        label: 'Hypermarket box-out',
        plannedDays: '12–18 d',
        plannedPercent: 100,
        onsitePercent: 100,
        status: 'completed',
        remark: 'Completed on plan',
        lastUpdated: '2025-06-12',
      },
      {
        id: 'rm_a_sup',
        zoneId: 'rm_a',
        phase: 'superstructure',
        label: 'Retail shell + mezz',
        plannedDays: '40–55 d',
        plannedPercent: 100,
        onsitePercent: 100,
        status: 'completed',
        remark: 'Shell closed · tenant access granted',
        lastUpdated: '2026-01-08',
      },
      {
        id: 'rm_a_fin',
        zoneId: 'rm_a',
        phase: 'finishing',
        label: 'Anchor fit-out',
        plannedDays: '30–45 d',
        plannedPercent: 100,
        onsitePercent: 91,
        status: 'completed',
        remark: 'Tenant fit-out nearly done',
        lastUpdated: '2026-07-22',
      },
    ],
    rm_b: [
      {
        id: 'rm_b_steel',
        zoneId: 'rm_b',
        phase: 'superstructure',
        label: 'Atrium spiral steel',
        plannedDays: '28–35 d',
        plannedPercent: 100,
        onsitePercent: 100,
        status: 'completed',
        remark: 'Roof steel closed Month‑24',
        lastUpdated: '2026-05-01',
      },
      {
        id: 'rm_b_glass',
        zoneId: 'rm_b',
        phase: 'finishing',
        label: 'Curtain glass packs',
        plannedDays: '20–28 d',
        plannedPercent: 80,
        onsitePercent: 62,
        status: 'on_track',
        remark: 'Sep delivery window locked',
        lastUpdated: '2026-08-01',
      },
      {
        id: 'rm_b_koi',
        zoneId: 'rm_b',
        phase: 'finishing',
        label: 'Accidental koi pond waterproof',
        plannedDays: '8–12 d',
        plannedPercent: 40,
        onsitePercent: 55,
        status: 'on_track',
        remark: 'Void renamed Heritage Koi Court',
        lastUpdated: '2026-07-28',
      },
    ],
    rm_c: [
      {
        id: 'rm_c_wall',
        zoneId: 'rm_c',
        phase: 'superstructure',
        label: 'IMAX screen wall (redo)',
        plannedDays: '18–24 d',
        plannedPercent: 100,
        onsitePercent: 41,
        status: 'behind',
        remark: 'Wall poured 11° off plumb — full redo',
        lastUpdated: '2026-08-01',
      },
      {
        id: 'rm_c_mep',
        zoneId: 'rm_c',
        phase: 'finishing',
        label: 'Cinema MEP night shifts',
        plannedDays: '25–35 d',
        plannedPercent: 70,
        onsitePercent: 48,
        status: 'behind',
        remark: '~22 pts behind finish plan · nights not started',
        lastUpdated: '2026-07-30',
      },
      {
        id: 'rm_c_seat',
        zoneId: 'rm_c',
        phase: 'finishing',
        label: 'Recliner seating install',
        plannedDays: '14–20 d',
        plannedPercent: 30,
        onsitePercent: 12,
        status: 'behind',
        remark: 'Blocked until screen wall closes',
        lastUpdated: '2026-07-18',
      },
    ],
    rm_d: [
      {
        id: 'rm_d_exc',
        zoneId: 'rm_d',
        phase: 'excavation',
        label: 'B3 dewatering saga',
        plannedDays: '20–30 d',
        plannedPercent: 100,
        onsitePercent: 100,
        status: 'completed',
        remark: 'Pumps ran 36 hrs after monsoon flood',
        lastUpdated: '2025-11-04',
      },
      {
        id: 'rm_d_ramp',
        zoneId: 'rm_d',
        phase: 'plinth',
        label: 'Helix ramp grades',
        plannedDays: '16–22 d',
        plannedPercent: 100,
        onsitePercent: 94,
        status: 'on_track',
        remark: 'Final trim for ramp grades',
        lastUpdated: '2026-06-15',
      },
    ],
    rm_e: [
      {
        id: 'rm_e_deck',
        zoneId: 'rm_e',
        phase: 'superstructure',
        label: 'Rooftop trampoline slab',
        plannedDays: '12–18 d',
        plannedPercent: 60,
        onsitePercent: 18,
        status: 'behind',
        remark: 'Deck still gravel · pour not scheduled',
        lastUpdated: '2026-07-01',
      },
      {
        id: 'rm_e_ride',
        zoneId: 'rm_e',
        phase: 'finishing',
        label: 'Ferris-lite ride foundations',
        plannedDays: '10–14 d',
        plannedPercent: 20,
        onsitePercent: 0,
        status: 'behind',
        remark: 'Not started — defer past soft-open',
        lastUpdated: '2026-06-20',
      },
    ],
  }
  return catalog[zoneId] ?? []
}

function societyProgress(zoneId: string): ProgressItem[] {
  const catalog: Record<string, ProgressItem[]> = {
    lv_a: [
      {
        id: 'lv_a_exc',
        zoneId: 'lv_a',
        phase: 'excavation',
        label: 'Tower North raft',
        plannedDays: '14–20 d',
        plannedPercent: 100,
        onsitePercent: 100,
        status: 'completed',
        remark: 'Raft closed on plan',
        lastUpdated: '2025-06-01',
      },
      {
        id: 'lv_a_sup',
        zoneId: 'lv_a',
        phase: 'superstructure',
        label: 'Slabs L1–L6',
        plannedDays: '90–110 d',
        plannedPercent: 55,
        onsitePercent: 49,
        status: 'behind',
        remark: 'Monsoon slowed pour cadence ~6 pts',
        lastUpdated: '2026-08-05',
      },
      {
        id: 'lv_a_fin',
        zoneId: 'lv_a',
        phase: 'finishing',
        label: 'Corridor MEP rough-in',
        plannedDays: '40–55 d',
        plannedPercent: 20,
        onsitePercent: 8,
        status: 'behind',
        remark: 'Held for slab cycle recovery',
        lastUpdated: '2026-07-20',
      },
    ],
    lv_b: [
      {
        id: 'lv_b_pad',
        zoneId: 'lv_b',
        phase: 'excavation',
        label: 'Crane pad rebuild (+40cm sink)',
        plannedDays: '10–14 d',
        plannedPercent: 100,
        onsitePercent: 62,
        status: 'behind',
        remark: 'Soft pocket · engineered fill ongoing',
        lastUpdated: '2026-08-04',
      },
      {
        id: 'lv_b_sup',
        zoneId: 'lv_b',
        phase: 'superstructure',
        label: 'Slabs L1–L2 only',
        plannedDays: '90–110 d',
        plannedPercent: 40,
        onsitePercent: 18,
        status: 'behind',
        remark: 'Pad rebuild blocking rise — critical path',
        lastUpdated: '2026-08-05',
      },
      {
        id: 'lv_b_night',
        zoneId: 'lv_b',
        phase: 'superstructure',
        label: 'Night pour recovery cycles',
        plannedDays: '14–21 d',
        plannedPercent: 50,
        onsitePercent: 22,
        status: 'behind',
        remark: 'Second crane not mobilized yet',
        lastUpdated: '2026-08-01',
      },
    ],
    lv_c: [
      {
        id: 'lv_c_club',
        zoneId: 'lv_c',
        phase: 'superstructure',
        label: 'Club box + lagoon shell',
        plannedDays: '25–35 d',
        plannedPercent: 80,
        onsitePercent: 72,
        status: 'ahead',
        remark: 'Shell ahead of amenities package',
        lastUpdated: '2026-07-15',
      },
      {
        id: 'lv_c_pool',
        zoneId: 'lv_c',
        phase: 'finishing',
        label: 'Pink infinity pool forms (wrong color)',
        plannedDays: '12–16 d',
        plannedPercent: 45,
        onsitePercent: 30,
        status: 'on_track',
        remark: 'Awaiting slate-grey form swap',
        lastUpdated: '2026-07-28',
      },
    ],
    lv_d: [
      {
        id: 'lv_d_ev',
        zoneId: 'lv_d',
        phase: 'finishing',
        label: '47 extra EV points (OC surprise)',
        plannedDays: '18–24 d',
        plannedPercent: 35,
        onsitePercent: 6,
        status: 'behind',
        remark: 'Change order after podium pour started',
        lastUpdated: '2026-08-02',
      },
      {
        id: 'lv_d_pod',
        zoneId: 'lv_d',
        phase: 'plinth',
        label: 'Podium waterproofing',
        plannedDays: '10–14 d',
        plannedPercent: 50,
        onsitePercent: 14,
        status: 'behind',
        remark: 'Rock knuckle blast delaying trenches',
        lastUpdated: '2026-07-10',
      },
    ],
  }
  return catalog[zoneId] ?? []
}

/** Snapshot keys reused; chart labels remapped per project type in ProgressChartPanel. */
function mallSnapshots(): ProgressSnapshot[] {
  // retail, cinema, parking, atrium, softscape
  return [
    {
      date: 'Aug 24',
      residential: 12,
      commercial: 4,
      openSpaces: 28,
      amenities: 8,
      clubHouse: 2,
      plannedResidential: 15,
      plannedCommercial: 8,
      plannedOpenSpaces: 35,
      plannedAmenities: 12,
      plannedClubHouse: 5,
    },
    {
      date: 'Feb 25',
      residential: 38,
      commercial: 18,
      openSpaces: 55,
      amenities: 30,
      clubHouse: 6,
      plannedResidential: 40,
      plannedCommercial: 25,
      plannedOpenSpaces: 60,
      plannedAmenities: 35,
      plannedClubHouse: 15,
    },
    {
      date: 'Aug 25',
      residential: 62,
      commercial: 34,
      openSpaces: 74,
      amenities: 52,
      clubHouse: 10,
      plannedResidential: 65,
      plannedCommercial: 48,
      plannedOpenSpaces: 78,
      plannedAmenities: 58,
      plannedClubHouse: 30,
    },
    {
      date: 'Feb 26',
      residential: 81,
      commercial: 44,
      openSpaces: 86,
      amenities: 68,
      clubHouse: 14,
      plannedResidential: 85,
      plannedCommercial: 70,
      plannedOpenSpaces: 90,
      plannedAmenities: 75,
      plannedClubHouse: 50,
    },
    {
      date: 'Aug 26',
      residential: 91,
      commercial: 54,
      openSpaces: 88,
      amenities: 76,
      clubHouse: 18,
      plannedResidential: 95,
      plannedCommercial: 85,
      plannedOpenSpaces: 95,
      plannedAmenities: 88,
      plannedClubHouse: 70,
    },
  ]
}

function societySnapshots(): ProgressSnapshot[] {
  // wing A, wing B, landscape, club, podium EV
  return [
    {
      date: 'Feb 25',
      residential: 8,
      commercial: 6,
      openSpaces: 4,
      amenities: 10,
      clubHouse: 2,
      plannedResidential: 12,
      plannedCommercial: 12,
      plannedOpenSpaces: 10,
      plannedAmenities: 15,
      plannedClubHouse: 8,
    },
    {
      date: 'Aug 25',
      residential: 24,
      commercial: 14,
      openSpaces: 12,
      amenities: 28,
      clubHouse: 5,
      plannedResidential: 30,
      plannedCommercial: 30,
      plannedOpenSpaces: 25,
      plannedAmenities: 35,
      plannedClubHouse: 20,
    },
    {
      date: 'Feb 26',
      residential: 40,
      commercial: 18,
      openSpaces: 22,
      amenities: 48,
      clubHouse: 9,
      plannedResidential: 52,
      plannedCommercial: 52,
      plannedOpenSpaces: 40,
      plannedAmenities: 55,
      plannedClubHouse: 35,
    },
    {
      date: 'Aug 26',
      residential: 49,
      commercial: 22,
      openSpaces: 30,
      amenities: 58,
      clubHouse: 14,
      plannedResidential: 70,
      plannedCommercial: 70,
      plannedOpenSpaces: 55,
      plannedAmenities: 70,
      plannedClubHouse: 50,
    },
  ]
}

function floorsFor(zone: Zone): FloorComparison[] {
  return buildFloorComparisons(zone)
}

const riversideBundle: SiteBundle = {
  project: riversideProject,
  zones: riversideZones,
  missions: simpleMissions(
    'rm',
    '2024-08-15',
    [
      'Baseline · empty pad',
      'Month 6 · basements',
      'Month 12 · atrium rise',
      'Month 18 · cinema box',
      'Month 24 · soft-open panic',
    ],
    12.4,
    [
      'Cleared pad + control points only — mall footprint staked.',
      'B3 flooded overnight; pumps ran 36 hrs. Helix ramp rough-cut visible.',
      'Atrium spiral steel closed. Surveyor found subterranean koi pond under F&B slab.',
      'IMAX screen wall poured 11° off plumb — redo ordered before glass.',
      'Soft-open readiness check. Rooftop Fun Zone still a gravel moonscape.',
    ],
  ),
  terrain: [
    {
      id: 'rm_t1',
      zoneId: 'rm_d',
      type: 'soft_soil',
      label: 'B3 monsoon lake',
      x: 380,
      y: 250,
      severity: 'high',
      detail: '2 m standing water after Aug storm — dewatering stable now',
    },
    {
      id: 'rm_t2',
      zoneId: 'rm_b',
      type: 'depression',
      label: 'Mystery koi void',
      x: 390,
      y: 110,
      severity: 'medium',
      detail: 'Unexpected cavity under atrium — now a “feature pond”',
    },
  ],
  snapshots: mallSnapshots(),
  insights: [
    {
      id: 'rm_i1',
      severity: 'critical',
      title: 'IMAX wall 11° off plumb',
      body: 'Month‑24 ortho: screen wall redo mid-pour. Cinema wing ~31 pts behind finish plan — soft-open of multiplex at risk.',
      zoneId: 'rm_c',
      action: 'Authorize night pour + laser plumb checks',
      comparisonMode: 'ortho',
      phaseKey: 'superstructure',
    },
    {
      id: 'rm_i2',
      severity: 'warning',
      title: 'Atrium koi pond is… real',
      body: 'Pile crew hit a void; marketing renamed it “Heritage Koi Court.” Waterproofing added 9 days — still inside atrium buffer.',
      zoneId: 'rm_b',
      action: 'Lock glass pack delivery for Sep',
      comparisonMode: 'floor',
      phaseKey: 'finishing',
    },
    {
      id: 'rm_i3',
      severity: 'critical',
      title: 'Rooftop Fun Zone at 18%',
      body: 'Trampoline slab not poured. Ferris‑lite foundations are a sketch. Demo narrative: intentionally wild delay.',
      zoneId: 'rm_e',
      action: 'Defer soft-open of roof rides',
      comparisonMode: 'ortho',
    },
    {
      id: 'rm_i4',
      severity: 'success',
      title: 'Hypermarket shell done',
      body: 'Anchor box complete and handed to tenant fit-out — the one zone actually finished in this demo.',
      zoneId: 'rm_a',
      action: 'Keep as showcase for portfolio tours',
      comparisonMode: 'ortho',
    },
  ],
  comparisons: [],
  forecasts: [
    {
      id: 'rm_df1',
      zoneId: 'rm_c',
      phase: 'IMAX wall redo',
      slipDays: 14,
      slipRange: '11–18 days',
      probability: 86,
      criticalPath: true,
      impact: 'Multiplex soft-open slips past Diwali weekend',
      recommendation: 'Two night crews + temporary bracing',
      trend: [2, 4, 7, 10, 12, 14],
    },
    {
      id: 'rm_df2',
      zoneId: 'rm_e',
      phase: 'Rooftop trampoline slab',
      slipDays: 28,
      slipRange: '22–35 days',
      probability: 74,
      criticalPath: false,
      impact: 'Fun Zone opens after mall soft-open — marketing meltdown',
      recommendation: 'Split roof into Phase‑1 plaza only',
      trend: [5, 10, 16, 21, 25, 28],
    },
  ],
  volumes: [
    {
      zoneId: 'rm_d',
      zoneCode: 'D',
      zoneName: 'Triple Basement Maze',
      cutM3: 1840,
      fillM3: 220,
      netM3: -1620,
      changeLabel: 'B3 flood silt + ramp trim',
    },
    {
      zoneId: 'rm_b',
      zoneCode: 'B',
      zoneName: 'Glass Atrium Spiral',
      cutM3: 90,
      fillM3: 310,
      netM3: 220,
      changeLabel: 'Koi void engineered fill',
    },
    {
      zoneId: 'rm_e',
      zoneCode: 'E',
      zoneName: 'Rooftop Fun Zone',
      cutM3: 40,
      fillM3: 15,
      netM3: -25,
      changeLabel: 'Deck prep — barely started',
    },
  ],
  getProgress: mallProgress,
  getFloors: (zoneId) => {
    const z = riversideZones.find((x) => x.id === zoneId)
    return z ? floorsFor(z) : []
  },
}

const lakeviewBundle: SiteBundle = {
  project: lakeviewProject,
  zones: lakeviewZones,
  missions: simpleMissions(
    'lv',
    '2025-02-15',
    [
      'Baseline · twin pads',
      'Month 6 · rafts',
      'Month 12 · Wing A rise',
      'Month 18 · pad sink crisis',
    ],
    9.8,
    [
      'Twin tower pads staked. Soft pocket already flagged under Wing B.',
      'Rafts poured. Wing B crane pad compaction failed first density test.',
      'Wing A at L4. Wing B still fighting pad — one slab only.',
      'Crane pad sank ~40 cm after rains. Pink pool forms arrived for club (wrong color).',
    ],
  ),
  terrain: [
    {
      id: 'lv_t1',
      zoneId: 'lv_b',
      type: 'soft_soil',
      label: 'Wing B soft pocket',
      x: 390,
      y: 170,
      severity: 'high',
      detail: 'Pad sank ~40 cm — engineered fill + second crane in recovery plan',
    },
    {
      id: 'lv_t2',
      zoneId: 'lv_d',
      type: 'rocky',
      label: 'Podium rock knuckle',
      x: 410,
      y: 340,
      severity: 'medium',
      detail: 'Unexpected basalt — EV trench blasting delayed',
    },
  ],
  snapshots: societySnapshots(),
  insights: [
    {
      id: 'lv_i1',
      severity: 'critical',
      title: 'Wing B crane pad sank 40 cm',
      body: 'Month‑18 survey: Tower South at ~22% vs Wing A ~49%. Soft pocket under crane pad still limiting pour cadence.',
      zoneId: 'lv_b',
      action: 'Open DEM + cut–fill on Site Prep',
      comparisonMode: 'dem',
    },
    {
      id: 'lv_i2',
      severity: 'warning',
      title: 'Infinity pool forms arrived pink',
      body: 'Supplier shipped “sunset blush” instead of slate grey. Club lagoon still on track if swap ships in 10 days.',
      zoneId: 'lv_c',
      action: 'Confirm replacement shipment',
      comparisonMode: 'floor',
    },
    {
      id: 'lv_i3',
      severity: 'critical',
      title: 'OC wants 47 extra EV points',
      body: 'Mid-slab change order on Podium EV Forest — currently 14% with almost no chargers stubbed.',
      zoneId: 'lv_d',
      action: 'Freeze scope or add night electrical crew',
      comparisonMode: 'ortho',
    },
    {
      id: 'lv_i4',
      severity: 'info',
      title: 'Recovery: second crane + nights',
      body: 'Two night pour cycles can claw Wing B toward Wing A before Feb 2027 survey — still a stretch.',
      zoneId: 'lv_b',
      action: 'Approve recovery budget',
      comparisonMode: 'floor',
    },
  ],
  comparisons: [],
  forecasts: [
    {
      id: 'lv_df1',
      zoneId: 'lv_b',
      phase: 'Superstructure Floors 3–8',
      slipDays: 19,
      slipRange: '15–24 days',
      probability: 91,
      criticalPath: true,
      impact: 'Society OC window slips for Tower South by a full quarter',
      recommendation: 'Second crane + night pours for three cycles',
      trend: [3, 6, 10, 14, 17, 19],
    },
    {
      id: 'lv_df2',
      zoneId: 'lv_d',
      phase: 'EV charger rough-in',
      slipDays: 12,
      slipRange: '9–16 days',
      probability: 68,
      criticalPath: false,
      impact: 'Parking OC checklist fails without stubs',
      recommendation: 'Parallel trench after rock knuckle blast',
      trend: [1, 3, 5, 8, 10, 12],
    },
  ],
  volumes: [
    {
      zoneId: 'lv_b',
      zoneCode: 'B',
      zoneName: 'Tower South · Crane Pad',
      cutM3: 120,
      fillM3: 480,
      netM3: 360,
      changeLabel: 'Engineered fill after 40 cm sink',
    },
    {
      zoneId: 'lv_a',
      zoneCode: 'A',
      zoneName: 'Tower North · Monsoon',
      cutM3: 40,
      fillM3: 95,
      netM3: 55,
      changeLabel: 'Slab cycle spoil stockpile',
    },
    {
      zoneId: 'lv_d',
      zoneCode: 'D',
      zoneName: 'Podium EV Forest',
      cutM3: 210,
      fillM3: 30,
      netM3: -180,
      changeLabel: 'Rock knuckle blast + trench',
    },
  ],
  getProgress: societyProgress,
  getFloors: (zoneId) => {
    const z = lakeviewZones.find((x) => x.id === zoneId)
    return z ? floorsFor(z) : []
  },
}

const greenfieldBundle: SiteBundle = {
  project: greenfieldProject,
  zones: gfZones,
  missions: gfMissions,
  terrain: gfTerrain,
  snapshots: gfSnapshots,
  insights: gfInsights,
  comparisons: gfComparisons,
  forecasts: gfForecasts,
  volumes: gfVolumes,
  getProgress: gfProgress,
  getFloors: (zoneId) => {
    const z = gfZones.find((x) => x.id === zoneId)
    return z ? floorsFor(z) : []
  },
}

const bundles: Record<string, SiteBundle> = {
  [greenfieldProject.id]: greenfieldBundle,
  [riversideProject.id]: riversideBundle,
  [lakeviewProject.id]: lakeviewBundle,
  [sageProject.id]: sageBundle as SiteBundle,
  [byTheWatersProject.id]: byTheWatersBundle as SiteBundle,
}

export const portfolioProjects: Project[] = [
  sageProject,
  byTheWatersProject,
  greenfieldProject,
  riversideProject,
  lakeviewProject,
]

export function getSiteBundle(projectId: string): SiteBundle | null {
  return bundles[projectId] ?? null
}

export function getDefaultProjectId(): string {
  return sageProject.id
}

export function getBuilder(builderId: string): Builder | null {
  return builders.find((b) => b.id === builderId) ?? null
}

export function listProjectsForBuilder(builderId: string): Project[] {
  return portfolioProjects.filter((p) => p.builderId === builderId)
}
