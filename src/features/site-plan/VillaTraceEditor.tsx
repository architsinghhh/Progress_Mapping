import { useEffect, useMemo, useState } from 'react'
import { X, Undo2, Trash2, Save, Square, Pentagon } from 'lucide-react'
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
  upsertModelFootprint,
  xzCentroid,
  type ModelFootprint,
  type ModelZoneLayer,
} from '@/features/site-plan/modelFootprints'

type DrawMode = 'box' | 'poly'
type ListMode = 'parent' | 'villa'
type TraceView = '2d' | '3d'

const CLOSE_RING_EPS = 36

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
  const [listMode, setListMode] = useState<ListMode>('parent')
  const [activeId, setActiveId] = useState<string>('')
  const [activeKind, setActiveKind] = useState<FootprintKind>('parent')
  const [draft, setDraft] = useState<Point2[]>([])
  const [mode, setMode] = useState<DrawMode>('poly')
  const [filter, setFilter] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [sectionFilter, setSectionFilter] = useState<string>('all')
  const [traceView, setTraceView] = useState<TraceView>('2d')
  const canMark3d = Boolean(modelUrl)
  const is3d = traceView === '3d' && canMark3d

  useEffect(() => {
    if (!open || !projectId) return
    let alive = true
    void Promise.all([loadVillaFootprints(projectId), loadModelFootprints(projectId)]).then(
      ([orthoFile, modelFile]) => {
        if (!alive) return
        setFootprints(orthoFile.villas)
        setModelZones(modelFile.zones)
        const firstParent = zones[0]?.id
        const firstVilla = excelVillas[0] ? villaRowKey(excelVillas[0]) : ''
        if (firstParent) {
          setListMode('parent')
          setActiveKind('parent')
          setActiveId(firstParent)
        } else if (firstVilla) {
          setListMode('villa')
          setActiveKind('villa')
          setActiveId(firstVilla)
        }
        setDraft([])
        setTraceView('2d')
        const op = orthoFile.villas.filter((f) => footprintKind(f) === 'parent').length
        const mp = modelFile.zones.filter((f) => modelFootprintKind(f) === 'parent').length
        setStatus(
          `2D ortho: ${orthoFile.villas.length} outline(s) · 3D model: ${modelFile.zones.length} outline(s) (${op}/${mp} parents) — stores are separate`,
        )
      },
    )
    return () => {
      alive = false
    }
  }, [open, projectId, excelVillas, zones])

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
        active: f.id === activeId,
        label: f.label ?? f.id,
        labelAt: f.labelAt ?? polygonCentroid(f.ring),
        variant: kind,
      }
    })
  }, [footprints, activeId])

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
        active: f.id === activeId,
        label: f.label ?? f.id,
        labelAt: f.labelAt ?? xzCentroid(f.ring),
        variant: kind,
      }
    })
  }, [modelZones, activeId])

  const selectParent = (zoneId: string) => {
    setListMode('parent')
    setActiveKind('parent')
    setActiveId(zoneId)
    setDraft([])
    const z = zones.find((x) => x.id === zoneId)
    setStatus(
      marked.has(zoneId)
        ? `${z?.name ?? zoneId} already marked on ${is3d ? '3D' : '2D'} — redraw to replace`
        : `${z?.name ?? zoneId}: draw on ${is3d ? '3D model' : '2D ortho'}`,
    )
  }

  const selectVilla = (villaId: string) => {
    setListMode('villa')
    setActiveKind('villa')
    setActiveId(villaId)
    setDraft([])
    setStatus(
      marked.has(villaId)
        ? `${villaId} already marked on ${is3d ? '3D' : '2D'} — redraw to replace`
        : `${villaId}: ${mode === 'box' ? 'click two opposite corners' : 'click corners'} on ${is3d ? '3D' : '2D'}`,
    )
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
    const next = upsertVillaFootprint(projectId, feature, footprints, orthoRef)
    setFootprints(next)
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
    const next = upsertModelFootprint(projectId, feature, modelZones, modelRef)
    setModelZones(next)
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

  const save = () => {
    if (!projectId) return
    if (is3d) {
      const file = saveModelFootprintsLocal(projectId, modelZones, modelRef)
      downloadModelFootprintsJson(file)
      void publishModelFootprints(file).then((ok) => {
        setStatus(
          ok
            ? 'Published 3D → zones/model-footprints.json (LAN clients: refresh). 2D file untouched.'
            : 'Downloaded model-footprints.json — put it in public/.../zones/ (dev publish API offline)',
        )
      })
      return
    }
    const file = saveVillaFootprintsLocal(projectId, footprints, orthoRef)
    downloadVillaFootprintsJson(file)
    void publishVillaFootprints(file).then((ok) => {
      setStatus(
        ok
          ? 'Published 2D → zones/villa-footprints.json (LAN clients: refresh). 3D file untouched.'
          : 'Downloaded villa-footprints.json — put it in public/.../zones/ (dev publish API offline)',
      )
    })
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-slate-950/95 text-white">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <p className="font-display text-sm font-bold">Mark zones & villas</p>
          <p className="text-[10px] text-white/55">
            2D and 3D are separate files · Save only writes the active view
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
                  setStatus('2D ortho marking · villa-footprints.json')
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
                  setStatus('3D model marking · taps stay on the mesh · model-footprints.json')
                }}
              >
                3D model
              </button>
            </div>
          ) : null}
          <button type="button" className="rounded-lg bg-white/10 p-2 hover:bg-white/20" onClick={onClose}>
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row">
        <aside className="flex w-full shrink-0 flex-col gap-2 overflow-hidden lg:w-72">
          <div className="flex gap-1">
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
                if (zones[0]) selectParent(zones[0].id)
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
                const id = excelVillas[0] ? villaRowKey(excelVillas[0]) : ''
                if (id) selectVilla(id)
              }}
            >
              Villas
            </button>
          </div>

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

          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={listMode === 'parent' ? 'Search zone…' : 'Search villa (N10…)'}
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
            {listMode === 'parent'
              ? `Parents · ${parentMarked}/${zones.length} marked`
              : `Villas · ${villaMarked}/${excelVillas.length} marked`}
          </p>

          <div className="scrollbar-thin min-h-0 flex-1 space-y-1 overflow-auto pr-0.5">
            {listMode === 'parent'
              ? parentList.map((z) => {
                  const isMarked = marked.has(z.id)
                  const active = z.id === activeId && activeKind === 'parent'
                  return (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => selectParent(z.id)}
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
                  const active = id === activeId && activeKind === 'villa'
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectVilla(id)}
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
            {listMode === 'parent' && !parentList.length ? (
              <p className="text-[11px] text-white/50">No zones in this project.</p>
            ) : null}
            {listMode === 'villa' && !villaList.length ? (
              <p className="text-[11px] text-white/50">No Excel villas for this filter.</p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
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
            {activeFp ? (
              <button
                type="button"
                className="col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-rose-500/80 px-2 py-2 text-[11px] font-semibold hover:bg-rose-500"
                onClick={() => {
                  if (!projectId || !activeId) return
                  if (is3d) {
                    const next = modelZones.filter((f) => f.id !== activeId)
                    saveModelFootprintsLocal(projectId, next, modelRef)
                    setModelZones(next)
                    setStatus(`Removed ${activeId} from 3D store`)
                    return
                  }
                  const next = footprints.filter((f) => f.id !== activeId)
                  saveVillaFootprintsLocal(projectId, next, orthoRef)
                  setFootprints(next)
                  setStatus(`Removed ${activeId} from 2D store`)
                }}
              >
                <Trash2 className="size-3.5" /> Remove outline
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2">
            <button
              type="button"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 text-sm font-bold text-white hover:bg-sky-400"
              onClick={save}
            >
              <Save className="size-3.5" /> Save {is3d ? '3D JSON' : '2D JSON'}
            </button>
            {status ? <p className="text-[10px] leading-snug text-emerald-300/90">{status}</p> : null}
          </div>
        </aside>

        <div className="relative min-h-[320px] min-w-0 flex-1 overflow-hidden rounded-xl border border-white/10">
          {is3d && modelUrl ? (
            <SitePlan3DZoneView
              modelUrl={modelUrl}
              orthoUrl={imageSrc}
              projectId={projectId}
              label={`Mark 3D · ${
                activeKind === 'parent'
                  ? (activeParent?.name ?? (activeId || 'pick parent'))
                  : (activeVilla?.wing ?? (activeId || 'pick villa'))
              }`}
              className="absolute inset-0"
              worldZones={worldOverlayZones}
              draftWorldPoints={draft}
              onWorldClick={onWorldClick}
              pickMode
            />
          ) : (
            <OrthoZoneMap
              imageSrc={imageSrc}
              label={`Mark · ${
                activeKind === 'parent'
                  ? (activeParent?.name ?? (activeId || 'pick parent'))
                  : (activeVilla?.wing ?? (activeId || 'pick villa'))
              }`}
              className="absolute inset-0"
              frame="contain"
              zones={overlayZones}
              draftPoints={draft}
              onMapClick={onMapClick}
              pickMode
            />
          )}
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-md bg-slate-950/75 px-2.5 py-1.5 text-[11px] font-semibold text-white/90">
            {is3d ? '3D' : '2D'} · {activeKind === 'parent' ? 'Parent' : 'Villa'} ·{' '}
            {activeKind === 'parent'
              ? (activeParent?.name ?? (activeId || '—'))
              : (activeVilla?.wing ?? (activeId || '—'))}{' '}
            · {mode} · {draft.length} pt
            {draft.length === 1 ? '' : 's'}
            {activeVilla ? ` · Excel ${activeVilla.actualPct}%` : ''}
          </div>
          {!is3d ? (
            <div className="pointer-events-none absolute top-3 right-3 z-20 rounded-md bg-slate-950/75 px-2.5 py-1.5 text-[10px] text-white/80">
              Scroll zoom · drag to pan · tap to place
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
