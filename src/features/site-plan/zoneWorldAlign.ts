import type { Point2 } from '@/features/site-plan/zoneFootprints'
import { footprintKind, type VillaFootprint } from '@/features/site-plan/villaFootprints'

/** How survey-ortho UV (0–1000) sits on the site GLB plan. */

export type UvRect = { u0: number; v0: number; u1: number; v1: number }

export type ZoneWorldAlign = {
  /** Degrees around +Y. */
  yawDeg: number
  /** Uniform scale around UV-rect center (1 = fitted frame). */
  scale: number
  /** Nudge as fraction of fitted half-extent (−0.5…0.5). */
  offsetX: number
  offsetZ: number
  /**
   * How the UV source rect’s aspect sits in the model AABB.
   * Prefer contain/cover (isotropic). stretch = anisotropic (distorts big zones).
   */
  fit: 'contain' | 'cover' | 'stretch'
  /**
   * Which UV region maps onto the model plan.
   * full = 0–1000 · villas = villa AABB · content = all footprints AABB
   */
  anchor: 'full' | 'villas' | 'content'
  /** Optional explicit UV window (set when anchoring). */
  uvRect?: UvRect
  flipU?: boolean
  flipV?: boolean
}

export const DEFAULT_ZONE_WORLD_ALIGN: ZoneWorldAlign = {
  yawDeg: 0,
  scale: 1,
  offsetX: 0,
  offsetZ: 0,
  fit: 'contain',
  anchor: 'content',
  flipU: false,
  flipV: false,
}

/** Project defaults before localStorage overrides. */
const PROJECT_ALIGN: Record<string, Partial<ZoneWorldAlign>> = {
  // Content-anchor: North/South + villas share one isotropic map onto the GLB
  prj_sage_repose: { fit: 'contain', anchor: 'content', yawDeg: 0, scale: 1 },
  prj_by_the_waters: { fit: 'contain', anchor: 'content' },
}

const storageKey = (projectId: string) => `pm.zoneWorldAlign.${projectId}.v2`

export function loadZoneWorldAlign(projectId: string | undefined): ZoneWorldAlign {
  const base: ZoneWorldAlign = {
    ...DEFAULT_ZONE_WORLD_ALIGN,
    ...(projectId ? PROJECT_ALIGN[projectId] : null),
  }
  if (!projectId) return base
  try {
    const raw = localStorage.getItem(storageKey(projectId))
    if (!raw) return base
    const parsed = JSON.parse(raw) as Partial<ZoneWorldAlign>
    return normalizeAlign({ ...base, ...parsed })
  } catch {
    return base
  }
}

export function saveZoneWorldAlign(projectId: string, align: ZoneWorldAlign) {
  const next = normalizeAlign(align)
  localStorage.setItem(storageKey(projectId), JSON.stringify(next))
  window.dispatchEvent(
    new CustomEvent('pm:zone-world-align-changed', { detail: { projectId } }),
  )
  return next
}

export function clearZoneWorldAlign(projectId: string) {
  localStorage.removeItem(storageKey(projectId))
  window.dispatchEvent(
    new CustomEvent('pm:zone-world-align-changed', { detail: { projectId } }),
  )
}

export function normalizeAlign(a: Partial<ZoneWorldAlign>): ZoneWorldAlign {
  const fit = a.fit === 'cover' || a.fit === 'stretch' ? a.fit : 'contain'
  const anchor = a.anchor === 'full' || a.anchor === 'villas' ? a.anchor : 'content'
  const uvRect = a.uvRect ? clampUvRect(a.uvRect) : undefined
  return {
    yawDeg: Number.isFinite(a.yawDeg) ? a.yawDeg! : 0,
    scale: Number.isFinite(a.scale) ? Math.min(2.5, Math.max(0.35, a.scale!)) : 1,
    offsetX: Number.isFinite(a.offsetX) ? Math.min(0.45, Math.max(-0.45, a.offsetX!)) : 0,
    offsetZ: Number.isFinite(a.offsetZ) ? Math.min(0.45, Math.max(-0.45, a.offsetZ!)) : 0,
    fit,
    anchor,
    uvRect,
    flipU: Boolean(a.flipU),
    flipV: Boolean(a.flipV),
  }
}

