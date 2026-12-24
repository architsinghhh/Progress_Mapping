import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { createGltfLoader } from '@/features/model3d/createGltfLoader'
import { getOrFetchModelBuffer } from '@/features/model3d/model3dRemoteCache'
import { cn } from '@/shared/lib/utils'
import { declutterViewerLabels } from '@/shared/lib/viewerLabels'
import type { OrthoZoneLayer } from '@/features/site-plan/OrthoZoneMap'
import {
  ViewerInteractionGate,
  useViewerInteraction,
  useViewerReset,
} from '@/shared/ui/ViewerInteractionGate'
import type { Point2 } from '@/features/site-plan/zoneFootprints'
import { pointInRing, type VillaFootprint } from '@/features/site-plan/villaFootprints'
import type { ModelZoneLayer } from '@/features/site-plan/modelFootprints'
import {
  DEFAULT_ZONE_WORLD_ALIGN,
  fitOrthoHalfExtents,
  loadZoneWorldAlign,
  normalizeAlign,
  resolveUvRect,
  saveZoneWorldAlign,
  uvWindowAspect,
  type UvRect,
  type ZoneWorldAlign,
} from '@/features/site-plan/zoneWorldAlign'

type PlanFrame = {
  cx: number
  cz: number
  halfX: number
  halfZ: number
  groundY: number
  sizeX: number
  sizeZ: number
  uvRect: UvRect
  align: ZoneWorldAlign
}

function uvToWorld(uIn: number, vIn: number, frame: PlanFrame): THREE.Vector3 {
  const { align, uvRect } = frame
  let u = align.flipU ? 1000 - uIn : uIn
  let v = align.flipV ? 1000 - vIn : vIn
  const du = Math.max(uvRect.u1 - uvRect.u0, 1e-3)
  const dv = Math.max(uvRect.v1 - uvRect.v0, 1e-3)
  // Normalize into the anchored UV window, then scale about its center
  let nu = (u - uvRect.u0) / du
  let nv = (v - uvRect.v0) / dv
  nu = (nu - 0.5) * align.scale + 0.5 + align.offsetX
  nv = (nv - 0.5) * align.scale + 0.5 + align.offsetZ
  const lx = (nu - 0.5) * 2 * frame.halfX
  const lz = (nv - 0.5) * 2 * frame.halfZ
  const rad = (align.yawDeg * Math.PI) / 180
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const x = frame.cx + lx * c - lz * s
  const z = frame.cz + lx * s + lz * c
  return new THREE.Vector3(x, frame.groundY, z)
}

function worldToUv(p: THREE.Vector3, frame: PlanFrame): Point2 {
  const { align, uvRect } = frame
  const dx = p.x - frame.cx
  const dz = p.z - frame.cz
  const rad = (align.yawDeg * Math.PI) / 180
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const lx = dx * c + dz * s
  const lz = -dx * s + dz * c
  let nu = lx / (2 * frame.halfX) + 0.5
  let nv = lz / (2 * frame.halfZ) + 0.5
  nu = (nu - 0.5 - align.offsetX) / (align.scale || 1) + 0.5
  nv = (nv - 0.5 - align.offsetZ) / (align.scale || 1) + 0.5
  const du = Math.max(uvRect.u1 - uvRect.u0, 1e-3)
  const dv = Math.max(uvRect.v1 - uvRect.v0, 1e-3)
  let u = uvRect.u0 + nu * du
  let v = uvRect.v0 + nv * dv
  if (align.flipU) u = 1000 - u
  if (align.flipV) v = 1000 - v
  return [u, v]
}

type Axis = 'x' | 'y' | 'z'

function thinnestAxis(size: THREE.Vector3): Axis {
  if (size.y <= size.x && size.y <= size.z) return 'y'
  if (size.z <= size.x && size.z <= size.y) return 'z'
  return 'x'
}

function reorientSiteToYUp(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  let box = new THREE.Box3().setFromObject(root)
  let center = box.getCenter(new THREE.Vector3())
  const size = box.getSize(new THREE.Vector3())

  root.position.sub(center)
  root.updateMatrixWorld(true)

  const up = thinnestAxis(size)
  if (up === 'z') root.rotateX(-Math.PI / 2)
  else if (up === 'x') root.rotateZ(Math.PI / 2)
  root.updateMatrixWorld(true)

  box = new THREE.Box3().setFromObject(root)
  center = box.getCenter(new THREE.Vector3())
  root.position.sub(center)
  root.updateMatrixWorld(true)
}

function disposeOverlayGroup(group: THREE.Group) {
  group.traverse((o) => {
    const m = o as THREE.Mesh | THREE.Line
    if ('geometry' in m && m.geometry) m.geometry.dispose()
    const mat = (m as THREE.Mesh).material
    if (mat) {
      const mats = Array.isArray(mat) ? mat : [mat]
      mats.forEach((x) => x?.dispose?.())
    }
  })
}

