/**
 * Plan scale for PPM ortho measure.
 * Sage pixels are tied to the layout GeoJSON (CRS84) and converted to local metres.
 * Home 0–1000 UV is a stretch of the clipped PNG and is not used here.
 */

export type ImagePixel = { x: number; y: number }

type Affine6 = readonly [number, number, number, number, number, number]

export type OrthoGeoref = {
  projectId: string
  fileName: string
  width: number
  height: number
  /** Maps this ortho's pixels onto the calibrated December pixel frame. */
  toCalibrated: Affine6
}

const SAGE_DEC_FILE = '01-12-2026_TBSR_clipped_ortho_withoutbackground.png'
const SAGE_NOV_FILE = '02-11-2026_TBSR_Clipped_Orthomosaic_withoutbackground.png'

/** December Sage lon/lat → pixel. Mean corner residual ~4.4 px. */
const DEC_U = [354099.86726249324, 4544.42479245062, -25711426.380579703] as const
const DEC_V = [-7482.388388249804, -362757.9678320528, 8958485.497769402] as const

const IDENTITY: Affine6 = [1, 0, 0, 0, 1, 0]

/** November Sage pixels → December pixels (SIFT, ~0.6 px mean residual). */
const NOV_TO_DEC: Affine6 = [
  1.001438737252711, -0.000995746978132781, -4.034999485852997, 0.0008152478876461273,
  1.0009857780009, -2.81216530338203,
]

const GEOREFS: OrthoGeoref[] = [
  {
    projectId: 'prj_sage_repose',
    fileName: SAGE_DEC_FILE,
    width: 2216,
    height: 1593,
    toCalibrated: IDENTITY,
  },
  {
    projectId: 'prj_sage_repose',
    fileName: SAGE_NOV_FILE,
    width: 2220,
    height: 1593,
    toCalibrated: NOV_TO_DEC,
  },
]

