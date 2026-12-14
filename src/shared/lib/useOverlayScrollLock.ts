import { useEffect } from 'react'
import { lockBodyScroll, unlockBodyScroll } from '@/shared/lib/bodyScrollLock'

/** Pause Lenis + page scroll while a modal/drawer is open so inner boxes can scroll natively. */
export function useOverlayScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    lockBodyScroll()
    return () => unlockBodyScroll()
  }, [active])
}
