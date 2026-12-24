import { pixelToHost, type NaturalSize, type Transform } from '@/features/comparison/orthoViewMap'
import type { PpmZoneShape } from '@/features/comparison/ppmZones'
import { SCHEDULE_COLORS, statusLabel } from '@/shared/lib/utils'
import type { ScheduleStatus } from '@/entities/types'

type HostPoint = { x: number; y: number }

const UNMATCHED_STROKE = '#64748b'

function hexToRgba(hex: string, alpha: number): string {
  const raw = hex.replace('#', '')
  const n = Number.parseInt(raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw, 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function ringPath(points: HostPoint[]): string {
  if (points.length < 2) return ''
  return `${points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')} Z`
}

export function PpmZoneOverlay({
  shapes,
  hostSize,
  image,
  transform,
  selectedId,
  clipPath,
}: {
  shapes: PpmZoneShape[]
  hostSize: { w: number; h: number }
  image: NaturalSize
  transform: Transform
  selectedId?: string | null
  clipPath?: string
}) {
  if (shapes.length === 0 || hostSize.w < 2 || hostSize.h < 2) return null

  return (
    <svg
      className="pointer-events-none absolute inset-0 z-[4] h-full w-full"
      aria-hidden
      data-ppm-zones=""
      style={clipPath ? { clipPath } : undefined}
    >
      {shapes.map((shape) => {
        const host = shape.pixels.map((p) => pixelToHost(p, hostSize.w, hostSize.h, image, transform))
        const d = ringPath(host)
        if (!d) return null
        const parent = shape.kind === 'parent'
        const active = shape.id === selectedId
        const color = shape.status ? SCHEDULE_COLORS[shape.status] : UNMATCHED_STROKE
        const cx = host.reduce((sum, p) => sum + p.x, 0) / host.length
        const cy = host.reduce((sum, p) => sum + p.y, 0) / host.length
        return (
          <g key={shape.id} data-ppm-zone-status={shape.status ?? 'unknown'}>
            <path
              d={d}
              fill={hexToRgba(color, active ? 0.32 : 0.16)}
              stroke={color}
              strokeWidth={active ? 2.4 : parent ? 1.8 : 1.2}
              strokeLinejoin="round"
            />
            {active ? (
              <text
                x={cx}
                y={shape.chip ? cy - 7 : cy}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-slate-900"
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  paintOrder: 'stroke',
                  stroke: '#fff',
                  strokeWidth: 3.5,
                }}
              >
                {shape.label}
              </text>
            ) : null}
            {active && shape.chip ? (
              <text
                x={cx}
                y={cy + 9}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-rose-700"
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  paintOrder: 'stroke',
                  stroke: '#fff',
                  strokeWidth: 3,
                }}
              >
                {shape.chip}
              </text>
            ) : null}
          </g>
        )
      })}
    </svg>
  )
}

export function PpmZoneNameChip({
  label,
  status,
  chip,
}: {
  label: string | null
  status?: ScheduleStatus | null
  chip?: string | null
}) {
  if (!label) return null
  const word = chip || (status ? statusLabel(status) : null)
  return (
    <div
      className="pointer-events-none absolute left-2 top-9 z-20 rounded-md bg-slate-900/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur"
      data-ppm-zone-name=""
    >
      {word ? `${label} · ${word}` : label}
    </div>
  )
}

export function PpmZoneStatusLegend() {
  const items: ScheduleStatus[] = ['behind', 'on_track', 'ahead', 'completed', 'not_started']
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-slate-600">
      {items.map((status) => (
        <span key={status} className="inline-flex items-center gap-1.5">
          <span
            className="inline-block size-2 rounded-sm"
            style={{ background: SCHEDULE_COLORS[status] }}
          />
          {statusLabel(status)}
        </span>
      ))}
    </div>
  )
}
