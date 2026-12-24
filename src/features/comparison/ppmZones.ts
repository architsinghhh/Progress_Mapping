import { useEffect, useMemo, useState } from 'react'
import type { ScheduleStatus, Zone } from '@/entities/types'
import {
  calibratedToPixel,
  footprintUvToCalibrated,
  georefForOrthoUrl,
  georefMatchesImage,
  type ImagePixel,
} from '@/features/comparison/orthoGeoref'
import {
  editableRingVertices,
  excelRowForFootprint,
  footprintKind,
  loadVillaFootprints,
  pointInRing,
  type VillaFootprint,
  type VillaFootprintsFile,
} from '@/features/site-plan/villaFootprints'
import { villaPctForExcelSnapshot } from '@/services/excel/excelSnapshots'
import { packageForZone, type ParsedPackage, type ParsedVillaRow } from '@/services/excel/parseSiteWorkbook'
import { villaScheduleStatus } from '@/services/excel/villaStatus'
import { resolveUnitFacts, unitChipWord } from '@/features/progress/unitFacts'
import { useAppStore } from '@/store/appStore'

export type PpmZoneShape = {
  id: string
  label: string
  kind: 'villa' | 'parent'
  pixels: ImagePixel[]
  status: ScheduleStatus | null
  chip?: string | null
}

export function useVillaFootprints(projectId: string | undefined): VillaFootprintsFile | null {
  const [file, setFile] = useState<VillaFootprintsFile | null>(null)

  useEffect(() => {
    if (!projectId) {
      setFile(null)
      return
    }
    let alive = true
    const load = () => {
      void loadVillaFootprints(projectId).then((next) => {
        if (alive) setFile(next)
      })
    }
    load()
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ projectId?: string }>).detail
      if (!detail?.projectId || detail.projectId === projectId) load()
    }
    window.addEventListener('pm:villa-footprints-changed', onChange)
    return () => {
      alive = false
      window.removeEventListener('pm:villa-footprints-changed', onChange)
    }
  }, [projectId])

  return file
}

function uvToOrthoPixel(
  projectId: string | undefined,
  src: string | null,
  image: { w: number; h: number },
  u: number,
  v: number,
): ImagePixel {
  const calibrated = footprintUvToCalibrated(u, v)
  const georef = georefForOrthoUrl(projectId, src)
  if (georef && georefMatchesImage(georef, image.w, image.h)) {
    return calibratedToPixel(georef, calibrated)
  }
  return {
    x: (u / 1000) * image.w,
    y: (v / 1000) * image.h,
  }
}

function packageStatus(actualPct: number): ScheduleStatus {
  if (actualPct >= 95) return 'completed'
  if (actualPct <= 0) return 'not_started'
  if (actualPct < 35) return 'behind'
  return 'on_track'
}

function statusForFootprint(
  footprint: VillaFootprint,
  villas: ParsedVillaRow[],
  packages: ParsedPackage[],
  zones: Zone[],
  statusDate: string | null,
): ScheduleStatus | null {
  const row =
    excelRowForFootprint(footprint.id, villas) ??
    (footprint.label ? excelRowForFootprint(footprint.label, villas) : undefined)
  if (row) {
    const actualPct = statusDate ? villaPctForExcelSnapshot(row, statusDate) : row.actualPct
    return villaScheduleStatus({ status: row.status, actualPct })
  }
  const label = footprint.label?.trim() || footprint.id
  const pkg = packageForZone(label, packages) ?? packageForZone(footprint.id, packages)
  if (pkg) return packageStatus(pkg.actualPct)
  const zone =
    zones.find((item) => item.id === footprint.id) ??
    zones.find((item) => item.name === label || item.code === footprint.id)
  return zone?.scheduleStatus ?? null
}

export function buildFootprintStatuses(
  footprints: VillaFootprint[],
  villas: ParsedVillaRow[],
  packages: ParsedPackage[],
  zones: Zone[],
  statusDate: string | null,
): Map<string, ScheduleStatus> {
  const map = new Map<string, ScheduleStatus>()
  for (const footprint of footprints) {
    const status = statusForFootprint(footprint, villas, packages, zones, statusDate)
    if (status) map.set(footprint.id, status)
  }
  return map
}

