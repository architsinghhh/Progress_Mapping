import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Undo2, Trash2, Save, Square, Pentagon, Move } from 'lucide-react'
import { OrthoZoneMap, type OrthoZoneLayer } from '@/features/site-plan/OrthoZoneMap'
import { SitePlan3DZoneView } from '@/features/site-plan/SitePlan3DZoneView'
import { useAppStore } from '@/store/appStore'
import { cn } from '@/shared/lib/utils'
import type { Point2 } from '@/features/site-plan/zoneFootprints'
import {
  PARENT_ZONE_COLORS,
  VILLA_COLORS,
  boxFromCorners,
  downloadVillaFootprintsJson,
  footprintKind,
  loadVillaFootprints,
  polygonCentroid,
  publishVillaFootprints,
  saveVillaFootprintsLocal,
  setFootprintVertex,
  translateFootprint,
  upsertVillaFootprint,
  villaRowKey,
  type FootprintKind,
  type VillaFootprint,
} from '@/features/site-plan/villaFootprints'
import {
  MODEL_PARENT_COLORS,
  MODEL_VILLA_COLORS,
  boxFromCornersXZ,
  downloadModelFootprintsJson,
  loadModelFootprints,
  modelFootprintKind,
  publishModelFootprints,
  saveModelFootprintsLocal,
  translateModelFootprint,
  upsertModelFootprint,
  xzCentroid,
  type ModelFootprint,
  type ModelZoneLayer,
} from '@/features/site-plan/modelFootprints'

type DrawMode = 'box' | 'poly'
type EditTool = 'draw' | 'move'
type ListMode = 'parent' | 'villa' | 'all'
type TraceView = '2d' | '3d'

const CLOSE_RING_EPS = 36
const UNDO_LIMIT = 60

type EditorSnapshot = {
  footprints: VillaFootprint[]
  modelZones: ModelFootprint[]
}

function cloneSnapshot(snap: EditorSnapshot): EditorSnapshot {
  return JSON.parse(JSON.stringify(snap)) as EditorSnapshot
}

function snapshotKey(snap: EditorSnapshot): string {
  return JSON.stringify(snap)
}

type VillaTraceEditorProps = {
  open: boolean
  onClose: () => void
  imageSrc: string
  orthoRef?: string
  /** Site GLB — enables separate 3D marking (model-footprints.json) */
  modelUrl?: string | null
  modelRef?: string
}

/**
 * Mark zones on 2D ortho OR 3D model — two separate JSON stores.
 * 2D → villa-footprints.json (ortho UV) · 3D → model-footprints.json (world XZ)
 */