function buildOverlayGroup(
  zones: OrthoZoneLayer[],
  frame: PlanFrame,
  draft?: Point2[],
): THREE.Group {
  const g = new THREE.Group()
  g.name = 'home-zone-overlays'
  const y = frame.groundY + 0.35
  const dash = Math.max(frame.halfX, frame.halfZ) * 0.016
  const gap = Math.max(frame.halfX, frame.halfZ) * 0.011

  const ordered = [...zones].sort((a, b) => {
    const ap = a.variant === 'parent' ? 0 : 1
    const bp = b.variant === 'parent' ? 0 : 1
    return ap - bp
  })

  for (const zone of ordered) {
    for (const chunk of zone.chunks) {
      if (chunk.length < 3) continue
      const pts = chunk.map(([u, v]) => {
        const w = uvToWorld(u, v, frame)
        w.y = y
        return w
      })
      pts.push(pts[0]!.clone())

      const parent = zone.variant === 'parent'
      const haloGeo = new THREE.BufferGeometry().setFromPoints(pts)
      const halo = new THREE.Line(
        haloGeo,
        new THREE.LineBasicMaterial({
          color: 0xffffff,
          depthTest: false,
          transparent: true,
          opacity: 0.4,
        }),
      )
      halo.renderOrder = 9
      g.add(halo)

      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts)
      if (parent) {
        const dashed = new THREE.Line(
          lineGeo,
          new THREE.LineDashedMaterial({
            color: zone.color,
            dashSize: dash,
            gapSize: gap,
            depthTest: false,
            transparent: true,
            opacity: zone.active ? 1 : 0.88,
          }),
        )
        dashed.computeLineDistances()
        dashed.renderOrder = 10
        g.add(dashed)
      } else {
        const line = new THREE.Line(
          lineGeo,
          new THREE.LineBasicMaterial({
            color: zone.color,
            depthTest: false,
            transparent: true,
            opacity: zone.active ? 1 : 0.92,
          }),
        )
        line.renderOrder = 11
        g.add(line)
      }
    }
  }

  if (draft && draft.length >= 1) {
    const pts = draft.map(([u, v]) => {
      const w = uvToWorld(u, v, frame)
      w.y = y + 0.15
      return w
    })
    if (draft.length >= 2) {
      const geo = new THREE.BufferGeometry().setFromPoints(pts)
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          color: 0xf8fafc,
          depthTest: false,
          transparent: true,
          opacity: 0.95,
        }),
      )
      line.renderOrder = 14
      g.add(line)
    }
    const r = Math.max(frame.halfX, frame.halfZ) * 0.008
    for (const p of pts) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(r, 0.35), 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }),
      )
      dot.position.copy(p)
      dot.renderOrder = 15
      g.add(dot)
    }
  }

  return g
}

function addZoneWallQuad(
  group: THREE.Group,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  y0: number,
  y1: number,
  color: string,
  opacity: number,
  depthTest: boolean,
  renderOrder: number,
) {
  const positions = new Float32Array([
    ax, y0, az,
    bx, y0, bz,
    bx, y1, bz,
    ax, y0, az,
    bx, y1, bz,
    ax, y1, az,
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthTest,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.renderOrder = renderOrder
  group.add(mesh)
}

function addZoneFloorFill(
  group: THREE.Group,
  ring: Point2[],
  y: number,
  color: string,
  opacity: number,
  renderOrder: number,
) {
  if (ring.length < 3) return
  const shape = new THREE.Shape()
  // Shape XY → after rotX(-90): world (x, y, -shapeY) → use shapeY = -z
  shape.moveTo(ring[0]![0], -ring[0]![1])
  for (let i = 1; i < ring.length; i++) {
    shape.lineTo(ring[i]![0], -ring[i]![1])
  }
  shape.closePath()
  const geo = new THREE.ShapeGeometry(shape)
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = y
  mesh.renderOrder = renderOrder
  group.add(mesh)
}

/**
 * Native 3D zone volumes — extruded walls + floor so zones read from any angle / zoom.
 * Independent from 2D ortho UV.
 */
function buildWorldOverlayGroup(
  zones: ModelZoneLayer[],
  groundY: number,
  draft?: Point2[],
  sizeHint = 40,
  sizeY = 10,
): THREE.Group {
  const g = new THREE.Group()
  g.name = 'model-zone-overlays'
  const y0 = groundY + 0.2
  const baseH = Math.min(28, Math.max(2.5, Math.max(sizeHint * 0.045, sizeY * 0.35)))
  const dash = Math.max(sizeHint, 1) * 0.014
  const gap = Math.max(sizeHint, 1) * 0.01

  const ordered = [...zones].sort((a, b) => {
    const ap = a.variant === 'parent' ? 0 : 1
    const bp = b.variant === 'parent' ? 0 : 1
    return ap - bp
  })

  for (const zone of ordered) {
    if (zone.ring.length < 3) continue
    const parent = zone.variant === 'parent'
    const active = Boolean(zone.active)
    const wallH = parent ? baseH * (active ? 1.35 : 1.15) : baseH * (active ? 0.85 : 0.65)
    const y1 = y0 + wallH
    const ring = zone.ring

    addZoneFloorFill(
      g,
      ring,
      y0 + 0.08,
      zone.color,
      active ? (parent ? 0.16 : 0.22) : parent ? 0.09 : 0.12,
      parent ? 6 : 7,
    )

    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!
      const b = ring[(i + 1) % ring.length]!
      addZoneWallQuad(
        g,
        a[0],
        a[1],
        b[0],
        b[1],
        y0,
        y1,
        zone.color,
        active ? (parent ? 0.22 : 0.28) : parent ? 0.12 : 0.16,
        true,
        parent ? 8 : 9,
      )
      addZoneWallQuad(
        g,
        a[0],
        a[1],
        b[0],
        b[1],
        y0,
        y1,
        zone.color,
        active ? 0.1 : 0.055,
        false,
        12,
      )
    }

    const bottom = ring.map(([x, z]) => new THREE.Vector3(x, y0, z))
    bottom.push(bottom[0]!.clone())
    const top = ring.map(([x, z]) => new THREE.Vector3(x, y1, z))
    top.push(top[0]!.clone())

    const haloBot = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(bottom),
      new THREE.LineBasicMaterial({
        color: 0xffffff,
        depthTest: false,
        transparent: true,
        opacity: 0.5,
      }),
    )
    haloBot.renderOrder = 13
    g.add(haloBot)

    if (parent) {
      const dashed = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(bottom),
        new THREE.LineDashedMaterial({
          color: zone.color,
          dashSize: dash,
          gapSize: gap,
          depthTest: false,
          transparent: true,
          opacity: active ? 1 : 0.88,
        }),
      )
      dashed.computeLineDistances()
      dashed.renderOrder = 14
      g.add(dashed)
    } else {
      const ink = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(bottom),
        new THREE.LineBasicMaterial({
          color: zone.color,
          depthTest: false,
          transparent: true,
          opacity: active ? 1 : 0.9,
        }),
      )
      ink.renderOrder = 14
      g.add(ink)
    }

    const topRail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(top),
      new THREE.LineBasicMaterial({
        color: zone.color,
        depthTest: true,
        transparent: true,
        opacity: active ? 0.95 : 0.7,
      }),
    )
    topRail.renderOrder = 10
    g.add(topRail)

    const postR = Math.max(sizeHint * 0.004, 0.25)
    for (const [x, z] of ring) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(postR, postR, wallH, 6),
        new THREE.MeshBasicMaterial({
          color: zone.color,
          transparent: true,
          opacity: active ? 0.85 : 0.55,
          depthTest: true,
          depthWrite: false,
        }),
      )
      post.position.set(x, y0 + wallH * 0.5, z)
      post.renderOrder = 11
      g.add(post)
    }
  }

  if (draft && draft.length >= 1) {
    const draftY = y0 + 0.25
    const pts = draft.map(([x, z]) => new THREE.Vector3(x, draftY, z))
    if (draft.length >= 2) {
      g.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: 0xf8fafc,
            depthTest: false,
            transparent: true,
            opacity: 0.95,
          }),
        ),
      )
      for (let i = 0; i < draft.length - 1; i++) {
        const a = draft[i]!
        const b = draft[i + 1]!
        addZoneWallQuad(
          g,
          a[0],
          a[1],
          b[0],
          b[1],
          y0,
          y0 + baseH * 0.55,
          '#38bdf8',
          0.2,
          true,
          15,
        )
      }
    }
    const r = Math.max(sizeHint * 0.008, 0.35)
    for (const p of pts) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(r, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }),
      )
      dot.position.copy(p)
      dot.renderOrder = 16
      g.add(dot)
    }
  }

  return g
}

