export type ViewerLabel = {
  id: string
  text: string
  x: number
  y: number
  color: string
}

/** Drop labels that would paint on top of each other. Preferred ids stay visible. */
export function declutterViewerLabels(
  labels: ViewerLabel[],
  preferredIds: Iterable<string> = [],
): ViewerLabel[] {
  const preferred = new Set(preferredIds)
  const ordered = [...labels].sort((a, b) => {
    const rank = Number(preferred.has(b.id)) - Number(preferred.has(a.id))
    if (rank !== 0) return rank
    return b.text.length - a.text.length
  })

  const kept: ViewerLabel[] = []
  const boxes: { l: number; t: number; r: number; b: number }[] = []

  for (const label of ordered) {
    const width = Math.min(168, Math.max(28, label.text.length * 6.4 + 14))
    const height = 18
    const box = {
      l: label.x - width / 2,
      t: label.y - height / 2,
      r: label.x + width / 2,
      b: label.y + height / 2,
    }
    const hits = boxes.some(
      (other) => box.l < other.r + 3 && box.r > other.l - 3 && box.t < other.b + 3 && box.b > other.t - 3,
    )
    if (hits && !preferred.has(label.id)) continue
    boxes.push(box)
    kept.push(label)
  }

  return kept
}
