import { create } from 'zustand'
import type {
  Builder,
  ComparisonFrame,
  DelayForecast,
  FloorComparison,
  Insight,
  LayerType,
  ProgressItem,
  ProgressSnapshot,
  Project,
  SurveyMission,
  TerrainFeature,
  VolumeDiff,
  Zone,
} from '@/entities/types'
import { projectApi } from '@/services/api/projectApi'
import {
  excelSourceForProject,
  loadSiteExcelFromFile,
  loadSiteExcelFromUrl,
  synthesizeFloors,
  synthesizeProgress,
} from '@/services/excel/loadSiteExcel'
import { enrichMissionsWithOrthos } from '@/features/comparison/orthoSource'
import { buildInsightsFromExcel } from '@/services/excel/excelInsights'
import { buildStatusSnapshotMissions } from '@/services/excel/excelSnapshots'
import type {
  ParsedPackage,
  ParsedVillaRow,
  SiteWorkbookParseResult,
} from '@/services/excel/parseSiteWorkbook'
import { insightUsesSurveyCompare, resolveInsightWorkspaceTab } from '@/shared/lib/insightRouting'
import { comparePairForTimeline } from '@/features/comparison/compareDates'
import { zoneIdForUnit } from '@/features/progress/unitFacts'
import { loadWorkRemarks, saveWorkRemarks } from '@/shared/lib/workRemarks'
import {
  prefetchActiveProjectHome,
  scheduleSiblingProjectPrefetch,
} from '@/services/projects/projectMediaPrefetch'

export type WorkspaceTab = 'overview' | 'siteprep' | 'progress' | 'survey' | 'sales'
export type ComparisonMode = 'ortho' | 'dem' | 'floor'
export type PpmFocusMode = 'ortho' | '3d'

interface AppState {
  ready: boolean
  loading: boolean
  /** Portfolio loaded (builder + project cards) */
  portfolioReady: boolean
  /** All builders (portfolio home) */
  builders: Builder[]
  /** Active builder context (portfolio drill-in or project’s builder) */
  builder: Builder | null
  projects: Project[]
  activeProjectId: string | null
  project: Project | null
  zones: Zone[]
  /** True when current zones were loaded from an Excel workbook */
  zonesFromExcel: boolean
  excelLoadError: string | null
  /** Latest workbook as-of label (e.g. 02 Nov 2026) */
  excelAsOf: string | null
  /** Prior progress column as-of when present */
  excelBaselineAsOf: string | null
  /** ISO timestamp when Excel was last fetched into the app */
  excelLoadedAt: string | null
  excelSheetName: string | null
  /** Villa rows from Sheet2 (North/South packages) — used in progress panel */
  excelVillas: ParsedVillaRow[]
  /** Sheet1 packages (lounge / club / roads / landscaping) */
  excelPackages: ParsedPackage[]
  selectedZoneId: string
  /** Villa, amenity, landscape, or zone id shared by Home, PPM, and Construction Progress. */
  selectedFootprintId: string | null
  ppmPopupOpen: boolean
  ppmFocusMode: PpmFocusMode
  /** Bumped when PPM should zoom the ortho to the selected footprint. */
  ppmZoomKey: number
  progress: ProgressItem[]
  missions: SurveyMission[]
  activeMissionIndex: number
  compareThenIndex: number
  compareNowIndex: number
  terrain: TerrainFeature[]
  snapshots: ProgressSnapshot[]
  insights: Insight[]
  comparisons: ComparisonFrame[]
  floors: FloorComparison[]
  forecasts: DelayForecast[]
  volumes: VolumeDiff[]
  activeLayers: LayerType[]
  workspaceTab: WorkspaceTab
  /** Shared so play continues when the header swaps to the pinned timeline. */
  timelapsePlaying: boolean
  comparisonMode: ComparisonMode
  sliderPosition: number
  highlightPhase: string | null
  selectedFloor: number | null
  selectedTerrainId: string | null
  focusedInsightId: string | null
  evidenceItemId: string | null
  whatIfActive: boolean
  pulseCriticalPath: boolean
  orthoFullscreen: boolean
  summaryOpen: boolean
  /** Left workspace hamburger drawer (shared — header has two burger mounts). */
  workspaceMenuOpen: boolean
  /** User-authored work remarks keyed by zone/floor/stage (persisted per project). */
  workRemarks: Record<string, string>
  loadPortfolio: () => Promise<void>
  openProject: (projectId: string) => Promise<void>
  exitToPortfolio: () => void
  selectZone: (id: string) => Promise<void>
  selectFootprint: (id: string | null) => void
  setPpmPopupOpen: (open: boolean) => void
  openUnitOnProgress: (id: string) => Promise<void>
  openUnitOnPpm: (
    id: string,
    mode: PpmFocusMode,
    opts?: { compareFromSurvey?: boolean },
  ) => void
  /** Re-fetch project excelSource URL and replace zones */
  reloadZonesFromExcel: () => Promise<void>
  /** User-picked workbook (any project) */
  importZonesFromExcelFile: (file: File) => Promise<void>
  setMissionIndex: (i: number) => void
  setCompareThenIndex: (i: number) => void
  setCompareNowIndex: (i: number) => void
  /** Survey Then/Now only. Does not move the project timeline. */
  setComparePair: (then: number, now: number) => void
  toggleLayer: (layer: LayerType) => void
  setWorkspaceTab: (tab: WorkspaceTab) => void
  setTimelapsePlaying: (playing: boolean) => void
  setComparisonMode: (mode: ComparisonMode) => void
  setSliderPosition: (v: number) => void
  setHighlightPhase: (phase: string | null) => void
  setSelectedFloor: (floor: number | null) => void
  setSelectedTerrainId: (id: string | null) => void
  focusInsight: (insight: Insight) => Promise<void>
  openEvidence: (itemId: string | null) => void
  toggleWhatIf: () => void
  setPulseCriticalPath: (v: boolean) => void
  setOrthoFullscreen: (v: boolean) => void
  setSummaryOpen: (v: boolean) => void
  setWorkspaceMenuOpen: (v: boolean) => void
  setWorkRemark: (key: string, text: string) => void
}

