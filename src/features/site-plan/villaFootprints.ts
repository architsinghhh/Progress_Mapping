import type { Point2 } from '@/features/site-plan/zoneFootprints'
import { projectAssetUrl } from '@/services/projects/projectAssets'
import type { ParsedVillaRow } from '@/services/excel/parseSiteWorkbook'

/** Parent = North/South (or package) zone; villa = unit inside a parent. */
export type FootprintKind = 'parent' | 'villa'

export type VillaFootprint = {
  /** Villa wing (N10) or parent zone id (xl_north_zone). */
  id: string
  kind?: FootprintKind
  /** Display name for parents (e.g. North Zone). */
  label?: string
  /** North / South / section label from Excel. */
  section?: string
  /** Parent footprint id when kind is villa (optional). */
  parentId?: string
  /** Closed ring in ortho UV 0–1000. */
  ring: Point2[]
  labelAt?: Point2
}

export type VillaFootprintsFile = {
  projectId: string
  /** Ortho filename / ref this was traced against (optional). */
  orthoRef?: string
  updatedAt: string
  /** Includes both parent zones and villas (kind field). */
  villas: VillaFootprint[]
}

const storageKey = (projectId: string) => `pm.villaFootprints.${projectId}.v1`

export function villaFootprintsUrl(projectId: string): string | null {
  return projectAssetUrl(projectId, 'zones', 'villa-footprints.json')
}

export function polygonCentroid(points: Point2[]): Point2 {
  if (!points.length) return [500, 500]
  let x = 0
  let y = 0
  for (const [px, py] of points) {
    x += px
    y += py
  }
  return [x / points.length, y / points.length]
}

/** Axis-aligned box from two opposite corners. */
export function boxFromCorners(a: Point2, b: Point2): Point2[] {
  const x0 = Math.min(a[0], b[0])
  const x1 = Math.max(a[0], b[0])
  const y0 = Math.min(a[1], b[1])
  const y1 = Math.max(a[1], b[1])
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]
}

export function pointInRing(pt: Point2, ring: Point2[]): boolean {
  if (ring.length < 3) return false
  const [x, y] = pt
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0]
    const yi = ring[i]![1]
    const xj = ring[j]![0]
    const yj = ring[j]![1]
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + Number.EPSILON) + xi
    if (intersect) inside = !inside
  }
  return inside
}

export function footprintKind(f: VillaFootprint): FootprintKind {
  return f.kind === 'parent' ? 'parent' : 'villa'
}

/**
 * Hit-test: prefer villas (smaller) over parent zones when overlapping.
 */
export function findVillaAtPoint(villas: VillaFootprint[], pt: Point2): VillaFootprint | null {
  const ready = villas.filter((v) => v.ring.length >= 3)
  for (let i = ready.length - 1; i >= 0; i--) {
    const v = ready[i]!
    if (footprintKind(v) === 'villa' && pointInRing(pt, v.ring)) return v
  }
  for (let i = ready.length - 1; i >= 0; i--) {
    const v = ready[i]!
    if (footprintKind(v) === 'parent' && pointInRing(pt, v.ring)) return v
  }
  return null
}

export function normalizeVilla(raw: Partial<VillaFootprint> & { id: string }): VillaFootprint | null {
  const id = String(raw.id ?? '').trim()
  if (!id) return null
  const ring = Array.isArray(raw.ring)
    ? (raw.ring.filter(
        (p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]),
      ) as Point2[])
    : []
  const kind: FootprintKind = raw.kind === 'parent' ? 'parent' : 'villa'
  return {
    id,
    kind,
    label: raw.label,
    section: raw.section,
    parentId: raw.parentId,
    ring,
    labelAt: raw.labelAt ?? (ring.length ? polygonCentroid(ring) : [500, 500]),
  }
}

