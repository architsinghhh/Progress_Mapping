type FetchPublicAssetOptions = {
  /** Passed through to fetch (e.g. Range probe). */
  init?: RequestInit
  /** Attempts including the first try. */
  attempts?: number
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Fetch static `/Projects` and `/media` assets with short retries (QUIC / edge blips). */
export async function fetchPublicAsset(
  url: string,
  { init, attempts = 3 }: FetchPublicAssetOptions = {},
): Promise<Response> {
  let lastErr: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      const cache: RequestCache = i === 0 ? 'no-store' : 'default'
      const res = await fetch(url, { ...init, cache })
      if (res.ok || res.status === 206) return res
      lastErr = new Error(`HTTP ${res.status}`)
    } catch (e) {
      lastErr = e
    }
    if (i < attempts - 1) await sleep(400 * (i + 1))
  }
  throw lastErr instanceof Error ? lastErr : new Error('Failed to load asset')
}