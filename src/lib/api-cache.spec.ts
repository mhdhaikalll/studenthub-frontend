import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearApiCache, LEGACY_API_CACHE } from './api-cache'

describe('clearApiCache', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('deletes the API runtime cache', async () => {
    const remove = vi.fn<CacheStorage['delete']>().mockResolvedValue(true)
    vi.stubGlobal('caches', { delete: remove })

    await clearApiCache()

    expect(remove).toHaveBeenCalledWith(LEGACY_API_CACHE)
  })

  it('does nothing when Cache Storage is unavailable', async () => {
    vi.stubGlobal('caches', undefined)
    await expect(clearApiCache()).resolves.toBeUndefined()
  })

  it('swallows storage errors', async () => {
    vi.stubGlobal('caches', { delete: vi.fn<CacheStorage['delete']>().mockRejectedValue(new Error('blocked')) })
    await expect(clearApiCache()).resolves.toBeUndefined()
  })
})