function readLocal(projectId: string): VillaFootprintsFile | null {
  try {
    const raw = localStorage.getItem(storageKey(projectId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as VillaFootprintsFile
    if (!parsed || !Array.isArray(parsed.villas)) return null
    return {
      projectId,
      orthoRef: parsed.orthoRef,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      villas: parsed.villas
        .map((v) => normalizeVilla(v))
        .filter((v): v is VillaFootprint => Boolean(v)),
    }
  } catch {
    return null
  }
}

async function fetchProjectFile(projectId: string): Promise<VillaFootprintsFile | null> {
  const url = villaFootprintsUrl(projectId)
  if (!url) return null
  try {
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) return null
    const parsed = (await res.json()) as VillaFootprintsFile
    if (!parsed || !Array.isArray(parsed.villas)) return null
    return {
      projectId,
      orthoRef: parsed.orthoRef,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      villas: parsed.villas
        .map((v) => normalizeVilla(v))
        .filter((v): v is VillaFootprint => Boolean(v)),
    }
  } catch {
    return null
  }
}

/** Merge file + localStorage (local wins on same id). */
export async function loadVillaFootprints(projectId: string): Promise<VillaFootprintsFile> {
  const file = await fetchProjectFile(projectId)
  const local = readLocal(projectId)
  if (!file && !local) {
    return { projectId, updatedAt: new Date().toISOString(), villas: [] }
  }
  if (!local) return file!
  if (!file) return local
  const byId = new Map<string, VillaFootprint>()
  for (const v of file.villas) byId.set(v.id, v)
  for (const v of local.villas) byId.set(v.id, v)
  return {
    projectId,
    orthoRef: local.orthoRef ?? file.orthoRef,
    updatedAt: local.updatedAt > file.updatedAt ? local.updatedAt : file.updatedAt,
    villas: [...byId.values()],
  }
}

/** Write public/.../zones/villa-footprints.json via Vite (LAN / --host). */
export async function publishVillaFootprints(file: VillaFootprintsFile): Promise<boolean> {
  try {
    const res = await fetch('/api/zone-footprints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: file.projectId, kind: 'villa', file }),
    })
    return res.ok
  } catch {
    return false
  }
}

export function saveVillaFootprintsLocal(
  projectId: string,
  villas: VillaFootprint[],
  orthoRef?: string,
): VillaFootprintsFile {
  const file: VillaFootprintsFile = {
    projectId,
    orthoRef,
    updatedAt: new Date().toISOString(),
    villas: villas
      .map((v) => normalizeVilla(v))
      .filter((v): v is VillaFootprint => Boolean(v && v.ring.length >= 3)),
  }
  localStorage.setItem(storageKey(projectId), JSON.stringify(file))
  window.dispatchEvent(new CustomEvent('pm:villa-footprints-changed', { detail: { projectId } }))
  // Do NOT publish here — writing public/*.json triggers Vite full reload mid-draw.
  // Publish only from explicit Save (publishVillaFootprints).
  return file
}

export function upsertVillaFootprint(
  projectId: string,
  villa: VillaFootprint,
  existing: VillaFootprint[],
  orthoRef?: string,
): VillaFootprint[] {
  const next = [...existing.filter((v) => v.id !== villa.id), normalizeVilla(villa)!].filter(
    Boolean,
  ) as VillaFootprint[]
  saveVillaFootprintsLocal(projectId, next, orthoRef)
  return next
}

export function downloadVillaFootprintsJson(file: VillaFootprintsFile, fileName?: string) {
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = fileName ?? 'villa-footprints.json'
  a.click()
  URL.revokeObjectURL(a.href)
}

export function clearVillaFootprintsLocal(projectId: string) {
  localStorage.removeItem(storageKey(projectId))
  window.dispatchEvent(new CustomEvent('pm:villa-footprints-changed', { detail: { projectId } }))
}

export function villaRowKey(v: ParsedVillaRow): string {
  return v.wing.trim()
}

/** Villa unit colors. */
export const VILLA_COLORS = [
  '#22d3ee',
  '#60a5fa',
  '#a78bfa',
  '#f472b6',
  '#34d399',
  '#fbbf24',
  '#fb923c',
  '#e2e8f0',
]

/** Parent zone outline colors (North / South / packages). */
export const PARENT_ZONE_COLORS = ['#f8fafc', '#fde68a', '#93c5fd', '#86efac', '#f9a8d4']

export function ringTopCenter(points: Point2[]): Point2 {
  if (!points.length) return [500, 500]
  let minY = Infinity
  let minX = Infinity
  let maxX = -Infinity
  for (const [x, y] of points) {
    if (y < minY) minY = y
    if (x < minX) minX = x
    if (x > maxX) maxX = x
  }
  return [(minX + maxX) / 2, minY]
}
