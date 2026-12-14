import { ApiError } from '@/lib/http'
import { resourcesApi, type Resource } from '@/lib/resources-api'

/**
 * The Saved view has no endpoint of its own: `GET /resources` takes no
 * `bookmarkedBy` or `downloadedBy` filter, so the only per-viewer truth is the
 * pair of flags the server already resolves on every row (`viewerHasAccess`,
 * `viewerHasBookmarked`).
 *
 * That makes "Saved" a scan, not a query: walk the library by date and keep the
 * rows where either flag is on. The scan is bounded, and the bound is stated in
 * the UI rather than hidden, so a saved item outside the window is reported as
 * possibly missing instead of silently dropped.
 */

export const SAVED_PAGE_SIZE = 100
export const SAVED_MAX_PAGES = 5

export type SavedReason = 'bookmarked' | 'downloaded'

export interface SavedItem {
  resource: Resource
  reasons: SavedReason[]
}

export interface SavedScan {
  items: SavedItem[]
  /** Rows the scan actually looked at. */
  scanned: number
  /** Library size from the server, so the disclosure can be honest. */
  total: number
  /** True when the scan stopped before the library ran out. */
  truncated: boolean
  pages: number
}

/** A resource is saved when it is bookmarked, downloaded, or both. */
export function savedReasons(resource: Resource): SavedReason[] {
  const reasons: SavedReason[] = []
  if (resource.viewerHasBookmarked) reasons.push('bookmarked')
  if (resource.viewerHasAccess) reasons.push('downloaded')
  return reasons
}

export function isSaved(resource: Resource): boolean {
  return resource.viewerHasBookmarked || resource.viewerHasAccess
}

/** Bookmark wins the label when both are true: it is the quieter of the two acts. */
export function primaryReason(reasons: SavedReason[]): SavedReason | null {
  if (reasons.includes('bookmarked')) return 'bookmarked'
  if (reasons.includes('downloaded')) return 'downloaded'
  return null
}

export function toSavedItem(resource: Resource): SavedItem | null {
  const reasons = savedReasons(resource)
  return reasons.length ? { resource, reasons } : null
}

/**
 * Kept for sorting only: the most recent act first, bookmarks before downloads
 * at the same timestamp.
 */
export function savedAt(item: SavedItem): string {
  return item.resource.updatedAt || item.resource.createdAt
}

export function sortSaved(items: SavedItem[]): SavedItem[] {
  return [...items].sort((a, b) => savedAt(b).localeCompare(savedAt(a)))
}

export interface ScanDeps {
  list: typeof resourcesApi.list
  /** Called between pages so a slow library can be cancelled. */
  isCancelled?: () => boolean
}

/**
 * Walks `GET /resources` by date until the library is exhausted, the cap is
 * hit, or the scan is cancelled. Each page's flags are resolved by the server
 * for that page, so a row is judged on its own truth, never inferred.
 */
export async function scanSaved(deps: ScanDeps): Promise<SavedScan> {
  const found = new Map<string, SavedItem>()
  let scanned = 0
  let total = 0
  let pages = 0
  let truncated = false

  for (let page = 1; page <= SAVED_MAX_PAGES; page += 1) {
    if (deps.isCancelled?.()) break

    let response
    try {
      response = await deps.list({ sort: 'recent', page, limit: SAVED_PAGE_SIZE })
    } catch (error) {
      // Nothing scanned yet is a real failure; part of a scan is still useful.
      if (!scanned) throw error
      truncated = true
      break
    }

    pages = page
    total = response.meta?.total ?? total
    scanned += response.data.length

    for (const resource of response.data) {
      const item = toSavedItem(resource)
      if (item) found.set(resource.id, item)
    }

    const totalPages = response.meta?.totalPages ?? 0
    if (page >= totalPages || response.data.length === 0) break
    if (page === SAVED_MAX_PAGES) truncated = true
  }

  if (scanned < total) truncated = true

  return { items: sortSaved([...found.values()]), scanned, total, truncated, pages }
}

/** Human line for the disclosure under the list. */
export function scanNote(scan: SavedScan): string {
  const files = scan.items.length === 1 ? 'file' : 'files'
  if (!scan.truncated) {
    return `Scanned all ${scan.scanned.toLocaleString('en-GB')} files in the library · ${scan.items.length} ${files} saved`
  }
  return `Scanned the latest ${scan.scanned.toLocaleString('en-GB')} of ${scan.total.toLocaleString('en-GB')} files · ${scan.items.length} ${files} found`
}

/** 402/429/0 are the only failures worth distinguishing here. */
export function scanErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return error.message
    if (error.status === 429) return 'Too many requests. Wait a moment and try again.'
    if (error.status === 401) return 'Your session ended. Sign in again to load your saved files.'
  }
  return 'Your saved files could not be loaded. Try again.'
}