function buildOrthoDecal(texture: THREE.Texture, frame: PlanFrame): THREE.Group {
  const w = 2 * frame.halfX * frame.align.scale
  const d = 2 * frame.halfZ * frame.align.scale
  const geo = new THREE.PlaneGeometry(w, d)
  const { uvRect, align } = frame
  const du = Math.max(uvRect.u1 - uvRect.u0, 1) / 1000
  const dv = Math.max(uvRect.v1 - uvRect.v0, 1) / 1000
  // Crop texture to the anchored UV window (Three flipY: V=0 at bottom of image)
  let repX = du
  let repY = dv
  let offX = uvRect.u0 / 1000
  let offY = 1 - uvRect.v1 / 1000
  if (align.flipU) {
    repX = -du
    offX = uvRect.u1 / 1000
  }
  if (align.flipV) {
    repY = -dv
    offY = uvRect.v0 / 1000
  }
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.repeat.set(repX, repY)
  texture.offset.set(offX, offY)
  texture.needsUpdate = true
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.rotation.x = -Math.PI / 2
  // Center of the UV window (not full 500,500)
  const midU = (uvRect.u0 + uvRect.u1) / 2
  const midV = (uvRect.v0 + uvRect.v1) / 2
  const mid = uvToWorld(midU, midV, frame)
  const wrap = new THREE.Group()
  wrap.name = 'ortho-decal'
  wrap.position.set(mid.x, frame.groundY + 0.12, mid.z)
  wrap.rotation.y = (-frame.align.yawDeg * Math.PI) / 180
  wrap.add(mesh)
  return wrap
}

function fitOrbit(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  object: THREE.Object3D,
) {
  const box = new THREE.Box3().setFromObject(object)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const maxDim = Math.max(size.x, size.y, size.z, 0.001)

  const fov = (camera.fov * Math.PI) / 180
  const dist = Math.max(2, (maxDim * 0.72) / Math.tan(fov / 2))
  const dir = new THREE.Vector3(0.55, 1.05, 0.55).normalize()
  camera.position.copy(center).addScaledVector(dir, dist)
  camera.near = Math.max(0.05, dist / 400)
  camera.far = Math.max(2000, dist * 30)
  camera.updateProjectionMatrix()

  controls.target.copy(center)
  controls.minDistance = Math.max(0.01, dist * 0.02)
  controls.maxDistance = Math.max(5000, dist * 80)
  controls.update()

  return { box, size, center }
}

function makeFrame(
  size: THREE.Vector3,
  center: THREE.Vector3,
  groundY: number,
  orthoAspect: number,
  align: ZoneWorldAlign,
  footprints: VillaFootprint[],
): PlanFrame {
  const uvRect = resolveUvRect(align, footprints)
  const windowAspect = uvWindowAspect(uvRect, orthoAspect)
  const { halfX, halfZ } = fitOrthoHalfExtents(size.x, size.z, windowAspect, align.fit)
  return {
    cx: center.x,
    cz: center.z,
    halfX,
    halfZ,
    groundY,
    sizeX: size.x,
    sizeZ: size.z,
    uvRect,
    align,
  }
}

