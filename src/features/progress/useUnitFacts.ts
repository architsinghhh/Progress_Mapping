import { useMemo } from 'react'
import { resolveUnitFacts, type UnitFacts } from '@/features/progress/unitFacts'
import { useAppStore } from '@/store/appStore'

export function useUnitFacts(
  unitId: string | null | undefined,
  useCompareDates = false,
): UnitFacts | null {
  const villas = useAppStore((s) => s.excelVillas)
  const packages = useAppStore((s) => s.excelPackages)
  const zones = useAppStore((s) => s.zones)
  const missions = useAppStore((s) => s.missions)
  const activeMissionIndex = useAppStore((s) => s.activeMissionIndex)
  const compareThenIndex = useAppStore((s) => s.compareThenIndex)
  const compareNowIndex = useAppStore((s) => s.compareNowIndex)

  return useMemo(() => {
    if (!unitId) return null
    return resolveUnitFacts({
      unitId,
      villas,
      packages,
      zones,
      missions,
      activeMissionIndex,
      compareThenIndex,
      compareNowIndex,
      useCompareDates,
    })
  }, [
    unitId,
    villas,
    packages,
    zones,
    missions,
    activeMissionIndex,
    compareThenIndex,
    compareNowIndex,
    useCompareDates,
  ])
}
