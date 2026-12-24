import { X } from 'lucide-react'
import { UnitFactsCard } from '@/features/progress/UnitFactsCard'
import { useUnitFacts } from '@/features/progress/useUnitFacts'
import { useAppStore } from '@/store/appStore'

export function PpmUnitPopup() {
  const selectedFootprintId = useAppStore((s) => s.selectedFootprintId)
  const ppmPopupOpen = useAppStore((s) => s.ppmPopupOpen)
  const setPpmPopupOpen = useAppStore((s) => s.setPpmPopupOpen)
  const openUnitOnProgress = useAppStore((s) => s.openUnitOnProgress)
  const facts = useUnitFacts(selectedFootprintId, false)

  if (!ppmPopupOpen || !selectedFootprintId || !facts) return null

  return (
    <div
      className="absolute right-3 bottom-3 z-40 w-[min(calc(100%-1.5rem),320px)] rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur"
      data-ppm-unit-popup=""
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-[10px] font-bold tracking-wide text-slate-400 uppercase">
          Workbook milestones
        </p>
        <button
          type="button"
          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close zone popup"
          onClick={() => setPpmPopupOpen(false)}
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="max-h-[min(52vh,420px)] overflow-auto scrollbar-thin pr-0.5">
        <UnitFactsCard facts={facts} showDelta />
      </div>
      <button
        type="button"
        className="mt-2 w-full rounded-md bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-700"
        onClick={() => void openUnitOnProgress(selectedFootprintId)}
      >
        Open Construction Progress
      </button>
    </div>
  )
}
