/** Ref-counted body scroll lock so nested overlays (menu, fullscreen) don’t strand overflow:hidden. */

let lockCount = 0
let savedOverflow = ''
let savedHtmlOverflow = ''

export function lockBodyScroll() {
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow
    savedHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
  }
  lockCount += 1
}

export function unlockBodyScroll() {
  if (lockCount === 0) return
  lockCount -= 1
  if (lockCount === 0) {
    document.body.style.overflow = savedOverflow
    document.documentElement.style.overflow = savedHtmlOverflow
    // If inline styles were already "hidden" when first locked, force clear.
    if (document.body.style.overflow === 'hidden') {
      document.body.style.removeProperty('overflow')
    }
    if (document.documentElement.style.overflow === 'hidden') {
      document.documentElement.style.removeProperty('overflow')
    }
  }
}

/** Emergency clear — use when leaving a flow that may have stranded a lock. */
export function forceUnlockBodyScroll() {
  lockCount = 0
  document.body.style.removeProperty('overflow')
  document.documentElement.style.removeProperty('overflow')
}
