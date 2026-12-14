type Listener = (activeId: string | null) => void

let activeViewerId: string | null = null
const listeners = new Set<Listener>()

export function getActiveViewerId() {
  return activeViewerId
}

export function setActiveViewerId(id: string | null) {
  if (activeViewerId === id) return
  activeViewerId = id
  listeners.forEach((fn) => fn(activeViewerId))
}

export function subscribeActiveViewer(fn: Listener) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