function clampUvRect(r: UvRect): UvRect {
  const u0 = Math.min(r.u0, r.u1)
  const u1 = Math.max(r.u0, r.u1)
  const v0 = Math.min(r.v0, r.v1)
  const v1 = Math.max(r.v0, r.v1)
  return {
    u0: Math.max(-50, Math.min(1000, u0)),
    v0: Math.max(-50, Math.min(1000, v0)),
    u1: Math.max(0, Math.min(1050, u1)),
    v1: Math.max(0, Math.min(1050, v1)),
  }
}

export const FULL_UV_RECT: UvRect = { u0: 0, v0: 0, u1: 1000, v1: 1000 }

/** Axis-aligned UV bounds of rings, with optional pad fraction of span. */
export function uvBoundsOfRings(rings: Point2[][], padFrac = 0.04): UvRect | null {
  let u0 = Infinity
  let v0 = Infinity
  let u1 = -Infinity
  let v1 = -Infinity
  let any = false
  for (const ring of rings) {
    for (const p of ring) {
      if (!p || p.length < 2) continue
      any = true
      if (p[0]! < u0) u0 = p[0]!
      if (p[1]! < v0) v0 = p[1]!
      if (p[0]! > u1) u1 = p[0]!
      if (p[1]! > v1) v1 = p[1]!
    }
  }
  if (!any || !(u1 > u0) || !(v1 > v0)) return null
  const pu = (u1 - u0) * padFrac
  const pv = (v1 - v0) * padFrac
  return clampUvRect({ u0: u0 - pu, v0: v0 - pv, u1: u1 + pu, v1: v1 + pv })
}

export function resolveUvRect(
  align: ZoneWorldAlign,
  footprints: VillaFootprint[],
): UvRect {
  if (align.uvRect && align.anchor === 'full') {
    // explicit override still allowed
  }
  if (align.anchor === 'full') return FULL_UV_RECT

  const rings =
    align.anchor === 'villas'
      ? footprints.filter((f) => footprintKind(f) === 'villa').map((f) => f.ring)
      : footprints.map((f) => f.ring)

  return uvBoundsOfRings(rings, align.anchor === 'villas' ? 0.08 : 0.03) ?? FULL_UV_RECT
}

/**
 * Fit a UV-window aspect into the model plan AABB (isotropic unless stretch).
 * `uvAspect` = ((u1-u0)/(v1-v0)) * orthoPixelAspect
 * where orthoPixelAspect = imgW/imgH.
 */
export function fitOrthoHalfExtents(
  sizeX: number,
  sizeZ: number,
  uvAspect: number,
  fit: ZoneWorldAlign['fit'],
): { halfX: number; halfZ: number } {
  const sx = Math.max(sizeX, 1e-3)
  const sz = Math.max(sizeZ, 1e-3)
  if (fit === 'stretch' || !(uvAspect > 0.05)) {
    return { halfX: sx * 0.5, halfZ: sz * 0.5 }
  }
  const modelAspect = sx / sz
  const a = uvAspect
  if (fit === 'contain') {
    if (a >= modelAspect) {
      const halfX = sx * 0.5
      return { halfX, halfZ: halfX / a }
    }
    const halfZ = sz * 0.5
    return { halfX: halfZ * a, halfZ }
  }
  // cover
  if (a >= modelAspect) {
    const halfZ = sz * 0.5
    return { halfX: halfZ * a, halfZ }
  }
  const halfX = sx * 0.5
  return { halfX, halfZ: halfX / a }
}

/** Pixel aspect of the UV window on the survey image. */
export function uvWindowAspect(rect: UvRect, orthoAspect: number): number {
  const du = Math.max(rect.u1 - rect.u0, 1e-3)
  const dv = Math.max(rect.v1 - rect.v0, 1e-3)
  // UV is normalized to the full image; convert to pixel aspect
  return (du / dv) * orthoAspect
}
