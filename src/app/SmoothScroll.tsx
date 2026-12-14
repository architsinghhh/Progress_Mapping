import { useEffect, type ReactNode } from 'react'
import { ReactLenis, useLenis } from 'lenis/react'
import 'lenis/dist/lenis.css'
import { bindLenis } from '@/shared/lib/bodyScrollLock'

type SmoothScrollProps = {
  children: ReactNode
}

/** Nested / overlay scrollers Lenis must not hijack. */
function shouldPreventLenis(node: HTMLElement) {
  return Boolean(
    node.closest(
      [
        '[data-lenis-prevent]',
        '[data-lenis-prevent-wheel]',
        '[role="dialog"]',
        '.exec-summary',
        '.exec-summary__body',
        '.evidence-drawer',
        '.workspace-drawer-root',
        '.scrollbar-thin',
        '.pdf-viewer__frame',
        '.pdf-viewer__embed',
      ].join(', '),
    ),
  )
}

function LenisLifecycle() {
  const lenis = useLenis()
  useEffect(() => {
    bindLenis(lenis ?? null)
    return () => bindLenis(null)
  }, [lenis])
  return null
}

/** App-wide Lenis smooth scrolling (wheel). Nested panels and overlays keep native scroll. */
export function SmoothScroll({ children }: SmoothScrollProps) {
  return (
    <ReactLenis
      root
      options={{
        lerp: 0.09,
        smoothWheel: true,
        syncTouch: false,
        touchMultiplier: 1.4,
        wheelMultiplier: 0.95,
        allowNestedScroll: true,
        prevent: shouldPreventLenis,
      }}
    >
      <LenisLifecycle />
      {children}
    </ReactLenis>
  )
}
