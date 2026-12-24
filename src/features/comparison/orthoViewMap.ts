import type { ImagePixel } from '@/features/comparison/orthoGeoref'

export type Transform = { scale: number; tx: number; ty: number }
export type NaturalSize = { w: number; h: number }
export type ContainBox = { fit: number; offsetX: number; offsetY: number }

export function containBox(hostW: number, hostH: number, imgW: number, imgH: number): ContainBox {
  const fit = Math.min(hostW / imgW, hostH / imgH)
  return {
    fit,
    offsetX: (hostW - imgW * fit) / 2,
    offsetY: (hostH - imgH * fit) / 2,
  }
}

export function clientToPixel(
  clientX: number,
  clientY: number,
  host: HTMLElement,
  transform: Transform,
  image: NaturalSize,
): ImagePixel | null {
  const hostW = host.clientWidth
  const hostH = host.clientHeight
  if (hostW < 2 || hostH < 2) return null
  const rect = host.getBoundingClientRect()
  const box = containBox(hostW, hostH, image.w, image.h)
  const cx = hostW / 2
  const cy = hostH / 2
  const sx = ((clientX - rect.left) / rect.width) * hostW
  const sy = ((clientY - rect.top) / rect.height) * hostH
  const ux = cx + (sx - cx - transform.tx) / transform.scale
  const uy = cy + (sy - cy - transform.ty) / transform.scale
  const x = (ux - box.offsetX) / box.fit
  const y = (uy - box.offsetY) / box.fit
  if (x < -0.5 || y < -0.5 || x > image.w + 0.5 || y > image.h + 0.5) return null
  return {
    x: Math.min(image.w, Math.max(0, x)),
    y: Math.min(image.h, Math.max(0, y)),
  }
}

/** Zoom and pan so a zone bbox sits near the middle of the host. */
export function transformToFitPixels(
  pixels: ImagePixel[],
  hostW: number,
  hostH: number,
  image: NaturalSize,
  opts?: { pad?: number; minScale?: number; maxScale?: number },
): Transform {
  if (!pixels.length || hostW < 2 || hostH < 2 || image.w < 2 || image.h < 2) {
    return { scale: 1, tx: 0, ty: 0 }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of pixels) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  const pad = opts?.pad ?? 1.45
  const box = containBox(hostW, hostH, image.w, image.h)
  const bw = Math.max(8, (maxX - minX) * box.fit)
  const bh = Math.max(8, (maxY - minY) * box.fit)
  const scale = Math.min(
    opts?.maxScale ?? 10,
    Math.max(
      opts?.minScale ?? 1,
      Math.min((hostW * 0.7) / (bw * pad), (hostH * 0.7) / (bh * pad)),
    ),
  )
  const cx = hostW / 2
  const cy = hostH / 2
  const ux = box.offsetX + ((minX + maxX) / 2) * box.fit
  const uy = box.offsetY + ((minY + maxY) / 2) * box.fit
  return {
    scale,
    tx: -scale * (ux - cx),
    ty: -scale * (uy - cy),
  }
}

export function pixelToHost(
  pixel: ImagePixel,
  hostW: number,
  hostH: number,
  image: NaturalSize,
  transform: Transform,
): { x: number; y: number } {
  const box = containBox(hostW, hostH, image.w, image.h)
  const ux = box.offsetX + pixel.x * box.fit
  const uy = box.offsetY + pixel.y * box.fit
  const cx = hostW / 2
  const cy = hostH / 2
  return {
    x: cx + transform.tx + transform.scale * (ux - cx),
    y: cy + transform.ty + transform.scale * (uy - cy),
  }
}