function fileNameFromUrl(url: string): string {
  const path = url.split('?')[0] ?? url
  const raw = path.slice(path.lastIndexOf('/') + 1)
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

export function georefForOrthoUrl(
  projectId: string | undefined | null,
  url: string | null | undefined,
): OrthoGeoref | null {
  if (!projectId || !url) return null
  const name = fileNameFromUrl(url)
  return GEOREFS.find((g) => g.projectId === projectId && g.fileName === name) ?? null
}

export function georefMatchesImage(georef: OrthoGeoref, width: number, height: number): boolean {
  return georef.width === width && georef.height === height
}

function applyAffine(m: Affine6, x: number, y: number): ImagePixel {
  return {
    x: m[0] * x + m[1] * y + m[2],
    y: m[3] * x + m[4] * y + m[5],
  }
}

function calibratedPixel(georef: OrthoGeoref, pixel: ImagePixel): ImagePixel {
  return applyAffine(georef.toCalibrated, pixel.x, pixel.y)
}

function invertAffine(m: Affine6, x: number, y: number): ImagePixel {
  const det = m[0] * m[4] - m[1] * m[3]
  const dx = x - m[2]
  const dy = y - m[5]
  return {
    x: (m[4] * dx - m[1] * dy) / det,
    y: (-m[3] * dx + m[0] * dy) / det,
  }
}

/** This ortho's pixel → calibrated December pixel. */
export function pixelToCalibrated(georef: OrthoGeoref, pixel: ImagePixel): ImagePixel {
  return calibratedPixel(georef, pixel)
}

/** Calibrated December pixel → this ortho's pixel. */
export function calibratedToPixel(georef: OrthoGeoref, pixel: ImagePixel): ImagePixel {
  return invertAffine(georef.toCalibrated, pixel.x, pixel.y)
}

/** December Sage frame that Home UV 0–1000 was traced against. */
export const SAGE_CALIBRATED_SIZE = { width: 2216, height: 1593 } as const

/** Footprint UV 0–1000 → calibrated December pixels. */
export function footprintUvToCalibrated(u: number, v: number): ImagePixel {
  return {
    x: (u / 1000) * SAGE_CALIBRATED_SIZE.width,
    y: (v / 1000) * SAGE_CALIBRATED_SIZE.height,
  }
}

/** Inverse of the December lon/lat → pixel affine. */
function pixelToLonLat(pixel: ImagePixel): { lon: number; lat: number } {
  const u0 = DEC_U[0]
  const u1 = DEC_U[1]
  const u2 = DEC_U[2]
  const v0 = DEC_V[0]
  const v1 = DEC_V[1]
  const v2 = DEC_V[2]
  const det = u0 * v1 - u1 * v0
  const du = pixel.x - u2
  const dv = pixel.y - v2
  return {
    lon: (v1 * du - u1 * dv) / det,
    lat: (-v0 * du + u0 * dv) / det,
  }
}

function metresPerDegree(latDeg: number): { mLat: number; mLon: number } {
  const lat = (latDeg * Math.PI) / 180
  return {
    mLat: 111132.954 - 559.822 * Math.cos(2 * lat) + 1.175 * Math.cos(4 * lat),
    mLon: 111412.84 * Math.cos(lat) - 93.5 * Math.cos(3 * lat),
  }
}

export function pixelToLocalMetres(
  georef: OrthoGeoref,
  pixel: ImagePixel,
  origin: { lon: number; lat: number },
): { east: number; north: number } {
  const ll = pixelToLonLat(calibratedPixel(georef, pixel))
  const scale = metresPerDegree((ll.lat + origin.lat) / 2)
  return {
    east: (ll.lon - origin.lon) * scale.mLon,
    north: (ll.lat - origin.lat) * scale.mLat,
  }
}

function originFor(georef: OrthoGeoref, pixels: ImagePixel[]): { lon: number; lat: number } {
  let lon = 0
  let lat = 0
  for (const p of pixels) {
    const ll = pixelToLonLat(calibratedPixel(georef, p))
    lon += ll.lon
    lat += ll.lat
  }
  const n = Math.max(1, pixels.length)
  return { lon: lon / n, lat: lat / n }
}

export function segmentLengthM(georef: OrthoGeoref, a: ImagePixel, b: ImagePixel): number {
  const origin = originFor(georef, [a, b])
  const pa = pixelToLocalMetres(georef, a, origin)
  const pb = pixelToLocalMetres(georef, b, origin)
  return Math.hypot(pb.east - pa.east, pb.north - pa.north)
}

export function segmentLengthsM(georef: OrthoGeoref, points: ImagePixel[]): number[] {
  const lengths: number[] = []
  for (let i = 1; i < points.length; i++) {
    lengths.push(segmentLengthM(georef, points[i - 1]!, points[i]!))
  }
  return lengths
}

export function polylineLengthM(georef: OrthoGeoref, points: ImagePixel[]): number {
  return segmentLengthsM(georef, points).reduce((sum, n) => sum + n, 0)
}

/** Shoelace area in square metres. Needs at least 3 distinct corners. */
export function polygonAreaM2(georef: OrthoGeoref, points: ImagePixel[]): number | null {
  if (points.length < 3) return null
  const origin = originFor(georef, points)
  const ring = points.map((p) => pixelToLocalMetres(georef, p, origin))
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    sum += a.east * b.north - b.east * a.north
  }
  return Math.abs(sum) / 2
}

export function polygonPerimeterM(georef: OrthoGeoref, points: ImagePixel[]): number {
  if (points.length < 2) return 0
  let total = polylineLengthM(georef, points)
  if (points.length >= 3) {
    total += segmentLengthM(georef, points[points.length - 1]!, points[0]!)
  }
  return total
}

export function formatMetres(metres: number): string {
  if (!Number.isFinite(metres)) return '—'
  if (metres >= 1000) return `${(metres / 1000).toFixed(3)} km`
  return `${metres.toFixed(2)} m`
}

export function formatAreaM2(area: number): string {
  if (!Number.isFinite(area)) return '—'
  return `${area.toFixed(1)} m²`
}

/** Approximate ground sample at the image centre, for the readout. */
export function centreGsdM(georef: OrthoGeoref): number {
  const cx = georef.width / 2
  const cy = georef.height / 2
  const dx = segmentLengthM(georef, { x: cx, y: cy }, { x: cx + 1, y: cy })
  const dy = segmentLengthM(georef, { x: cx, y: cy }, { x: cx, y: cy + 1 })
  return (dx + dy) / 2
}
