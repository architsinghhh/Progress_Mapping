import { projectAssetUrl } from '@/services/projects/projectAssets'
import type { Point2 } from '@/features/site-plan/zoneFootprints'
import type { FootprintKind } from '@/features/site-plan/villaFootprints'
import {
  roundCoord,
  setRingVertex,
  translateRing,
} from '@/features/site-plan/villaFootprints'

/**
 * 3D-native zone footprints — independent from 2D ortho UV rings.
 * Coordinates are model ground XZ after the viewer’s Y-up reorient.
 */
export type ModelFootprint = {
  id: string
  kind?: FootprintKind
  label?: string
  section?: string
  parentId?: string
  /** Closed ring on ground plane: [x, z] in reoriented model space */
  ring: Point2[]
  labelAt?: Point2
}

export type ModelFootprintsFile = {
  projectId: string
  /** GLB / asset id this was traced against */
  modelRef?: string
  updatedAt: string
  zones: ModelFootprint[]
}

export type ModelZoneLayer = {
  id: string
  color: string
  ring: Point2[]
  active?: boolean
  label?: string
  labelAt?: Point2
  variant?: FootprintKind
}

const storageKey = (projectId: string) => `pm.modelFootprints.${projectId}.v1`

export function modelFootprintsUrl(projectId: string): string | null {
  return projectAssetUrl(projectId, 'zones', 'model-footprints.json')
}

export function modelFootprintKind(f: ModelFootprint): FootprintKind {
  return f.kind === 'parent' ? 'parent' : 'villa'
}

export function translateModelFootprint(f: ModelFootprint, dx: number, dz: number): ModelFootprint {
  const ring = translateRing(f.ring, dx, dz)
  const labelAt: Point2 = f.labelAt
    ? [roundCoord(f.labelAt[0] + dx), roundCoord(f.labelAt[1] + dz)]
    : xzCentroid(ring)
  return { ...f, ring, labelAt }
}

export function setModelFootprintVertex(f: ModelFootprint, index: number, pt: Point2): ModelFootprint {
  const ring = setRingVertex(f.ring, index, pt)
  return { ...f, ring, labelAt: xzCentroid(ring) }
}

export function xzCentroid(points: Point2[]): Point2 {
  if (!points.length) return [0, 0]
  let x = 0
  let z = 0
  for (const [px, pz] of points) {
    x += px
    z += pz
  }
  return [x / points.length, z / points.length]
}

export function boxFromCornersXZ(a: Point2, b: Point2): Point2[] {
  const x0 = Math.min(a[0], b[0])
  const x1 = Math.max(a[0], b[0])
  const z0 = Math.min(a[1], b[1])
  const z1 = Math.max(a[1], b[1])
  return [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ]
}

export function pointInRingXZ(pt: Point2, ring: Point2[]): boolean {
  if (ring.length < 3) return false
  const [x, z] = pt
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0]
    const zi = ring[i]![1]
    const xj = ring[j]![0]
    const zj = ring[j]![1]
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + Number.EPSILON) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Prefer villas over parents when overlapping. */
export function findModelAtPoint(
  zones: ModelFootprint[],
  pt: Point2,
): ModelFootprint | null {
  const ready = zones.filter((v) => v.ring.length >= 3)
  for (let i = ready.length - 1; i >= 0; i--) {
    const v = ready[i]!
    if (modelFootprintKind(v) === 'villa' && pointInRingXZ(pt, v.ring)) return v
  }
  for (let i = ready.length - 1; i >= 0; i--) {
    const v = ready[i]!
    if (modelFootprintKind(v) === 'parent' && pointInRingXZ(pt, v.ring)) return v
  }
  return null
}

export function normalizeModelFootprint(
  raw: Partial<ModelFootprint> & { id: string },
): ModelFootprint | null {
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
    labelAt: raw.labelAt ?? (ring.length ? xzCentroid(ring) : [0, 0]),
  }
}

