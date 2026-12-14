/**
 * Name of the Workbox runtime cache that earlier builds filled with API responses.
 * The rule that wrote it is gone (vite.config.ts), but installed PWAs may still
 * hold entries, and those are per-user data.
 */
export const LEGACY_API_CACHE = 'studenthub-api'

/** Drops cached API responses. Safe to call anywhere; never throws. */
export async function clearApiCache(): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    await caches.delete(LEGACY_API_CACHE)
  } catch {
    // Storage can be unavailable (private mode, blocked by policy): nothing to clear.
  }
}
