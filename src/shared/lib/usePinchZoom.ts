import { useEffect, useRef, type RefObject } from 'react'

type PinchHandlers = {
  /** When false, pinch is ignored (viewer not interactive). */
  enabled: () => boolean
  /**
   * Apply a multiplicative zoom around a client-space focal point.
   * `factor` > 1 zooms in.
   */
  onPinch: (info: { factor: number; clientX: number; clientY: number }) => void
  /** Called when a two-finger pinch begins (use to arm the viewer / stop pan). */
  onPinchStart?: () => void
  onPinchEnd?: () => void
}

function touchDist(a: Touch, b: Touch) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
}

/**
 * Two-finger pinch zoom via Touch Events (more reliable on phones than Pointer Events).
 * Pinch always works when `enabled()` — callers should arm the viewer in `onPinchStart`
 * so users don't need a separate double-tap first.
 */
export function usePinchZoom(
  hostRef: RefObject<HTMLElement | null>,
  handlers: PinchHandlers,
) {
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let pinching = false
    let startDistance = 0
    let lastFactor = 1

    const endPinch = () => {
      if (!pinching) return
      pinching = false
      startDistance = 0
      lastFactor = 1
      handlersRef.current.onPinchEnd?.()
    }

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length < 2) return
      if (!handlersRef.current.enabled()) return
      const a = e.touches[0]
      const b = e.touches[1]
      if (!a || !b) return
      pinching = true
      startDistance = touchDist(a, b) || 1
      lastFactor = 1
      handlersRef.current.onPinchStart?.()
      // Stop browser page-zoom / scroll while pinching the viewer.
      e.preventDefault()
    }

    const onTouchMove = (e: TouchEvent) => {
      if (!pinching || e.touches.length < 2) return
      if (!handlersRef.current.enabled()) return
      const a = e.touches[0]
      const b = e.touches[1]
      if (!a || !b) return
      e.preventDefault()
      const d = touchDist(a, b) || 1
      const totalFactor = d / startDistance
      const step = totalFactor / lastFactor
      lastFactor = totalFactor
      if (Math.abs(step - 1) < 0.003) return
      handlersRef.current.onPinch({
        factor: step,
        clientX: (a.clientX + b.clientX) / 2,
        clientY: (a.clientY + b.clientY) / 2,
      })
    }

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) endPinch()
    }

    host.addEventListener('touchstart', onTouchStart, { passive: false })
    host.addEventListener('touchmove', onTouchMove, { passive: false })
    host.addEventListener('touchend', onTouchEnd)
    host.addEventListener('touchcancel', onTouchEnd)

    return () => {
      host.removeEventListener('touchstart', onTouchStart)
      host.removeEventListener('touchmove', onTouchMove)
      host.removeEventListener('touchend', onTouchEnd)
      host.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [hostRef])
}