function readLocal(projectId: string): ModelFootprintsFile | null {
  try {
    const raw = localStorage.getItem(storageKey(projectId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as ModelFootprintsFile
    if (!parsed || !Array.isArray(parsed.zones)) return null
    return {
      projectId,
      modelRef: parsed.modelRef,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      zones: parsed.zones
        .map((v) => normalizeModelFootprint(v))
        .filter((v): v is ModelFootprint => Boolean(v)),
    }
  } catch {
    return null
  }
}

async function fetchProjectFile(projectId: string): Promise<ModelFootprintsFile | null> {
  const url = modelFootprintsUrl(projectId)
  if (!url) return null
  try {
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) return null
    const parsed = (await res.json()) as ModelFootprintsFile
    if (!parsed || !Array.isArray(parsed.zones)) return null
    return {
      projectId,
      modelRef: parsed.modelRef,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      zones: parsed.zones
        .map((v) => normalizeModelFootprint(v))
        .filter((v): v is ModelFootprint => Boolean(v)),
    }
  } catch {
    return null
  }
}

export async function loadModelFootprints(projectId: string): Promise<ModelFootprintsFile> {
  const file = await fetchProjectFile(projectId)
  const local = readLocal(projectId)
  if (!file && !local) {
    return { projectId, updatedAt: new Date().toISOString(), zones: [] }
  }
  if (!local) return file!
  if (!file) return local
  if (local.updatedAt >= file.updatedAt) return local
  return file
}

/** Write public/.../zones/model-footprints.json via Vite (LAN / --host). */
export async function publishModelFootprints(file: ModelFootprintsFile): Promise<boolean> {
  try {
    const res = await fetch('/api/zone-footprints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: file.projectId, kind: 'model', file }),
    })
    return res.ok
  } catch {
    return false
  }
}

export function saveModelFootprintsLocal(
  projectId: string,
  zones: ModelFootprint[],
  modelRef?: string,
): ModelFootprintsFile {
  const file: ModelFootprintsFile = {
    projectId,
    modelRef,
    updatedAt: new Date().toISOString(),
    zones: zones
      .map((v) => normalizeModelFootprint(v))
      .filter((v): v is ModelFootprint => Boolean(v && v.ring.length >= 3)),
  }
  localStorage.setItem(storageKey(projectId), JSON.stringify(file))
  window.dispatchEvent(new CustomEvent('pm:model-footprints-changed', { detail: { projectId } }))
  // Do NOT publish here — writing public/*.json triggers Vite full reload mid-draw.
  // Publish only from explicit Save (publishModelFootprints).
  return file
}

export function upsertModelFootprint(
  projectId: string,
  zone: ModelFootprint,
  existing: ModelFootprint[],
  modelRef?: string,
): ModelFootprint[] {
  const next = [...existing.filter((v) => v.id !== zone.id), normalizeModelFootprint(zone)!].filter(
    Boolean,
  ) as ModelFootprint[]
  saveModelFootprintsLocal(projectId, next, modelRef)
  return next
}

export function downloadModelFootprintsJson(file: ModelFootprintsFile, fileName?: string) {
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = fileName ?? 'model-footprints.json'
  a.click()
  URL.revokeObjectURL(a.href)
}

export function clearModelFootprintsLocal(projectId: string) {
  localStorage.removeItem(storageKey(projectId))
  window.dispatchEvent(new CustomEvent('pm:model-footprints-changed', { detail: { projectId } }))
}

export const MODEL_PARENT_COLORS = ['#f8fafc', '#fde68a', '#93c5fd', '#86efac', '#f9a8d4']
export const MODEL_VILLA_COLORS = [
  '#22d3ee',
  '#60a5fa',
  '#a78bfa',
  '#f472b6',
  '#34d399',
  '#fbbf24',
  '#fb923c',
  '#e2e8f0',
]