function applyExcelZonesToProject(
  project: Project,
  zones: Zone[],
  asOf?: string,
  siteAreaAcres?: number,
): Project {
  const avg = zones.length
    ? Math.round(zones.reduce((s, z) => s + z.overallProgress, 0) / zones.length)
    : project.overallProgress
  const behind = zones.filter((z) => z.scheduleStatus === 'behind').length
  return {
    ...project,
    zoneCount: zones.length,
    overallProgress: avg,
    scheduleStatus: behind > 0 ? 'behind' : project.scheduleStatus,
    lastSurveyDate: asOf ?? project.lastSurveyDate,
    headline: `${zones.length} zones from Excel`,
    remark: asOf ? `Workbook as of ${asOf}` : 'Zones loaded from Excel',
    totalAreaAcres: siteAreaAcres ?? project.totalAreaAcres,
  }
}

function applyParsedExcel(project: Project, parsed: SiteWorkbookParseResult) {
  const loadedAt = new Date().toISOString()
  const excelAsOf = parsed.asOf?.trim() || null
  const excelBaselineAsOf = parsed.baselineAsOf?.trim() || null
  const projectNext = applyExcelZonesToProject(
    project,
    parsed.zones,
    parsed.asOf,
    parsed.siteAreaAcres,
  )
  const missions = enrichMissionsWithOrthos(
    buildStatusSnapshotMissions({
      baselineAsOf: parsed.baselineAsOf,
      asOf: parsed.asOf,
      progressAsOfs: parsed.progressAsOfs,
    }),
    project.id,
  )
  const insights = buildInsightsFromExcel(parsed.zones, parsed.villas)
  return {
    project: projectNext,
    zones: parsed.zones,
    villas: parsed.villas,
    packages: parsed.packages,
    missions,
    insights,
    excelAsOf,
    excelBaselineAsOf,
    excelLoadedAt: loadedAt,
    excelSheetName: parsed.sheetName || null,
  }
}