/** Status colours follow the PPM Now date when the workbook has that snapshot. */
export function usePpmZoneStatuses(file: VillaFootprintsFile | null): Map<string, ScheduleStatus> {
  const villas = useAppStore((s) => s.excelVillas)
  const packages = useAppStore((s) => s.excelPackages)
  const zones = useAppStore((s) => s.zones)
  const missions = useAppStore((s) => s.missions)
  const compareNowIndex = useAppStore((s) => s.compareNowIndex)
  const statusDate = missions[compareNowIndex]?.date ?? null

  return useMemo(
    () => buildPpmZoneStatuses(file, villas, packages, zones, statusDate),
    [file, villas, packages, zones, statusDate],
  )
}

/** Behind / Delayed words for the PPM zone chip. */
export function usePpmZoneChips(file: VillaFootprintsFile | null): Map<string, string> {
  const villas = useAppStore((s) => s.excelVillas)
  const packages = useAppStore((s) => s.excelPackages)
  const zones = useAppStore((s) => s.zones)
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const compareThenIndex = useAppStore((s) => s.compareThenIndex)
  const compareNowIndex = useAppStore((s) => s.compareNowIndex)

  return useMemo(() => {
    const map = new Map<string, string>()
    if (!file) return map
    for (const footprint of file.villas) {
      const facts = resolveUnitFacts({
        unitId: footprint.id,
        villas,
        packages,
        zones,
        missions,
        activeMissionIndex,
        compareThenIndex,
        compareNowIndex,
        useCompareDates: true,
      })
      const chip = unitChipWord(facts)
      if (chip) map.set(footprint.id, chip)
    }
    return map
  }, [
    file,
    villas,
    packages,
    zones,
    missions,
    activeMissionIndex,
    compareThenIndex,
    compareNowIndex,
  ])
}

function shapeFromFootprint(
  footprint: VillaFootprint,
  projectId: string | undefined,
  src: string | null,
  image: { w: number; h: number },
  status: ScheduleStatus | null,
  chip?: string | null,
): PpmZoneShape | null {
  const verts = editableRingVertices(footprint.ring)
  if (verts.length < 3) return null
  return {
    id: footprint.id,
    label: footprint.label?.trim() || footprint.id,
    kind: footprintKind(footprint),
    pixels: verts.map(([u, v]) => uvToOrthoPixel(projectId, src, image, u, v)),
    status,
    chip: chip ?? null,
  }
}

/** Map saved Home zones onto this ortho's pixels, then the PPM contain/zoom view. */
export function zonesOnOrtho(
  file: VillaFootprintsFile | null,
  projectId: string | undefined,
  src: string | null,
  image: { w: number; h: number } | null,
  statuses?: Map<string, ScheduleStatus> | null,
  chips?: Map<string, string> | null,
): PpmZoneShape[] {
  if (!file || !src || !image) return []
  const parents: PpmZoneShape[] = []
  const villas: PpmZoneShape[] = []
  for (const footprint of file.villas) {
    const shape = shapeFromFootprint(
      footprint,
      projectId,
      src,
      image,
      statuses?.get(footprint.id) ?? null,
      chips?.get(footprint.id) ?? null,
    )
    if (!shape) continue
    if (shape.kind === 'parent') parents.push(shape)
    else villas.push(shape)
  }
  return [...parents, ...villas]
}

export function buildPpmZoneStatuses(
  file: VillaFootprintsFile | null,
  villas: ParsedVillaRow[],
  packages: ParsedPackage[],
  zones: Zone[],
  statusDate: string | null,
): Map<string, ScheduleStatus> {
  if (!file) return new Map()
  return buildFootprintStatuses(file.villas, villas, packages, zones, statusDate)
}

export function zoneSnapCorners(shapes: PpmZoneShape[]): ImagePixel[] {
  const corners: ImagePixel[] = []
  for (const shape of shapes) {
    for (const pixel of shape.pixels) corners.push(pixel)
  }
  return corners
}

/** Prefer a villa over a parent zone when the click lands in both. */
export function zoneAtPixel(shapes: PpmZoneShape[], pixel: ImagePixel): PpmZoneShape | null {
  const hit = (kind: PpmZoneShape['kind']) => {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i]!
      if (shape.kind !== kind) continue
      const ring = shape.pixels.map((p) => [p.x, p.y] as [number, number])
      if (pointInRing([pixel.x, pixel.y], ring)) return shape
    }
    return null
  }
  return hit('villa') ?? hit('parent')
}
