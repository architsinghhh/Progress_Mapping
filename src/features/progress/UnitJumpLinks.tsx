import { useAppStore } from '@/store/appStore'

export function UnitJumpLinks({
  unitId,
  showProgress = false,
  showPpm = true,
}: {
  unitId: string
  showProgress?: boolean
  showPpm?: boolean
}) {
  const openUnitOnPpm = useAppStore((s) => s.openUnitOnPpm)
  const openUnitOnProgress = useAppStore((s) => s.openUnitOnProgress)

  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {showPpm ? (
        <>
          <button
            type="button"
            className="unit-jump-btn"
            onClick={() => openUnitOnPpm(unitId, 'ortho', { compareFromSurvey: true })}
          >
            View on ortho
          </button>
          <button
            type="button"
            className="unit-jump-btn"
            onClick={() => openUnitOnPpm(unitId, '3d')}
          >
            View in 3D
          </button>
        </>
      ) : null}
      {showProgress ? (
        <button
          type="button"
          className="layer-chip"
          onClick={() => void openUnitOnProgress(unitId)}
        >
          Floor-wise progress
        </button>
      ) : null}
    </div>
  )
}
