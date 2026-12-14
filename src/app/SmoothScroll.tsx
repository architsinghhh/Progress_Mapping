import { useEffect, type ReactNode } from 'react'
import { ReactLenis, useLenis } from 'lenis/react'
import 'lenis/dist/lenis.css'
import { bindLenis } from '@/shared/lib/bodyScrollLock'

type SmoothScrollProps = {
  children: ReactNode
}

function LenisLifecycle() {
  const lenis = useLenis()
  useEffect(() => {
    bindLenis(lenis ?? null)
    return () => bindLenis(null)
  }, [lenis])
  return null
}

/** App-wide Lenis smooth scrolling (wheel). Touch stays native. */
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
      }}
    >
      <LenisLifecycle />
      {children}
    </ReactLenis>
  )
}
