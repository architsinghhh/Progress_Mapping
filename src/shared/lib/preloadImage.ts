/** Shared browser image loads — avoids Then/Now double-fetch for aspect + <img>. */
const inflight = new Map<string, Promise<HTMLImageElement>>()
const aspectCache = new Map<string, number>()

export function getCachedImageAspect(src: string): number | null {
  return aspectCache.get(src) ?? null
}

export function preloadImage(src: string): Promise<HTMLImageElement> {
  const hit = inflight.get(src)
  if (hit) return hit

  const job = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        aspectCache.set(src, img.naturalWidth / img.naturalHeight)
      }
      resolve(img)
    }
    img.onerror = () => {
      inflight.delete(src)
      reject(new Error(`Failed to load image: ${src}`))
    }
    img.src = src
  })

  inflight.set(src, job)
  return job
}

/** Warm the HTTP + decode cache for Then/Now survey stills. */
export function preloadImages(urls: Array<string | null | undefined>) {
  for (const url of urls) {
    if (!url) continue
    void preloadImage(url).catch(() => {})
  }
}
