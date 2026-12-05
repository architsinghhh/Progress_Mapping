/** Human label for workbook as-of + when the app last fetched it. */
export function formatExcelFreshness(opts: {
  asOf?: string | null
  loadedAt?: string | null
  now?: number
}): string | null {
  const asOf = opts.asOf?.trim()
  const loadedAt = opts.loadedAt
  if (!asOf && !loadedAt) return null

  const asOfPart = asOf ? `As of ${asOf}` : 'From Excel'
  if (!loadedAt) return asOfPart

  const ago = formatLoadedAgo(loadedAt, opts.now ?? Date.now())
  return `${asOfPart} · ${ago}`
}

function formatLoadedAgo(iso: string, now: number): string {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return 'loaded'
  const sec = Math.max(0, Math.round((now - t) / 1000))
  if (sec < 45) return 'loaded just now'
  if (sec < 90) return 'loaded 1 min ago'
  const min = Math.round(sec / 60)
  if (min < 60) return `loaded ${min} min ago`
  const hr = Math.round(min / 60)
  if (hr < 36) return `loaded ${hr}h ago`
  const days = Math.round(hr / 24)
  return `loaded ${days}d ago`
}