const emptyWorkspace = {
  project: null as Project | null,
  zones: [] as Zone[],
  zonesFromExcel: false,
  excelLoadError: null as string | null,
  excelAsOf: null as string | null,
  excelBaselineAsOf: null as string | null,
  excelLoadedAt: null as string | null,
  excelSheetName: null as string | null,
  excelVillas: [] as ParsedVillaRow[],
  excelPackages: [] as ParsedPackage[],
  selectedZoneId: '',
  selectedFootprintId: null as string | null,
  ppmPopupOpen: false,
  ppmFocusMode: 'ortho' as PpmFocusMode,
  ppmZoomKey: 0,
  progress: [] as ProgressItem[],
  missions: [] as SurveyMission[],
  activeMissionIndex: 0,
  compareThenIndex: 0,
  compareNowIndex: 0,
  terrain: [] as TerrainFeature[],
  snapshots: [] as ProgressSnapshot[],
  insights: [] as Insight[],
  comparisons: [] as ComparisonFrame[],
  floors: [] as FloorComparison[],
  forecasts: [] as DelayForecast[],
  volumes: [] as VolumeDiff[],
  workspaceTab: 'overview' as WorkspaceTab,
  timelapsePlaying: false,
  comparisonMode: 'ortho' as ComparisonMode,
  sliderPosition: 55,
  highlightPhase: null as string | null,
  selectedFloor: null as number | null,
  selectedTerrainId: null as string | null,
  focusedInsightId: null as string | null,
  evidenceItemId: null as string | null,
  whatIfActive: false,
  pulseCriticalPath: false,
  orthoFullscreen: false,
  summaryOpen: false,
  workspaceMenuOpen: false,
  workRemarks: {} as Record<string, string>,
  ready: false,
}