type SitePlan3DZoneViewProps = {
  modelUrl: string
  /** Survey ortho used for UV aspect + optional ground ghost */
  orthoUrl?: string | null
  projectId?: string
  label?: string
  className?: string
  /** Optional 2D-UV overlays (legacy / debug). Prefer worldZones for native 3D. */
  zones?: OrthoZoneLayer[]
  footprints?: VillaFootprint[]
  draftPoints?: Point2[]
  /**
   * Native 3D footprints in model XZ — separate from 2D ortho JSON.
   * When set (including []), UV zone overlays are not used.
   */
  worldZones?: ModelZoneLayer[]
  draftWorldPoints?: Point2[]
  /** Tap → model XZ [x,z] for 3D marking */
  onWorldClick?: (xz: Point2) => void
  /** Tap → model XZ for selection on Home 3D */
  onWorldTap?: (xz: Point2) => void
  /** Tap (no drag) → UV 0–1000 — only when not using worldZones */
  onMapTap?: (uv: Point2) => void
  onMapClick?: (uv: Point2) => void
  pickMode?: boolean
  /** Mark-zones editor: orbit/zoom stay on, no double-click unlock. */
  skipGate?: boolean
  moveMode?: boolean
  selectedIds?: string[]
  onWorldSelect?: (id: string | null, additive: boolean) => void
  onWorldTranslate?: (ids: string[], dx: number, dz: number) => void
  onWorldTranslateEnd?: () => void
  active?: boolean
  compact?: boolean
}

function hitWorldZone(zones: ModelZoneLayer[], pt: Point2): ModelZoneLayer | null {
  const ready = zones.filter((z) => z.ring.length >= 3)
  for (let i = ready.length - 1; i >= 0; i--) {
    const z = ready[i]!
    if (z.variant === 'parent') continue
    if (pointInRing(pt, z.ring)) return z
  }
  for (let i = ready.length - 1; i >= 0; i--) {
    const z = ready[i]!
    if (z.variant !== 'parent') continue
    if (pointInRing(pt, z.ring)) return z
  }
  return null
}

/**
 * Orbitable site GLB.
 * Native 3D marks use world XZ (model-footprints.json) — separate from 2D ortho UV.
 * Orbit/zoom require double-click activation; taps still work when idle.
 */
