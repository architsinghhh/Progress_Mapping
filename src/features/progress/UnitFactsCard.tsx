import type { UnitFacts } from '@/features/progress/unitFacts'
import { cn, formatProgressPct } from '@/shared/lib/utils'
import { StatusBadge } from '@/shared/ui/StatusBadge'

export function UnitFactsCard({
  facts,
  showDelta = false,
  compact = false,
}: {
  facts: UnitFacts
  showDelta?: boolean
  compact?: boolean
}) {
  return (
    <div className={cn('space-y-2 text-[12px] text-slate-600', compact && 'text-[11px]')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">
            {facts.kindLabel}
          </p>
          <strong className="text-sm text-slate-800">{facts.label}</strong>
          <p className="text-[11px] text-slate-500">{facts.section}</p>
        </div>
        <span className="font-display text-lg font-extrabold text-slate-900">
          {formatProgressPct(facts.pct)}
        </span>
      </div>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <span className="text-slate-500">Status</span>
        <span className="font-semibold text-slate-800">
          {facts.status}
          <span className="ml-1.5 inline-flex align-middle">
            <StatusBadge status={facts.scheduleStatus} compact />
          </span>
        </span>
        <span className="text-slate-500">%</span>
        <span className="font-semibold text-slate-800">{formatProgressPct(facts.pct)}</span>
        <span className="text-slate-500">Delay</span>
        <span className={cn('font-semibold', facts.delayed || facts.behind ? 'text-rose-700' : 'text-slate-800')}>
          {facts.delayLabel}
        </span>
      </div>
      {facts.remark ? (
        <p className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] leading-snug text-slate-700">
          {facts.remark}
        </p>
      ) : null}
      {showDelta ? (
        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
          <p className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">
            Then vs Now
          </p>
          <p className="mt-1 font-semibold text-slate-800">
            {facts.thenPct != null ? formatProgressPct(facts.thenPct) : '—'}
            <span className="mx-1 text-slate-400">→</span>
            {facts.nowPct != null ? formatProgressPct(facts.nowPct) : formatProgressPct(facts.pct)}
            {facts.deltaPct != null ? (
              <span className={cn('ml-1.5', facts.deltaPct < 0 ? 'text-rose-700' : 'text-emerald-700')}>
                {facts.deltaPct > 0 ? '+' : ''}
                {facts.deltaPct} pts
              </span>
            ) : null}
          </p>
          {facts.thenNote || facts.nowNote ? (
            <p className="mt-1 text-[11px] leading-snug text-slate-600">
              {facts.thenNote && facts.nowNote && facts.thenNote !== facts.nowNote
                ? `${facts.thenNote} → ${facts.nowNote}`
                : (facts.nowNote ?? facts.thenNote)}
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-slate-500">No workbook note change between these dates.</p>
          )}
        </div>
      ) : null}
      {facts.trail.length ? (
        <ol className="space-y-1.5 border-t border-slate-100 pt-2">
          {facts.trail.map((step) => (
            <li
              key={`${step.iso ?? step.label}`}
              className={cn(
                'rounded-md px-1.5 py-1 text-[11px] leading-snug',
                step.mark && 'bg-sky-50 ring-1 ring-sky-100',
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-slate-600">
                  {step.label}
                  {step.mark === 'then' ? ' · Then' : null}
                  {step.mark === 'now' ? ' · Now' : null}
                  {step.mark === 'both' ? ' · Then / Now' : null}
                </span>
                <span className="tabular-nums font-bold text-slate-800">
                  {step.pct != null ? formatProgressPct(step.pct) : '—'}
                </span>
              </div>
              {step.note ? <p className="text-slate-600">{step.note}</p> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  )
}