export function VillaTraceEditor({
  open,
  onClose,
  imageSrc,
  orthoRef,
  modelUrl = null,
  modelRef,
}: VillaTraceEditorProps) {
  const projectId = useAppStore((s) => s.project?.id)
  const zones = useAppStore((s) => s.zones)
  const excelVillas = useAppStore((s) => s.excelVillas)
  const [footprints, setFootprints] = useState<VillaFootprint[]>([])
  const [modelZones, setModelZones] = useState<ModelFootprint[]>([])
  const [listMode, setListMode] = useState<ListMode>('all')
  const [activeId, setActiveId] = useState<string>('')
  const [activeKind, setActiveKind] = useState<FootprintKind>('villa')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [draft, setDraft] = useState<Point2[]>([])
  const [mode, setMode] = useState<DrawMode>('poly')
  const [tool, setTool] = useState<EditTool>('move')
  const [filter, setFilter] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [sectionFilter, setSectionFilter] = useState<string>('all')
  const [traceView, setTraceView] = useState<TraceView>('2d')
  const [closePrompt, setClosePrompt] = useState(false)
  const canMark3d = Boolean(modelUrl)
  const is3d = traceView === '3d' && canMark3d
  const moveTool = tool === 'move'
  const footprintsRef = useRef(footprints)
  footprintsRef.current = footprints
  const modelZonesRef = useRef(modelZones)
  modelZonesRef.current = modelZones
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds
  const draftRef = useRef(draft)
  draftRef.current = draft
  const historyRef = useRef<EditorSnapshot[]>([])
  const baselineRef = useRef<EditorSnapshot>({ footprints: [], modelZones: [] })
  const gestureRef = useRef(false)
  const is3dRef = useRef(is3d)
  is3dRef.current = is3d

  useEffect(() => {
    if (!open || !projectId) return
    let alive = true
    void Promise.all([loadVillaFootprints(projectId), loadModelFootprints(projectId)]).then(
      ([orthoFile, modelFile]) => {
        if (!alive) return
        setFootprints(orthoFile.villas)
        setModelZones(modelFile.zones)
        baselineRef.current = cloneSnapshot({
          footprints: orthoFile.villas,
          modelZones: modelFile.zones,
        })
        historyRef.current = []
        gestureRef.current = false
        setClosePrompt(false)
        setListMode('all')
        setTool('move')
        setActiveKind('villa')
        setActiveId('')
        setSelectedIds([])
        setDraft([])
        setTraceView('2d')
        const op = orthoFile.villas.filter((f) => footprintKind(f) === 'parent').length
        const mp = modelFile.zones.filter((f) => modelFootprintKind(f) === 'parent').length
        setStatus(
          `Move: tap a zone, Shift-tap to multi-select, drag to move. Drag white corners to reshape. Save writes JSON. 2D ${orthoFile.villas.length} · 3D ${modelFile.zones.length} (${op}/${mp} parents)`,
        )
      },
    )
    return () => {
      alive = false
    }
  }, [open, projectId])

  useEffect(() => {
    if (!canMark3d && traceView === '3d') setTraceView('2d')
  }, [canMark3d, traceView])

  const sections = useMemo(() => {
    const s = new Set(excelVillas.map((v) => v.section).filter(Boolean))
    return ['all', ...[...s].sort()]
  }, [excelVillas])

  const villaList = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return excelVillas.filter((v) => {
      if (sectionFilter !== 'all' && v.section !== sectionFilter) return false
      if (!q) return true
      return (
        v.wing.toLowerCase().includes(q) ||
        v.section.toLowerCase().includes(q) ||
        v.status.toLowerCase().includes(q)
      )
    })
  }, [excelVillas, filter, sectionFilter])

  const parentList = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return zones.filter((z) => {
      if (!q) return true
      return (
        z.name.toLowerCase().includes(q) ||
        z.code.toLowerCase().includes(q) ||
        z.id.toLowerCase().includes(q)
      )
    })
  }, [zones, filter])

  const activeList = is3d ? modelZones : footprints
  const outlineList = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return activeList.filter((f) => {
      if (!q) return true
      return (
        f.id.toLowerCase().includes(q) ||
        (f.label ?? '').toLowerCase().includes(q) ||
        (f.section ?? '').toLowerCase().includes(q)
      )
    })
  }, [activeList, filter])

  const marked = useMemo(() => new Set(activeList.map((f) => f.id)), [activeList])
  const parentMarked = useMemo(
    () =>
      activeList.filter((f) =>
        is3d ? modelFootprintKind(f as ModelFootprint) === 'parent' : footprintKind(f as VillaFootprint) === 'parent',
      ).length,
    [activeList, is3d],
  )
  const villaMarked = useMemo(
    () =>
      activeList.filter((f) =>
        is3d ? modelFootprintKind(f as ModelFootprint) === 'villa' : footprintKind(f as VillaFootprint) === 'villa',
      ).length,
    [activeList, is3d],
  )
  const activeFp = activeList.find((f) => f.id === activeId)
  const activeVilla = excelVillas.find((v) => villaRowKey(v) === activeId)
  const activeParent = zones.find((z) => z.id === activeId)
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const overlayZones: OrthoZoneLayer[] = useMemo(() => {
    let villaIdx = 0
    let parentIdx = 0
    return footprints.map((f) => {
      const kind = footprintKind(f)
      const color =
        kind === 'parent'
          ? (PARENT_ZONE_COLORS[parentIdx++ % PARENT_ZONE_COLORS.length] ?? '#f8fafc')
          : (VILLA_COLORS[villaIdx++ % VILLA_COLORS.length] ?? '#22d3ee')
      return {
        id: f.id,
        color,
        chunks: f.ring.length >= 3 ? [f.ring] : [],
        active: f.id === activeId || selectedSet.has(f.id),
        label: f.label ?? f.id,
        labelAt: f.labelAt ?? polygonCentroid(f.ring),
        variant: kind,
      }
    })
  }, [footprints, activeId, selectedSet])

  const worldOverlayZones: ModelZoneLayer[] = useMemo(() => {
    let villaIdx = 0
    let parentIdx = 0
    return modelZones.map((f) => {
      const kind = modelFootprintKind(f)
      const color =
        kind === 'parent'
          ? (MODEL_PARENT_COLORS[parentIdx++ % MODEL_PARENT_COLORS.length] ?? '#f8fafc')
          : (MODEL_VILLA_COLORS[villaIdx++ % MODEL_VILLA_COLORS.length] ?? '#22d3ee')
      return {
        id: f.id,
        color,
        ring: f.ring,
        active: f.id === activeId || selectedSet.has(f.id),
        label: f.label ?? f.id,
        labelAt: f.labelAt ?? xzCentroid(f.ring),
        variant: kind,
      }
    })
  }, [modelZones, activeId, selectedSet])

  const persist2d = (next: VillaFootprint[]) => {
    if (!projectId) return
    saveVillaFootprintsLocal(projectId, next, orthoRef)
  }

  const persist3d = (next: ModelFootprint[]) => {
    if (!projectId) return
    saveModelFootprintsLocal(projectId, next, modelRef)
  }

  const currentSnapshot = (): EditorSnapshot => ({
    footprints: footprintsRef.current,
    modelZones: modelZonesRef.current,
  })

  const pushHistory = () => {
    historyRef.current.push(cloneSnapshot(currentSnapshot()))
    if (historyRef.current.length > UNDO_LIMIT) historyRef.current.shift()
  }

  const beginGesture = () => {
    if (gestureRef.current) return
    pushHistory()
    gestureRef.current = true
  }

  const hasUnsavedChanges = () =>
    draftRef.current.length > 0 ||
    snapshotKey(currentSnapshot()) !== snapshotKey(baselineRef.current)

  const applySnapshot = (snap: EditorSnapshot) => {
    const next = cloneSnapshot(snap)
    footprintsRef.current = next.footprints
    modelZonesRef.current = next.modelZones
    setFootprints(next.footprints)
    setModelZones(next.modelZones)
    persist2d(next.footprints)
    persist3d(next.modelZones)
  }

  const undoLast = () => {
    if (draftRef.current.length) {
      setDraft((pts) => pts.slice(0, -1))
      setStatus('Undid last point')
      return
    }
    const prev = historyRef.current.pop()
    if (!prev) {
      setStatus('Nothing to undo')
      return
    }
    gestureRef.current = false
    applySnapshot(prev)
    setSelectedIds([])
    setActiveId('')
    setStatus('Undid last zone change · Ctrl+Z')
  }

  const requestClose = () => {
    if (!hasUnsavedChanges()) {
      onClose()
      return
    }
    setClosePrompt(true)
  }

  const discardAndClose = () => {
    applySnapshot(baselineRef.current)
    historyRef.current = []
    gestureRef.current = false
    setDraft([])
    setClosePrompt(false)
    onClose()
  }

  const applySelection = (id: string | null, additive: boolean) => {
    if (!id) {
      if (!additive) {
        setSelectedIds([])
        setActiveId('')
      }
      return
    }
    const fp = activeList.find((f) => f.id === id)
    setActiveId(id)
    if (fp) {
      const kind = is3d
        ? modelFootprintKind(fp as ModelFootprint)
        : footprintKind(fp as VillaFootprint)
      setActiveKind(kind)
    }
    setSelectedIds((prev) => {
      if (!additive) return [id]
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    })
    setStatus(
      additive
        ? `${id} · Shift-select more, then drag to move the group`
        : `${id} selected · drag to move · drag a corner to reshape · Delete removes it`,
    )
  }

  const selectParent = (zoneId: string, additive = false) => {
    setListMode('parent')
    setActiveKind('parent')
    setActiveId(zoneId)
    setDraft([])
    if (moveTool) {
      applySelection(zoneId, additive)
      return
    }
    setSelectedIds([zoneId])
    const z = zones.find((x) => x.id === zoneId)
    setStatus(
      marked.has(zoneId)
        ? `${z?.name ?? zoneId} already marked on ${is3d ? '3D' : '2D'} — redraw to replace`
        : `${z?.name ?? zoneId}: draw on ${is3d ? '3D model' : '2D ortho'}`,
    )
  }

  const selectVilla = (villaId: string, additive = false) => {
    setListMode('villa')
    setActiveKind('villa')
    setActiveId(villaId)
    setDraft([])
    if (moveTool) {
      applySelection(villaId, additive)
      return
    }
    setSelectedIds([villaId])
    setStatus(
      marked.has(villaId)
        ? `${villaId} already marked on ${is3d ? '3D' : '2D'} — redraw to replace`
        : `${villaId}: ${mode === 'box' ? 'click two opposite corners' : 'click corners'} on ${is3d ? '3D' : '2D'}`,
    )
  }

  const selectOutline = (id: string, additive = false) => {
    const fp = activeList.find((f) => f.id === id)
    if (fp) {
      setActiveKind(
        is3d ? modelFootprintKind(fp as ModelFootprint) : footprintKind(fp as VillaFootprint),
      )
    }
    setActiveId(id)
    setDraft([])
    applySelection(id, additive)
  }

  const commitOrthoRing = (ring: Point2[]) => {
    if (!projectId || !activeId || ring.length < 3) return
    const parentMatch =
      activeKind === 'villa'
        ? footprints.find(
            (f) =>
              footprintKind(f) === 'parent' &&
              (f.label?.toLowerCase().includes(activeVilla?.section.toLowerCase() ?? '___') ||
                f.section?.toLowerCase() === activeVilla?.section.toLowerCase()),
          )
        : undefined
    const feature: VillaFootprint = {
      id: activeId,
      kind: activeKind,
      label:
        activeKind === 'parent'
          ? (activeParent?.name ?? activeId)
          : activeVilla?.wing ?? activeId,
      section:
        activeKind === 'parent'
          ? (activeParent?.name ?? activeId)
          : activeVilla?.section,
      parentId: parentMatch?.id,
      ring,
      labelAt: polygonCentroid(ring),
    }
    pushHistory()
    const next = upsertVillaFootprint(projectId, feature, footprints, orthoRef)
    setFootprints(next)
    footprintsRef.current = next
    setSelectedIds([activeId])
    setDraft([])
    setStatus(`2D saved ${feature.label ?? activeId} · Save downloads villa-footprints.json`)
  }

  const commitModelRing = (ring: Point2[]) => {
    if (!projectId || !activeId || ring.length < 3) return
    const parentMatch =
      activeKind === 'villa'
        ? modelZones.find(
            (f) =>
              modelFootprintKind(f) === 'parent' &&
              (f.label?.toLowerCase().includes(activeVilla?.section.toLowerCase() ?? '___') ||
                f.section?.toLowerCase() === activeVilla?.section.toLowerCase()),
          )
        : undefined
    const feature: ModelFootprint = {
      id: activeId,
      kind: activeKind,
      label:
        activeKind === 'parent'
          ? (activeParent?.name ?? activeId)
          : activeVilla?.wing ?? activeId,
      section:
        activeKind === 'parent'
          ? (activeParent?.name ?? activeId)
          : activeVilla?.section,
      parentId: parentMatch?.id,
      ring,
      labelAt: xzCentroid(ring),
    }
    pushHistory()
    const next = upsertModelFootprint(projectId, feature, modelZones, modelRef)
    setModelZones(next)
    modelZonesRef.current = next
    setSelectedIds([activeId])
    setDraft([])
    setStatus(`3D saved ${feature.label ?? activeId} · Save downloads model-footprints.json`)
  }

  const onMapClick = (uv: Point2) => {
    if (!activeId) {
      setStatus('Pick a parent zone or villa from the list first')
      return
    }
    if (mode === 'box') {
      if (draft.length === 0) {
        setDraft([uv])
        setStatus(`${activeId}: click opposite corner`)
        return
      }
      commitOrthoRing(boxFromCorners(draft[0]!, uv))
      return
    }
    if (draft.length >= 3) {
      const [x0, y0] = draft[0]!
      const dx = uv[0] - x0
      const dy = uv[1] - y0
      if (dx * dx + dy * dy <= CLOSE_RING_EPS * CLOSE_RING_EPS) {
        commitOrthoRing(draft)
        return
      }
    }
    setDraft((pts) => [...pts, uv])
    setStatus(
      draft.length + 1 >= 3
        ? `${activeId}: ${draft.length + 1} pts · click first point again to finish`
        : `${activeId}: ${draft.length + 1} pts · keep clicking corners`,
    )
  }

  const onWorldClick = (xz: Point2) => {
    if (!activeId) {
      setStatus('Pick a parent zone or villa from the list first')
      return
    }
    if (mode === 'box') {
      if (draft.length === 0) {
        setDraft([xz])
        setStatus(`${activeId}: click opposite corner on the model`)
        return
      }
      commitModelRing(boxFromCornersXZ(draft[0]!, xz))
      return
    }
    if (draft.length >= 3) {
      const [x0, z0] = draft[0]!
      const dist = Math.hypot(xz[0] - x0, xz[1] - z0)
      let span = 0
      for (const p of draft) {
        span = Math.max(span, Math.hypot(p[0] - x0, p[1] - z0))
      }
      if (dist <= Math.max(1.2, span * 0.03)) {
        commitModelRing(draft)
        return
      }
    }
    setDraft((pts) => [...pts, xz])
    setStatus(
      draft.length + 1 >= 3
        ? `${activeId}: ${draft.length + 1} pts on 3D · click first point again to finish`
        : `${activeId}: ${draft.length + 1} pts on 3D · keep clicking`,
    )
  }

  const translateSelected2d = (ids: string[], du: number, dv: number) => {
    beginGesture()
    const set = new Set(ids)
    const next = footprintsRef.current.map((f) => (set.has(f.id) ? translateFootprint(f, du, dv) : f))
    footprintsRef.current = next
    setFootprints(next)
  }

  const translateSelected3d = (ids: string[], dx: number, dz: number) => {
    beginGesture()
    const set = new Set(ids)
    const next = modelZonesRef.current.map((f) =>
      set.has(f.id) ? translateModelFootprint(f, dx, dz) : f,
    )
    modelZonesRef.current = next
    setModelZones(next)
  }

  const finishMove = () => {
    gestureRef.current = false
    if (is3d) persist3d(modelZonesRef.current)
    else persist2d(footprintsRef.current)
    const n = selectedIdsRef.current.length
    setStatus(
      n > 1
        ? `Moved ${n} zones · Save writes ${is3d ? 'model-footprints.json' : 'villa-footprints.json'}`
        : `Moved ${selectedIdsRef.current[0] ?? 'zone'} · Save writes JSON`,
    )
  }

  const moveVertex2d = (id: string, index: number, uv: Point2) => {
    beginGesture()
    const next = footprintsRef.current.map((f) => (f.id === id ? setFootprintVertex(f, index, uv) : f))
    footprintsRef.current = next
    setFootprints(next)
  }

  const deleteSelected = () => {
    if (!projectId) return
    const ids = selectedIds.length ? selectedIds : activeId ? [activeId] : []
    if (!ids.length) {
      setStatus('Select a zone to delete')
      return
    }
    const drop = new Set(ids)
    pushHistory()
    if (is3d) {
      const next = modelZones.filter((f) => !drop.has(f.id))
      persist3d(next)
      setModelZones(next)
      modelZonesRef.current = next
    } else {
      const next = footprints.filter((f) => !drop.has(f.id))
      persist2d(next)
      setFootprints(next)
      footprintsRef.current = next
    }
    setSelectedIds([])
    setActiveId('')
    setDraft([])
    setStatus(`Deleted ${ids.length} outline${ids.length === 1 ? '' : 's'} · Save writes JSON`)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault()
        undoLast()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteSelected()
      }
      if (e.key === 'Escape') {
        if (closePrompt) {
          setClosePrompt(false)
          return
        }
        setSelectedIds([])
        setDraft([])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, selectedIds, activeId, footprints, modelZones, is3d, projectId, orthoRef, modelRef, closePrompt])

  const save = () => {
    if (!projectId) return
    if (is3d) {
      const file = saveModelFootprintsLocal(projectId, modelZones, modelRef)
      baselineRef.current = cloneSnapshot({
        footprints: baselineRef.current.footprints,
        modelZones,
      })
      downloadModelFootprintsJson(file)
      void publishModelFootprints(file).then((ok) => {
        setStatus(
          ok
            ? 'Published 3D → zones/model-footprints.json (LAN clients: refresh). 2D file untouched.'
            : 'Downloaded model-footprints.json — put it in public/.../zones/ (dev publish API offline)',
        )
      })
      return file
    }
    const file = saveVillaFootprintsLocal(projectId, footprints, orthoRef)
    baselineRef.current = cloneSnapshot({
      footprints,
      modelZones: baselineRef.current.modelZones,
    })
    downloadVillaFootprintsJson(file)
    void publishVillaFootprints(file).then((ok) => {
      setStatus(
        ok
          ? 'Published 2D → zones/villa-footprints.json (LAN clients: refresh). 3D file untouched.'
          : 'Downloaded villa-footprints.json — put it in public/.../zones/ (dev publish API offline)',
      )
    })
    return file
  }

  const saveAndClose = () => {
    save()
    setClosePrompt(false)
    onClose()
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-slate-950/95 text-white">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <p className="font-display text-sm font-bold">Mark zones & villas</p>
          <p className="text-[10px] text-white/55">
            Move, reshape, or delete outlines · Save writes the active JSON
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canMark3d ? (
            <div
              className="inline-flex rounded-lg border border-white/15 bg-white/5 p-0.5"
              role="group"
              aria-label="Mark on 2D or 3D"
            >
              <button
                type="button"
                className={cn(
                  'rounded-md px-2.5 py-1 text-[10px] font-bold',
                  traceView === '2d' ? 'bg-white text-slate-900' : 'text-white/70 hover:text-white',
                )}
                onClick={() => {
                  setTraceView('2d')
                  setDraft([])
                  setStatus('2D ortho · villa-footprints.json')
                }}
              >
                2D ortho
              </button>
              <button
                type="button"
                className={cn(
                  'rounded-md px-2.5 py-1 text-[10px] font-bold',
                  traceView === '3d' ? 'bg-white text-slate-900' : 'text-white/70 hover:text-white',
                )}
                onClick={() => {
                  setTraceView('3d')
                  setDraft([])
                  setStatus('3D model · model-footprints.json')
                }}
              >
                3D model
              </button>
            </div>
          ) : null}
          <button type="button" className="rounded-lg bg-white/10 p-2 hover:bg-white/20" onClick={requestClose}>
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row">
        <aside className="flex h-[46%] min-h-[220px] w-full shrink-0 flex-col gap-2 overflow-hidden lg:h-auto lg:min-h-0 lg:w-72">
          <div className="flex gap-1">
            <button
              type="button"
              className={cn(
                'inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-bold',
                moveTool ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 hover:bg-white/15',
              )}
              onClick={() => {
                setTool('move')
                setDraft([])
                setStatus('Move: tap a zone, Shift-tap to multi-select, drag to move')
              }}
            >
              <Move className="size-3.5" /> Move
            </button>
            <button
              type="button"
              className={cn(
                'inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-bold',
                !moveTool ? 'bg-white text-slate-900' : 'bg-white/10 hover:bg-white/15',
              )}
              onClick={() => {
                setTool('draw')
                setDraft([])
                setStatus('Draw: pick a list item, then click corners on the map')
              }}
            >
              Draw
            </button>
          </div>

          <div className="flex gap-1">
            <button
              type="button"
              className={cn(
                'inline-flex flex-1 items-center justify-center rounded-lg px-2 py-2 text-[11px] font-bold',
                listMode === 'all' ? 'bg-emerald-500/80 text-slate-950' : 'bg-white/10 hover:bg-white/15',
              )}
              onClick={() => {
                setListMode('all')
                setDraft([])
              }}
            >
              All outlines
            </button>
            <button
              type="button"
              className={cn(
                'inline-flex flex-1 items-center justify-center rounded-lg px-2 py-2 text-[11px] font-bold',
                listMode === 'parent' ? 'bg-amber-500 text-slate-950' : 'bg-white/10 hover:bg-white/15',
              )}
              onClick={() => {
                setListMode('parent')
                setActiveKind('parent')
                setDraft([])
              }}
            >
              Parent zones
            </button>
            <button
              type="button"
              className={cn(
                'inline-flex flex-1 items-center justify-center rounded-lg px-2 py-2 text-[11px] font-bold',
                listMode === 'villa' ? 'bg-sky-500 text-white' : 'bg-white/10 hover:bg-white/15',
              )}
              onClick={() => {
                setListMode('villa')
                setActiveKind('villa')
                setDraft([])
              }}
            >
              Villas
            </button>
          </div>

          {!moveTool ? (
            <div className="flex gap-1">
              <button
                type="button"
                className={cn(
                  'inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold',
                  mode === 'box' ? 'bg-white/20' : 'bg-white/5 hover:bg-white/10',
                )}
                onClick={() => {
                  setMode('box')
                  setDraft([])
                }}
              >
                <Square className="size-3.5" /> Box
              </button>
              <button
                type="button"
                className={cn(
                  'inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold',
                  mode === 'poly' ? 'bg-white/20' : 'bg-white/5 hover:bg-white/10',
                )}
                onClick={() => {
                  setMode('poly')
                  setDraft([])
                }}
              >
                <Pentagon className="size-3.5" /> Polygon
              </button>
            </div>
          ) : (
            <p className="hidden text-[10px] leading-snug text-white/50 lg:block">
              Tap a zone · Shift-tap to add · drag to move the selection · drag corners to reshape
            </p>
          )}

          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={
              listMode === 'all'
                ? 'Search outline (N10, Club House…)'
                : listMode === 'parent'
                  ? 'Search zone…'
                  : 'Search villa (N10…)'
            }
            className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-white placeholder:text-white/35"
          />

          {listMode === 'villa' ? (
            <div className="flex flex-wrap gap-1">
              {sections.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSectionFilter(s)}
                  className={cn(
                    'rounded-md px-2 py-0.5 text-[10px] font-semibold',
                    sectionFilter === s ? 'bg-white/20' : 'bg-white/5 text-white/60 hover:bg-white/10',
                  )}
                >
                  {s === 'all' ? 'All' : s}
                </button>
              ))}
            </div>
          ) : null}

          <p className="text-[10px] font-bold tracking-wide text-white/40 uppercase">
            {listMode === 'all'
              ? `Outlines · ${outlineList.length}/${activeList.length} · ${selectedIds.length} selected`
              : listMode === 'parent'
                ? `Parents · ${parentMarked}/${zones.length} marked`
                : `Villas · ${villaMarked}/${excelVillas.length} marked`}
          </p>

          <div className="scrollbar-thin min-h-[88px] flex-1 space-y-1 overflow-auto pr-0.5">
            {listMode === 'all'
              ? outlineList.map((f) => {
                  const kind = is3d
                    ? modelFootprintKind(f as ModelFootprint)
                    : footprintKind(f as VillaFootprint)
                  const active = selectedSet.has(f.id) || f.id === activeId
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={(e) => selectOutline(f.id, e.shiftKey || e.metaKey || e.ctrlKey)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs',
                        active
                          ? 'border-emerald-400/50 bg-emerald-500/20'
                          : 'border-transparent bg-white/5 hover:bg-white/10',
                      )}
                    >
                      <span className="size-2 shrink-0 rounded-full bg-emerald-400" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-white">{f.label ?? f.id}</span>
                        <span className="block truncate text-[10px] text-white/45">
                          {kind === 'parent' ? 'Parent' : 'Plot'} · {f.section ?? f.id}
                        </span>
                      </span>
                    </button>
                  )
                })
              : listMode === 'parent'
                ? parentList.map((z) => {
                    const isMarked = marked.has(z.id)
                    const active = selectedSet.has(z.id) || (z.id === activeId && activeKind === 'parent')
                    return (
                      <button
                        key={z.id}
                        type="button"
                        onClick={(e) => selectParent(z.id, e.shiftKey || e.metaKey || e.ctrlKey)}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs',
                          active
                            ? 'border-amber-400/50 bg-amber-500/20'
                            : 'border-transparent bg-white/5 hover:bg-white/10',
                        )}
                      >
                        <span
                          className={cn(
                            'size-2 shrink-0 rounded-full',
                            isMarked ? 'bg-emerald-400' : 'bg-white/25',
                          )}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold text-white">
                            {z.code} · {z.name}
                          </span>
                          <span className="block truncate text-[10px] text-white/45">
                            Parent zone · {z.overallProgress}%
                          </span>
                        </span>
                      </button>
                    )
                  })
                : villaList.map((v) => {
                    const id = villaRowKey(v)
                    const isMarked = marked.has(id)
                    const active = selectedSet.has(id) || (id === activeId && activeKind === 'villa')
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={(e) => selectVilla(id, e.shiftKey || e.metaKey || e.ctrlKey)}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs',
                          active
                            ? 'border-sky-400/50 bg-sky-500/20'
                            : 'border-transparent bg-white/5 hover:bg-white/10',
                        )}
                      >
                        <span
                          className={cn(
                            'size-2 shrink-0 rounded-full',
                            isMarked ? 'bg-emerald-400' : 'bg-white/25',
                          )}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold text-white">{v.wing}</span>
                          <span className="block truncate text-[10px] text-white/45">
                            {v.section} · {v.actualPct}% · {v.status || '—'}
                          </span>
                        </span>
                      </button>
                    )
                  })}
            {listMode === 'all' && !outlineList.length ? (
              <p className="text-[11px] text-white/50">No outlines match this filter.</p>
            ) : null}
            {listMode === 'parent' && !parentList.length ? (
              <p className="text-[11px] text-white/50">No zones in this project.</p>
            ) : null}
            {listMode === 'villa' && !villaList.length ? (
              <p className="text-[11px] text-white/50">No Excel villas for this filter.</p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {!moveTool ? (
              <>
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-white/10 px-2 py-2 text-[11px] font-semibold hover:bg-white/15"
                  onClick={() => setDraft((d) => d.slice(0, -1))}
                >
                  <Undo2 className="size-3.5" /> Undo pt
                </button>
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-white/10 px-2 py-2 text-[11px] font-semibold hover:bg-white/15"
                  onClick={() => setDraft([])}
                >
                  <Trash2 className="size-3.5" /> Clear draft
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-500/80 px-2 py-2 text-[11px] font-semibold hover:bg-rose-500 disabled:opacity-40"
              disabled={!selectedIds.length && !activeFp}
              onClick={deleteSelected}
            >
              <Trash2 className="size-3.5" /> Delete
              {selectedIds.length > 1 ? ` (${selectedIds.length})` : ''}
            </button>
            <button
              type="button"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-500 px-2 py-2 text-[11px] font-bold text-white hover:bg-sky-400"
              onClick={save}
            >
              <Save className="size-3.5" /> Save {is3d ? '3D' : '2D'}
            </button>
          </div>
          {status ? <p className="text-[10px] leading-snug text-emerald-300/90">{status}</p> : null}
        </aside>

        <div className="relative min-h-[240px] min-w-0 flex-1 overflow-hidden rounded-xl border border-white/10">
          {is3d && modelUrl ? (
            <SitePlan3DZoneView
              modelUrl={modelUrl}
              orthoUrl={imageSrc}
              projectId={projectId}
              label={`Mark 3D · ${selectedIds.length ? `${selectedIds.length} selected` : 'move or draw'}`}
              className="absolute inset-0"
              worldZones={worldOverlayZones}
              draftWorldPoints={draft}
              onWorldClick={moveTool ? undefined : onWorldClick}
              onWorldSelect={applySelection}
              onWorldTranslate={translateSelected3d}
              onWorldTranslateEnd={finishMove}
              selectedIds={selectedIds}
              pickMode={!moveTool}
              moveMode={moveTool}
              skipGate
            />
          ) : (
            <OrthoZoneMap
              imageSrc={imageSrc}
              label={`Mark · ${selectedIds.length ? `${selectedIds.length} selected` : moveTool ? 'move zones' : 'draw'}`}
              className="absolute inset-0"
              frame="contain"
              zones={overlayZones}
              draftPoints={draft}
              onMapClick={moveTool ? undefined : onMapClick}
              pickMode={!moveTool}
              moveMode={moveTool}
              skipGate
              selectedIds={selectedIds}
              onSelectZone={applySelection}
              onTranslateSelected={translateSelected2d}
              onTranslateEnd={finishMove}
              onVertexMove={moveVertex2d}
              onVertexEnd={finishMove}
            />
          )}
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-md bg-slate-950/75 px-2.5 py-1.5 text-[11px] font-semibold text-white/90">
            {is3d ? '3D' : '2D'} · {moveTool ? 'Move' : 'Draw'} ·{' '}
            {selectedIds.length
              ? `${selectedIds.length} selected`
              : activeKind === 'parent'
                ? (activeParent?.name ?? (activeId || '—'))
                : (activeVilla?.wing ?? (activeId || '—'))}{' '}
            {!moveTool ? `· ${mode} · ${draft.length} pt${draft.length === 1 ? '' : 's'}` : ''}
          </div>
          {!is3d ? (
            <div className="pointer-events-none absolute top-3 right-3 z-20 rounded-md bg-slate-950/75 px-2.5 py-1.5 text-[10px] text-white/80">
              {moveTool
                ? 'Scroll zoom · drag pan · tap select · Ctrl+Z undo'
                : 'Scroll zoom · drag to pan · tap to place'}
            </div>
          ) : null}
        </div>
      </div>

      {closePrompt ? (
        <div className="absolute inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="unsaved-zones-title"
            aria-describedby="unsaved-zones-copy"
            className="w-full max-w-md rounded-xl border border-white/15 bg-slate-900 p-4 shadow-2xl"
          >
            <p id="unsaved-zones-title" className="font-display text-sm font-bold text-white">
              Unsaved zone changes
            </p>
            <p id="unsaved-zones-copy" className="mt-2 text-[12px] leading-relaxed text-white/75">
              There are unsaved changes. If you close without saving, these changes will not be saved
              and your progress will be lost.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="rounded-lg bg-white/10 px-3 py-2 text-[11px] font-semibold hover:bg-white/15"
                onClick={() => setClosePrompt(false)}
              >
                Keep editing
              </button>
              <button
                type="button"
                className="rounded-lg bg-rose-500/90 px-3 py-2 text-[11px] font-semibold hover:bg-rose-500"
                onClick={discardAndClose}
              >
                Close without saving
              </button>
              <button
                type="button"
                className="rounded-lg bg-sky-500 px-3 py-2 text-[11px] font-bold text-white hover:bg-sky-400"
                onClick={saveAndClose}
              >
                Save and close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
