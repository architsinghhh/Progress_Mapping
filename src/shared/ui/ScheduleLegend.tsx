import type { ScheduleStatus } from '@/entities/types'
import { cn, statusLabel } from '@/shared/lib/utils'

/** Legend order matches the standard: delay → on time → ahead → done → not started */
const ITEMS: ScheduleStatus[] = ['behind', 'on_track', 'ahead', 'completed', 'not_started']

/** Compact key for schedule colors. Pass onSelect to use the swatches as filters. */
export function ScheduleLegend({
  className,
  active,
  onSelect,
}: {
  className?: string
  active?: ScheduleStatus | null
  onSelect?: (id: ScheduleStatus) => void
}) {
  return (
    <div
      className={className ? `schedule-legend ${className}` : 'schedule-legend'}
      aria-label="Schedule color key"
      role={onSelect ? 'tablist' : undefined}
    >
      {ITEMS.map((id) => {
        const body = (
          <>
            <span className={`schedule-legend__swatch schedule-legend__swatch--${id}`} />
            {statusLabel(id)}
          </>
        )
        if (!onSelect) {
          return (
            <span key={id} className="schedule-legend__item">
              {body}
            </span>
          )
        }
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active === id}
            className={cn('schedule-legend__item', active === id && 'is-active')}
            onClick={() => onSelect(id)}
          >
            {body}
          </button>
        )
      })}
    </div>
  )
}