export const useAppStore = create<AppState>((set, get) => ({
  ...emptyWorkspace,
  loading: false,
  portfolioReady: false,
  builders: [],
  builder: null,
  projects: [],
  activeProjectId: null,
  activeLayers: ['ortho', 'zoning'],

  loadPortfolio: async () => {
    set({ loading: true })
    const [builders, projects] = await Promise.all([
      projectApi.listBuilders(),
      projectApi.listProjects(),
    ])
    // Show portfolio immediately — do not wait on every project's Excel (was blocking first paint).
    set({
      builders,
      builder: builders[0] ?? null,
      projects,
      portfolioReady: true,
      loading: false,
      activeProjectId: null,
      ...emptyWorkspace,
    })
    // Background: enrich card % / zone counts one project at a time (low contention).
    void (async () => {
      let next = projects
      for (const p of projects) {
        if (get().activeProjectId) break // user already opened a site — stop portfolio enrich
        const url = p.excelSource ?? excelSourceForProject(p.id)
        if (!url) continue
        try {
          const parsed = await loadSiteExcelFromUrl(url)
          const enriched = applyExcelZonesToProject(p, parsed.zones, parsed.asOf)
          next = next.map((row) => (row.id === p.id ? enriched : row))
          if (!get().activeProjectId) set({ projects: next })
        } catch {
          /* keep seed card */
        }
      }
    })()
  },

  openProject: async (projectId) => {
    set({ loading: true, ready: false, activeProjectId: projectId, excelLoadError: null })
    // Start Home ortho + excel download immediately (parallel with API seed).
    prefetchActiveProjectHome(projectId)
    const needPortfolio = get().projects.length === 0 || get().builders.length === 0
    const portfolioPromise = needPortfolio
      ? Promise.all([projectApi.listBuilders(), projectApi.listProjects()])
      : Promise.resolve(null)
    const [portfolio, project, zones, missions, terrain, snapshots, insights, comparisons, forecasts, volumes] =
      await Promise.all([
        portfolioPromise,
        projectApi.getProject(projectId),
        projectApi.getZones(projectId),
        projectApi.getMissions(projectId),
        projectApi.getTerrain(projectId),
        projectApi.getSnapshots(projectId),
        projectApi.getInsights(projectId),
        projectApi.getComparisons(projectId),
        projectApi.getDelayForecasts(projectId),
        projectApi.getVolumeDiffs(projectId),
      ])
    if (portfolio) {
      const [builders, projects] = portfolio
      const activeBuilder =
        builders.find((b) => b.id === project.builderId) ?? builders[0] ?? null
      set({ builders, builder: activeBuilder, projects, portfolioReady: true })
    } else {
      const builders = get().builders
      const activeBuilder =
        builders.find((b) => b.id === project.builderId) ?? get().builder
      if (activeBuilder) set({ builder: activeBuilder })
    }

    let nextProject = project
    let nextZones = zones
    let nextVillas: ParsedVillaRow[] = []
    let nextPackages: ParsedPackage[] = []
    let nextMissions = missions
    let nextInsights = insights
    let zonesFromExcel = false
    let excelLoadError: string | null = null
    let excelAsOf: string | null = null
    let excelBaselineAsOf: string | null = null
    let excelLoadedAt: string | null = null
    let excelSheetName: string | null = null
    const excelUrl = project.excelSource ?? excelSourceForProject(projectId)
    if (excelUrl) {
      try {
        const parsed = await loadSiteExcelFromUrl(excelUrl)
        const applied = applyParsedExcel(project, parsed)
        nextZones = applied.zones
        nextVillas = applied.villas
        nextPackages = applied.packages
        nextProject = applied.project
        nextMissions = applied.missions
        nextInsights = applied.insights
        excelAsOf = applied.excelAsOf
        excelBaselineAsOf = applied.excelBaselineAsOf
        excelLoadedAt = applied.excelLoadedAt
        excelSheetName = applied.excelSheetName
        zonesFromExcel = true
      } catch (e) {
        excelLoadError = e instanceof Error ? e.message : 'Failed to load Excel'
      }
    }

    const selectedZoneId = nextZones[0]?.id ?? ''
    const last = Math.max(0, nextMissions.length - 1)
    let progress: ProgressItem[]
    let floors: FloorComparison[]
    if (zonesFromExcel && nextZones[0]) {
      progress = synthesizeProgress(nextZones[0], nextPackages)
      floors = synthesizeFloors(nextZones[0])
    } else {
      ;[progress, floors] = await Promise.all([
        projectApi.getProgress(projectId, selectedZoneId),
        projectApi.getFloorComparisons(projectId, selectedZoneId),
      ])
    }
    const portfolioProjects = get().projects.map((p) =>
      p.id === nextProject.id ? nextProject : p,
    )
    set({
      project: nextProject,
      projects: portfolioProjects.length ? portfolioProjects : get().projects,
      zones: nextZones,
      zonesFromExcel,
      excelLoadError,
      excelAsOf,
      excelBaselineAsOf,
      excelLoadedAt,
      excelSheetName,
      excelVillas: nextVillas,
      excelPackages: nextPackages,
      selectedZoneId,
      selectedFootprintId: null,
      ppmPopupOpen: false,
      ppmFocusMode: 'ortho',
      ppmZoomKey: 0,
      progress,
      missions: nextMissions,
      terrain,
      // Excel workspaces: drop mock delay/volume packs so Home KPIs stay workbook-true
      snapshots: zonesFromExcel ? [] : snapshots,
      insights: nextInsights,
      comparisons,
      floors,
      forecasts: zonesFromExcel ? [] : forecasts,
      volumes: zonesFromExcel ? [] : volumes,
      activeMissionIndex: last,
      compareThenIndex: 0,
      compareNowIndex: last,
      workspaceTab: 'overview',
      comparisonMode: 'ortho',
      sliderPosition: 55,
      highlightPhase: null,
      selectedFloor: null,
      selectedTerrainId: null,
      focusedInsightId: null,
      evidenceItemId: null,
      whatIfActive: false,
      pulseCriticalPath: false,
      orthoFullscreen: false,
      summaryOpen: false,
      workspaceMenuOpen: false,
      workRemarks: loadWorkRemarks(projectId),
      ready: true,
      loading: false,
    })
    // After this site is interactive: warm DEM/default GLB, then sibling Suryam Home media.
    scheduleSiblingProjectPrefetch(projectId, get().projects)
  },

  exitToPortfolio: () => {
    set({
      activeProjectId: null,
      ...emptyWorkspace,
      loading: false,
    })
  },

  selectZone: async (id) => {
    const projectId = get().activeProjectId
    if (!projectId || id === get().selectedZoneId) return
    set({ selectedZoneId: id, loading: true, selectedFloor: null, evidenceItemId: null })
    if (get().zonesFromExcel) {
      const zone = get().zones.find((z) => z.id === id)
      if (zone) {
        set({
          progress: synthesizeProgress(zone, get().excelPackages),
          floors: synthesizeFloors(zone),
          loading: false,
        })
        return
      }
    }
    const [progress, floors] = await Promise.all([
      projectApi.getProgress(projectId, id),
      projectApi.getFloorComparisons(projectId, id),
    ])
    set({ progress, floors, loading: false })
  },

  selectFootprint: (id) => {
    set({ selectedFootprintId: id, ppmPopupOpen: id ? get().ppmPopupOpen : false })
    if (!id) return
    const zoneId = zoneIdForUnit(id, get().excelVillas, get().zones)
    if (zoneId && zoneId !== get().selectedZoneId) void get().selectZone(zoneId)
  },

  setPpmPopupOpen: (open) => set({ ppmPopupOpen: open }),

  openUnitOnProgress: async (id) => {
    get().selectFootprint(id)
    const zoneId = zoneIdForUnit(id, get().excelVillas, get().zones) ?? get().selectedZoneId
    if (zoneId && zoneId !== get().selectedZoneId) await get().selectZone(zoneId)
    set({ workspaceTab: 'progress', ppmPopupOpen: false })
  },

  openUnitOnPpm: (id, mode, opts) => {
    get().selectFootprint(id)
    const pair = opts?.compareFromSurvey
      ? comparePairForTimeline(get().project?.id, get().missions, get().activeMissionIndex)
      : null
    set({
      workspaceTab: 'survey',
      comparisonMode: 'ortho',
      selectedFootprintId: id,
      ppmPopupOpen: true,
      ppmFocusMode: mode,
      ppmZoomKey: mode === 'ortho' ? get().ppmZoomKey + 1 : get().ppmZoomKey,
      ...(pair
        ? { compareThenIndex: pair.then, compareNowIndex: pair.now }
        : {}),
    })
  },

  reloadZonesFromExcel: async () => {
    const project = get().project
    const projectId = get().activeProjectId
    if (!project || !projectId) return
    const url = project.excelSource ?? excelSourceForProject(projectId)
    if (!url) {
      set({ excelLoadError: 'No Excel source configured for this project' })
      return
    }
    set({ loading: true, excelLoadError: null })
    try {
      const parsed = await loadSiteExcelFromUrl(url)
      const applied = applyParsedExcel(project, parsed)
      const selectedZoneId = applied.zones[0]?.id ?? ''
      const last = Math.max(0, applied.missions.length - 1)
      set({
        project: applied.project,
        zones: applied.zones,
        zonesFromExcel: true,
        excelAsOf: applied.excelAsOf,
        excelBaselineAsOf: applied.excelBaselineAsOf,
        excelLoadedAt: applied.excelLoadedAt,
        excelSheetName: applied.excelSheetName,
        excelVillas: applied.villas,
        excelPackages: applied.packages,
        missions: applied.missions,
        insights: applied.insights,
        selectedZoneId,
        selectedFootprintId: null,
        ppmPopupOpen: false,
        progress: applied.zones[0]
          ? synthesizeProgress(applied.zones[0], applied.packages)
          : [],
        floors: applied.zones[0] ? synthesizeFloors(applied.zones[0]) : [],
        activeMissionIndex: last,
        compareThenIndex: 0,
        compareNowIndex: last,
        loading: false,
      })
    } catch (e) {
      set({
        loading: false,
        excelLoadError: e instanceof Error ? e.message : 'Failed to reload Excel',
      })
    }
  },

  importZonesFromExcelFile: async (file) => {
    const project = get().project
    if (!project) return
    set({ loading: true, excelLoadError: null })
    try {
      const parsed = await loadSiteExcelFromFile(file)
      const applied = applyParsedExcel(project, parsed)
      const selectedZoneId = applied.zones[0]?.id ?? ''
      const last = Math.max(0, applied.missions.length - 1)
      set({
        project: applied.project,
        zones: applied.zones,
        zonesFromExcel: true,
        excelAsOf: applied.excelAsOf,
        excelBaselineAsOf: applied.excelBaselineAsOf,
        excelLoadedAt: applied.excelLoadedAt,
        excelSheetName: applied.excelSheetName,
        excelVillas: applied.villas,
        excelPackages: applied.packages,
        missions: applied.missions,
        insights: applied.insights,
        selectedZoneId,
        selectedFootprintId: null,
        ppmPopupOpen: false,
        progress: applied.zones[0]
          ? synthesizeProgress(applied.zones[0], applied.packages)
          : [],
        floors: applied.zones[0] ? synthesizeFloors(applied.zones[0]) : [],
        activeMissionIndex: last,
        compareThenIndex: 0,
        compareNowIndex: last,
        loading: false,
      })
    } catch (e) {
      set({
        loading: false,
        excelLoadError: e instanceof Error ? e.message : 'Failed to import Excel',
      })
    }
  },

  setMissionIndex: (i) => {
    set({
      activeMissionIndex: i,
      timelapsePlaying: false,
    })
  },

  setCompareThenIndex: (i) => {
    const now = get().compareNowIndex
    const nextNow = i >= now ? Math.min(get().missions.length - 1, i + 1) : now
    set({ compareThenIndex: i, compareNowIndex: nextNow })
  },

  setCompareNowIndex: (i) => {
    const then = get().compareThenIndex
    const nextThen = i <= then ? Math.max(0, i - 1) : then
    set({ compareNowIndex: i, compareThenIndex: nextThen })
  },

  setComparePair: (then, now) => {
    set({ compareThenIndex: then, compareNowIndex: now })
  },

  toggleLayer: (layer) => {
    const current = get().activeLayers
    set({
      activeLayers: current.includes(layer)
        ? current.filter((l) => l !== layer)
        : [...current, layer],
    })
  },

  setWorkspaceTab: (tab) => set({ workspaceTab: tab }),
  setTimelapsePlaying: (playing) => set({ timelapsePlaying: playing }),
  setComparisonMode: (mode) => set({ comparisonMode: mode, sliderPosition: 50 }),
  setSliderPosition: (v) => set({ sliderPosition: v }),
  setHighlightPhase: (phase) => set({ highlightPhase: phase }),
  setSelectedFloor: (floor) => set({ selectedFloor: floor }),
  setSelectedTerrainId: (id) => set({ selectedTerrainId: id }),

  focusInsight: async (insight) => {
    const tab = resolveInsightWorkspaceTab(insight)
    set({
      focusedInsightId: insight.id,
      pulseCriticalPath: insight.severity === 'critical',
      selectedTerrainId: insight.terrainId ?? null,
      highlightPhase: insight.phaseKey ?? null,
      workspaceTab: tab,
    })
    if (insightUsesSurveyCompare(insight) && insight.comparisonMode) {
      set({ comparisonMode: insight.comparisonMode, sliderPosition: 42 })
    }
    if (insight.zoneId && insight.zoneId !== get().selectedZoneId) {
      const exists = get().zones.some((z) => z.id === insight.zoneId)
      if (exists) await get().selectZone(insight.zoneId)
    }
    window.setTimeout(() => set({ pulseCriticalPath: false }), 3200)
  },

  openEvidence: (itemId) => set({ evidenceItemId: itemId }),
  toggleWhatIf: () => set({ whatIfActive: !get().whatIfActive }),
  setPulseCriticalPath: (v) => set({ pulseCriticalPath: v }),
  setOrthoFullscreen: (v) => set({ orthoFullscreen: v }),
  setSummaryOpen: (v) => set({ summaryOpen: v }),
  setWorkspaceMenuOpen: (v) => set({ workspaceMenuOpen: v }),
  setWorkRemark: (key, text) => {
    const projectId = get().activeProjectId
    const trimmed = text.trim()
    const prev = get().workRemarks
    const next = { ...prev }
    if (!trimmed) delete next[key]
    else next[key] = trimmed
    set({ workRemarks: next })
    if (projectId) saveWorkRemarks(projectId, next)
  },
}))