function SitePlan3DZoneViewInner({
  modelUrl,
  orthoUrl = null,
  projectId,
  label = '3D · Zones',
  className,
  zones = [],
  footprints = [],
  draftPoints,
  worldZones,
  draftWorldPoints,
  onWorldClick,
  onWorldTap,
  onMapTap,
  onMapClick,
  pickMode = false,
  moveMode = false,
  selectedIds = [],
  onWorldSelect,
  onWorldTranslate,
  onWorldTranslateEnd,
  active = true,
}: SitePlan3DZoneViewProps) {
  const { active: viewerActive } = useViewerInteraction()
  const viewerActiveRef = useRef(viewerActive)
  viewerActiveRef.current = viewerActive
  const useWorldZones = worldZones !== undefined
  const hostRef = useRef<HTMLDivElement>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const resetViewRef = useRef<(() => void) | null>(null)

  useViewerReset(() => resetViewRef.current?.())
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [progress, setProgress] = useState<number | null>(0)
  const [error, setError] = useState<string | null>(null)
  const [labels, setLabels] = useState<
    { id: string; text: string; x: number; y: number; color: string }[]
  >([])
  const [align, setAlign] = useState<ZoneWorldAlign>(() => loadZoneWorldAlign(projectId))
  const [alignOpen, setAlignOpen] = useState(false)
  const [showOrthoGhost, setShowOrthoGhost] = useState(false)
  const [orthoAspect, setOrthoAspect] = useState(2216 / 1593)

  const zonesRef = useRef(zones)
  zonesRef.current = zones
  const footprintsRef = useRef(footprints)
  footprintsRef.current = footprints
  const draftRef = useRef(draftPoints)
  draftRef.current = draftPoints
  const worldZonesRef = useRef(worldZones)
  worldZonesRef.current = worldZones
  const draftWorldRef = useRef(draftWorldPoints)
  draftWorldRef.current = draftWorldPoints
  const onWorldClickRef = useRef(onWorldClick)
  onWorldClickRef.current = onWorldClick
  const onWorldTapRef = useRef(onWorldTap)
  onWorldTapRef.current = onWorldTap
  const useWorldRef = useRef(useWorldZones)
  useWorldRef.current = useWorldZones
  const onMapTapRef = useRef(onMapTap)
  onMapTapRef.current = onMapTap
  const onMapClickRef = useRef(onMapClick)
  onMapClickRef.current = onMapClick
  const pickModeRef = useRef(pickMode)
  pickModeRef.current = pickMode
  const moveModeRef = useRef(moveMode)
  moveModeRef.current = moveMode
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds
  const onWorldSelectRef = useRef(onWorldSelect)
  onWorldSelectRef.current = onWorldSelect
  const onWorldTranslateRef = useRef(onWorldTranslate)
  onWorldTranslateRef.current = onWorldTranslate
  const onWorldTranslateEndRef = useRef(onWorldTranslateEnd)
  onWorldTranslateEndRef.current = onWorldTranslateEnd
  const activeRef = useRef(active)
  activeRef.current = active
  const alignRef = useRef(align)
  alignRef.current = align
  const orthoAspectRef = useRef(orthoAspect)
  orthoAspectRef.current = orthoAspect
  const showGhostRef = useRef(showOrthoGhost)
  showGhostRef.current = showOrthoGhost

  const frameRef = useRef<PlanFrame | null>(null)
  const modelMetaRef = useRef<{
    size: THREE.Vector3
    center: THREE.Vector3
    groundY: number
    wallH: number
  } | null>(null)
  const overlayRef = useRef<THREE.Group | null>(null)
  const decalRef = useRef<THREE.Group | null>(null)
  const orthoTexRef = useRef<THREE.Texture | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const syncOverlayRef = useRef<() => void>(() => {})
  const invalidateRef = useRef<() => void>(() => {})

  useEffect(() => {
    setAlign(loadZoneWorldAlign(projectId))
  }, [projectId])

  useEffect(() => {
    if (!orthoUrl) return
    let alive = true
    const img = new Image()
    img.onload = () => {
      if (!alive) return
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setOrthoAspect(img.naturalWidth / img.naturalHeight)
      }
    }
    img.src = orthoUrl
    return () => {
      alive = false
    }
  }, [orthoUrl])

  useEffect(() => {
    syncOverlayRef.current()
    invalidateRef.current()
  }, [
    zones,
    footprints,
    draftPoints,
    worldZones,
    draftWorldPoints,
    status,
    align,
    orthoAspect,
    showOrthoGhost,
  ])

  useEffect(() => {
    if (active) invalidateRef.current()
  }, [active])

  useEffect(() => {
    const host = hostRef.current
    if (!host || !modelUrl) return

    let cancelled = false
    let raf = 0
    let renderer: THREE.WebGLRenderer | null = null
    let controls: OrbitControls | null = null
    let root: THREE.Object3D | null = null
    let pmrem: THREE.PMREMGenerator | null = null
    let envRT: THREE.WebGLRenderTarget | null = null

    setStatus('loading')
    setError(null)
    setProgress(0)
    setLabels([])

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#e8edf2')
    sceneRef.current = scene

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 8000)
    camera.position.set(40, 55, 40)

    const w0 = Math.max(1, host.clientWidth)
    const h0 = Math.max(1, host.clientHeight)
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setSize(w0, h0, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.toneMappingExposure = 1.3
    host.appendChild(renderer.domElement)
    Object.assign(renderer.domElement.style, {
      width: '100%',
      height: '100%',
      display: 'block',
      touchAction: 'none',
      cursor: moveModeRef.current ? 'move' : pickModeRef.current ? 'crosshair' : 'grab',
    })

    pmrem = new THREE.PMREMGenerator(renderer)
    envRT = pmrem.fromScene(new RoomEnvironment(), 0.04)
    scene.environment = envRT.texture
    scene.environmentIntensity = 0.55

    scene.add(new THREE.AmbientLight(0xffffff, 0.55))
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd4d4d8, 0.65))
    const key = new THREE.DirectionalLight(0xffffff, 0.85)
    key.position.set(40, 80, 30)
    scene.add(key)

    controls = new OrbitControls(camera, renderer.domElement)
    controlsRef.current = controls
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.maxPolarAngle = Math.PI / 2.05
    const armed = viewerActiveRef.current
    controls.enablePan = armed
    controls.enableZoom = armed
    controls.enableRotate = armed
    controls.screenSpacePanning = true

    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const hit = new THREE.Vector3()
    const groundPlane = new THREE.Plane()

    let needsRender = true
    const invalidate = () => {
      needsRender = true
    }
    invalidateRef.current = invalidate
    controls.addEventListener('change', invalidate)

    const clearDecal = () => {
      if (decalRef.current) {
        scene.remove(decalRef.current)
        decalRef.current.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          m.geometry?.dispose()
          const mat = m.material
          if (mat) {
            const mats = Array.isArray(mat) ? mat : [mat]
            mats.forEach((x) => x?.dispose?.())
          }
        })
        decalRef.current = null
      }
    }

    const rebuildOverlays = () => {
      const meta = modelMetaRef.current
      if (!meta || cancelled) return
      const frame = makeFrame(
        meta.size,
        meta.center,
        meta.groundY,
        orthoAspectRef.current,
        alignRef.current,
        footprintsRef.current,
      )
      frameRef.current = frame
      groundPlane.setFromNormalAndCoplanarPoint(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, frame.groundY, 0),
      )

      if (overlayRef.current) {
        scene.remove(overlayRef.current)
        disposeOverlayGroup(overlayRef.current)
        overlayRef.current = null
      }

      if (useWorldRef.current) {
        const wz = worldZonesRef.current ?? []
        const draftW = draftWorldRef.current
        if (wz.length || (draftW && draftW.length)) {
          const group = buildWorldOverlayGroup(
            wz,
            meta.groundY,
            draftW,
            Math.max(meta.size.x, meta.size.z),
            meta.size.y,
          )
          overlayRef.current = group
          scene.add(group)
        }
      } else if (zonesRef.current.length || (draftRef.current && draftRef.current.length)) {
        const group = buildOverlayGroup(zonesRef.current, frame, draftRef.current)
        overlayRef.current = group
        scene.add(group)
      }

      clearDecal()
      if (showGhostRef.current && orthoTexRef.current) {
        const decal = buildOrthoDecal(orthoTexRef.current, frame)
        decalRef.current = decal
        scene.add(decal)
      }

      invalidate()
    }
    syncOverlayRef.current = rebuildOverlays

    const updateLabels = () => {
      if (!renderer || cancelled) return
      const w = renderer.domElement.clientWidth
      const h = renderer.domElement.clientHeight
      const next: typeof labels = []
      const groundY = modelMetaRef.current?.groundY ?? 0
      const labelY = groundY + (modelMetaRef.current?.wallH ?? 4) + 1.5

      if (useWorldRef.current) {
        for (const z of worldZonesRef.current ?? []) {
          if (!z.label) continue
          const at = z.labelAt ?? (z.ring.length ? z.ring[0]! : null)
          if (!at) continue
          const p = new THREE.Vector3(at[0], labelY, at[1])
          p.project(camera)
          if (p.z > 1) continue
          next.push({
            id: z.id,
            text: z.label,
            color: z.color,
            x: (p.x * 0.5 + 0.5) * w,
            y: (-p.y * 0.5 + 0.5) * h,
          })
        }
      } else {
        const frame = frameRef.current
        if (!frame) return
        for (const z of zonesRef.current) {
          if (!z.label || !z.labelAt) continue
          const p = uvToWorld(z.labelAt[0]!, z.labelAt[1]!, frame)
          p.y += 1.2
          p.project(camera)
          if (p.z > 1) continue
          next.push({
            id: z.id,
            text: z.label,
            color: z.color,
            x: (p.x * 0.5 + 0.5) * w,
            y: (-p.y * 0.5 + 0.5) * h,
          })
        }
      }
      const preferred = [
        ...(useWorldRef.current ? (worldZonesRef.current ?? []) : zonesRef.current)
          .filter((z) => z.active)
          .map((z) => z.id),
      ]
      setLabels(declutterViewerLabels(next, preferred))
    }

    const onResize = () => {
      if (!renderer) return
      const w = Math.max(1, host.clientWidth)
      const h = Math.max(1, host.clientHeight)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      invalidate()
    }

    let moved = false
    let zoneDrag = false
    let dragIds: string[] = []
    let lastXZ: Point2 | null = null
    let hitIdAtDown: string | null = null
    let additiveAtDown = false
    let downX = 0
    let downY = 0
    let lastPickTap = 0

    const xzFromEvent = (e: PointerEvent): Point2 | null => {
      if (!renderer) return null
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(ndc, camera)
      if (!raycaster.ray.intersectPlane(groundPlane, hit)) return null
      return [hit.x, hit.z]
    }

    const restoreControls = () => {
      if (!controls) return
      const armed = viewerActiveRef.current
      controls.enabled = true
      controls.enablePan = armed
      controls.enableZoom = armed
      controls.enableRotate = armed
    }

    const onPointerDown = (e: PointerEvent) => {
      moved = false
      zoneDrag = false
      dragIds = []
      lastXZ = null
      hitIdAtDown = null
      additiveAtDown = e.shiftKey || e.metaKey || e.ctrlKey
      downX = e.clientX
      downY = e.clientY
      if (renderer) {
        renderer.domElement.style.cursor = moveModeRef.current
          ? 'move'
          : pickModeRef.current
            ? 'crosshair'
            : 'grabbing'
      }
      if (!moveModeRef.current || !useWorldRef.current) return
      const xz = xzFromEvent(e)
      const hitZone = xz ? hitWorldZone(worldZonesRef.current ?? [], xz) : null
      hitIdAtDown = hitZone?.id ?? null
      lastXZ = xz
      if (!hitZone) return
      zoneDrag = true
      const current = selectedIdsRef.current
      if (additiveAtDown) {
        dragIds = current.includes(hitZone.id) ? current : [...current, hitZone.id]
      } else if (current.includes(hitZone.id)) {
        dragIds = current
      } else {
        dragIds = [hitZone.id]
        onWorldSelectRef.current?.(hitZone.id, false)
      }
      if (controls) controls.enabled = false
      try {
        renderer?.domElement.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      e.stopPropagation()
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!zoneDrag) {
        moved = true
        return
      }
      if (Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY) > 4) moved = true
      if (!moved) return
      const xz = xzFromEvent(e)
      if (!xz || !lastXZ) return
      const dx = xz[0] - lastXZ[0]
      const dz = xz[1] - lastXZ[1]
      lastXZ = xz
      if ((dx !== 0 || dz !== 0) && dragIds.length) {
        onWorldTranslateRef.current?.(dragIds, dx, dz)
      }
    }
    const onPointerUp = (e: PointerEvent) => {
      if (renderer) {
        renderer.domElement.style.cursor = moveModeRef.current
          ? 'move'
          : pickModeRef.current
            ? 'crosshair'
            : 'grab'
      }
      if (zoneDrag) {
        zoneDrag = false
        restoreControls()
        if (moved) onWorldTranslateEndRef.current?.()
        else if (hitIdAtDown) onWorldSelectRef.current?.(hitIdAtDown, additiveAtDown)
        return
      }
      if (moveModeRef.current) {
        if (!moved) onWorldSelectRef.current?.(null, false)
        return
      }
      if (moved || !renderer) return
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(ndc, camera)
      if (!raycaster.ray.intersectPlane(groundPlane, hit)) return

      if (pickModeRef.current) {
        const now = Date.now()
        if (now - lastPickTap < 320) {
          lastPickTap = 0
          return
        }
        lastPickTap = now
      }

      if (useWorldRef.current) {
        const handler = pickModeRef.current
          ? onWorldClickRef.current
          : onWorldTapRef.current
        if (!handler) return
        handler([hit.x, hit.z])
        return
      }

      if (!frameRef.current) return
      const handler = pickModeRef.current
        ? onMapClickRef.current
        : onMapTapRef.current
      if (!handler) return
      const uv = worldToUv(hit, frameRef.current)
      if (uv[0] < -80 || uv[0] > 1080 || uv[1] < -80 || uv[1] > 1080) return
      handler([
        Math.min(1000, Math.max(0, uv[0])),
        Math.min(1000, Math.max(0, uv[1])),
      ])
    }

    renderer.domElement.addEventListener('pointerdown', onPointerDown, true)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerup', onPointerUp)

    const tick = () => {
      if (cancelled || !renderer) return
      if (!activeRef.current) {
        raf = requestAnimationFrame(tick)
        return
      }
      const movedCtrl = controls?.update() ?? false
      if (needsRender || movedCtrl) {
        updateLabels()
        renderer.render(scene, camera)
        if (!movedCtrl) needsRender = false
      }
      raf = requestAnimationFrame(tick)
    }

    const ro = new ResizeObserver(() => onResize())
    ro.observe(host)

    ;(async () => {
      try {
        if (orthoUrl) {
          await new Promise<void>((resolve) => {
            const loader = new THREE.TextureLoader()
            loader.load(
              orthoUrl,
              (tex) => {
                if (cancelled) {
                  tex.dispose()
                  resolve()
                  return
                }
                tex.colorSpace = THREE.SRGBColorSpace
                tex.anisotropy = 4
                // Image Y-down → plane +Y; flip for ground
                tex.flipY = true
                orthoTexRef.current = tex
                resolve()
              },
              undefined,
              () => resolve(),
            )
          })
        }

        const buf = await getOrFetchModelBuffer(modelUrl, (pct) => {
          if (!cancelled) setProgress(pct)
        })
        if (cancelled) return

        await new Promise<void>((resolve, reject) => {
          createGltfLoader().parse(
            buf,
            '',
            (gltf) => {
              if (cancelled) {
                resolve()
                return
              }
              try {
                root = gltf.scene
                reorientSiteToYUp(root)
                root.traverse((obj) => {
                  const mesh = obj as THREE.Mesh
                  if (!mesh.isMesh || !mesh.material) return
                  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
                  for (const mat of mats) {
                    if (mat) {
                      mat.side = THREE.DoubleSide
                      mat.needsUpdate = true
                    }
                  }
                })

                scene.add(root)
                const { box, size, center } = fitOrbit(camera, controls!, root)
                resetViewRef.current = () => {
                  if (!root || !controls) return
                  fitOrbit(camera, controls, root)
                  invalidate()
                }
                const plan = Math.max(size.x, size.z)
                modelMetaRef.current = {
                  size: size.clone(),
                  center: center.clone(),
                  groundY: box.min.y + 0.2,
                  wallH: Math.min(28, Math.max(2.5, Math.max(plan * 0.045, size.y * 0.35))),
                }
                rebuildOverlays()
                onResize()
                setStatus('ready')
                raf = requestAnimationFrame(tick)
                resolve()
              } catch (err) {
                reject(err)
              }
            },
            (err) => reject(err),
          )
        })
      } catch (e) {
        if (!cancelled) {
          setStatus('error')
          setError(e instanceof Error ? e.message : 'Failed to load 3D model')
        }
      }
    })()

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      renderer?.domElement.removeEventListener('pointerdown', onPointerDown, true)
      renderer?.domElement.removeEventListener('pointermove', onPointerMove)
      renderer?.domElement.removeEventListener('pointerup', onPointerUp)
      controls?.dispose()
      controlsRef.current = null
      resetViewRef.current = null
      if (overlayRef.current) {
        scene.remove(overlayRef.current)
        disposeOverlayGroup(overlayRef.current)
        overlayRef.current = null
      }
      clearDecal()
      if (orthoTexRef.current) {
        orthoTexRef.current.dispose()
        orthoTexRef.current = null
      }
      if (root) {
        scene.remove(root)
        root.traverse((o) => {
          const m = o as THREE.Mesh
          if (m.isMesh) {
            m.geometry?.dispose()
            const mats = Array.isArray(m.material) ? m.material : [m.material]
            mats.forEach((mat) => mat?.dispose())
          }
        })
      }
      scene.environment = null
      envRT?.dispose()
      pmrem?.dispose()
      renderer?.dispose()
      if (renderer?.domElement.parentElement === host) host.removeChild(renderer.domElement)
      frameRef.current = null
      modelMetaRef.current = null
      sceneRef.current = null
    }
  }, [modelUrl, orthoUrl])

  useEffect(() => {
    const c = controlsRef.current
    if (!c) return
    c.enablePan = viewerActive
    c.enableZoom = viewerActive
    c.enableRotate = viewerActive
  }, [viewerActive])

  const patchAlign = (patch: Partial<ZoneWorldAlign>) => {
    const next = normalizeAlign({ ...align, ...patch })
    setAlign(next)
    if (projectId) saveZoneWorldAlign(projectId, next)
  }

  const alignSummary = useMemo(
    () =>
      `yaw ${align.yawDeg.toFixed(0)}° · ×${align.scale.toFixed(2)} · ${align.fit} · ${align.anchor}`,
    [align],
  )

  return (
    <div className={cn('relative h-full w-full overflow-hidden bg-[#e8edf2]', className)}>
      <div ref={hostRef} className="absolute inset-0" />
      {label ? (
        <div className="pointer-events-none absolute left-2 top-2 z-10 rounded bg-ink/75 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white">
          {label}
        </div>
      ) : null}
      {labels.map((l) => (
        <div
          key={l.id}
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded bg-slate-900/85 px-1.5 py-0.5 text-center text-[9px] font-bold text-white shadow"
          style={{ left: l.x, top: l.y, borderBottom: `2px solid ${l.color}` }}
        >
          {l.text}
        </div>
      ))}

      {status === 'ready' ? (
        <div className="absolute top-2 right-2 z-30 flex flex-col items-end gap-1.5">
          <button
            type="button"
            className="rounded-md bg-slate-900/80 px-2 py-1 text-[10px] font-bold text-white hover:bg-slate-900"
            onClick={() => setAlignOpen((o) => !o)}
          >
            Align zones
          </button>
          {alignOpen ? (
            <div className="w-[220px] rounded-lg border border-slate-200/80 bg-white/95 p-2.5 text-slate-800 shadow-lg backdrop-blur-sm">
              <p className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">
                Match ortho → model
              </p>
              <p className="mt-0.5 text-[9px] text-slate-400">{alignSummary}</p>

              <label className="mt-2 block text-[10px] font-semibold text-slate-600">
                Yaw {align.yawDeg.toFixed(0)}°
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={align.yawDeg}
                  onChange={(e) => patchAlign({ yawDeg: Number(e.target.value) })}
                  className="mt-0.5 w-full"
                />
              </label>
              <label className="mt-1.5 block text-[10px] font-semibold text-slate-600">
                Scale {align.scale.toFixed(2)}
                <input
                  type="range"
                  min={0.7}
                  max={1.35}
                  step={0.005}
                  value={align.scale}
                  onChange={(e) => patchAlign({ scale: Number(e.target.value) })}
                  className="mt-0.5 w-full"
                />
              </label>
              <label className="mt-1.5 block text-[10px] font-semibold text-slate-600">
                Nudge X {align.offsetX.toFixed(3)}
                <input
                  type="range"
                  min={-0.2}
                  max={0.2}
                  step={0.002}
                  value={align.offsetX}
                  onChange={(e) => patchAlign({ offsetX: Number(e.target.value) })}
                  className="mt-0.5 w-full"
                />
              </label>
              <label className="mt-1.5 block text-[10px] font-semibold text-slate-600">
                Nudge Z {align.offsetZ.toFixed(3)}
                <input
                  type="range"
                  min={-0.2}
                  max={0.2}
                  step={0.002}
                  value={align.offsetZ}
                  onChange={(e) => patchAlign({ offsetZ: Number(e.target.value) })}
                  className="mt-0.5 w-full"
                />
              </label>

              <p className="mt-2 text-[9px] font-bold tracking-wide text-slate-500 uppercase">
                Anchor UV
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                {(
                  [
                    ['content', 'All zones'],
                    ['villas', 'Villas'],
                    ['full', 'Full ortho'],
                  ] as const
                ).map(([id, text]) => (
                  <button
                    key={id}
                    type="button"
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[9px] font-bold',
                      align.anchor === id
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                    )}
                    onClick={() => patchAlign({ anchor: id, scale: 1, offsetX: 0, offsetZ: 0 })}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[9px] font-bold tracking-wide text-slate-500 uppercase">
                Fit
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                {(['contain', 'cover', 'stretch'] as const).map((fit) => (
                  <button
                    key={fit}
                    type="button"
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[9px] font-bold capitalize',
                      align.fit === fit
                        ? 'bg-sky-500 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                    )}
                    onClick={() => patchAlign({ fit })}
                  >
                    {fit}
                  </button>
                ))}
              </div>

              <div className="mt-2 flex flex-wrap gap-1">
                <button
                  type="button"
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[9px] font-bold',
                    showOrthoGhost
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                  )}
                  onClick={() => setShowOrthoGhost((v) => !v)}
                >
                  Ortho ghost
                </button>
                <button
                  type="button"
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[9px] font-bold',
                    align.flipV ? 'bg-violet-500 text-white' : 'bg-slate-100 text-slate-600',
                  )}
                  onClick={() => patchAlign({ flipV: !align.flipV })}
                >
                  Flip V
                </button>
                <button
                  type="button"
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[9px] font-bold',
                    align.flipU ? 'bg-violet-500 text-white' : 'bg-slate-100 text-slate-600',
                  )}
                  onClick={() => patchAlign({ flipU: !align.flipU })}
                >
                  Flip U
                </button>
              </div>

              <button
                type="button"
                className="mt-2 w-full rounded bg-slate-100 py-1 text-[10px] font-semibold text-slate-600 hover:bg-slate-200"
                onClick={() => {
                  const next = normalizeAlign({
                    ...DEFAULT_ZONE_WORLD_ALIGN,
                    fit: 'contain',
                    anchor: 'content',
                  })
                  setAlign(next)
                  if (projectId) saveZoneWorldAlign(projectId, next)
                }}
              >
                Reset align
              </button>
              <p className="mt-1.5 text-[9px] leading-snug text-slate-400">
                Use <span className="font-semibold text-slate-600">All zones</span> so North/South
                and villas share one scale. Avoid Stretch — it warps large parent outlines.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      {status === 'loading' ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[#e8edf2]/92 px-4 text-center">
          <p className="text-[11px] font-semibold text-ink">Loading 3D site…</p>
          <p className="text-[10px] text-muted">
            {progress == null ? 'Downloading model…' : `${progress}%`}
          </p>
        </div>
      ) : null}
      {status === 'error' ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-rose-50 px-4 text-center text-[11px] text-rose-800">
          {error ?? 'Could not load 3D model'}
        </div>
      ) : null}
      {status === 'ready' ? (
        <div className="pointer-events-none absolute bottom-2 right-2 z-10 rounded bg-white/85 px-1.5 py-0.5 text-[9px] text-slate-500">
          {!viewerActive
            ? 'Double-click to orbit · tap still works'
            : moveMode
              ? 'Tap select · Shift add · drag to move zones'
              : pickMode
              ? useWorldZones
                ? 'Orbit drag · tap places on 3D model (separate from 2D)'
                : 'Orbit drag · tap to place'
              : useWorldZones
                ? 'Orbit · pan · zoom · extruded 3D zone volumes'
                : 'Orbit · pan · scroll zoom · Align if needed'}
        </div>
      ) : null}
    </div>
  )
}

export function SitePlan3DZoneView(props: SitePlan3DZoneViewProps) {
  if (props.skipGate) {
    return <SitePlan3DZoneViewInner {...props} />
  }
  return (
    <ViewerInteractionGate label="3D site" className={cn('h-full min-h-0', props.className)}>
      <SitePlan3DZoneViewInner {...props} className="h-full min-h-0" />
    </ViewerInteractionGate>
  )
}
