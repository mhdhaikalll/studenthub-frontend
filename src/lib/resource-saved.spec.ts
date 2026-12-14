import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/http'
import type { Resource, ResourceListQuery, ResourcePage } from '@/lib/resources-api'
import {
  isSaved,
  primaryReason,
  savedReasons,
  scanErrorMessage,
  scanNote,
  scanSaved,
  sortSaved,
  SAVED_MAX_PAGES,
  SAVED_PAGE_SIZE,
  type SavedItem,
} from '@/lib/resource-saved'

type ListFn = (query: ResourceListQuery) => Promise<ResourcePage>

const resource = (patch: Partial<Resource> = {}): Resource => ({
  id: 'r1',
  title: 'CSC584 notes',
  description: null,
  fileName: 'notes.pdf',
  fileType: 'pdf',
  fileSize: 2048,
  courseCode: 'CSC584',
  category: 'Lecture notes',
  tags: ['database'],
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  uploaderId: 'u1',
  uploader: { id: 'u1', fullName: 'Ali', avatarUrl: null },
  _count: { bookmarks: 1, downloads: 2 },
  downloadCost: 1,
  viewerHasAccess: false,
  viewerHasBookmarked: false,
  ...patch,
})

const page = (data: Resource[], patch: Partial<ResourcePage['meta']> = {}): ResourcePage => ({
  data,
  meta: { page: 1, limit: SAVED_PAGE_SIZE, total: data.length, totalPages: 1, personalized: false, ...patch },
})

describe('savedReasons', () => {
  it('needs a flag to be saved at all', () => {
    expect(savedReasons(resource())).toEqual([])
    expect(isSaved(resource())).toBe(false)
  })

  it('counts a bookmark and a download separately', () => {
    expect(savedReasons(resource({ viewerHasBookmarked: true }))).toEqual(['bookmarked'])
    expect(savedReasons(resource({ viewerHasAccess: true }))).toEqual(['downloaded'])
    expect(savedReasons(resource({ viewerHasAccess: true, viewerHasBookmarked: true }))).toEqual([
      'bookmarked',
      'downloaded',
    ])
  })

  it('labels a row that is both with its bookmark', () => {
    expect(primaryReason(['downloaded', 'bookmarked'])).toBe('bookmarked')
    expect(primaryReason(['downloaded'])).toBe('downloaded')
    expect(primaryReason([])).toBeNull()
  })
})

describe('scanSaved', () => {
  it('keeps only rows with a viewer flag and drops the rest', async () => {
    const list = vi.fn<ListFn>().mockResolvedValue(
      page([
        resource({ id: 'a', viewerHasBookmarked: true }),
        resource({ id: 'b' }),
        resource({ id: 'c', viewerHasAccess: true }),
      ]),
    )
    const scan = await scanSaved({ list })
    expect(scan.items.map((item) => item.resource.id).sort()).toEqual(['a', 'c'])
    expect(scan.truncated).toBe(false)
    expect(list).toHaveBeenCalledWith({ sort: 'recent', page: 1, limit: SAVED_PAGE_SIZE })
  })

  it('walks every page when the library is longer than one', async () => {
    const list = vi
      .fn<ListFn>()
      .mockResolvedValueOnce(page([resource({ id: 'a', viewerHasBookmarked: true })], { page: 1, totalPages: 2, total: 2 }))
      .mockResolvedValueOnce(page([resource({ id: 'b', viewerHasAccess: true })], { page: 2, totalPages: 2, total: 2 }))

    const scan = await scanSaved({ list })
    expect(list).toHaveBeenCalledTimes(2)
    expect(scan.items).toHaveLength(2)
    expect(scan.truncated).toBe(false)
  })

  it('never asks for the same row twice', async () => {
    const row = resource({ id: 'a', viewerHasBookmarked: true })
    const list = vi
      .fn<ListFn>()
      .mockResolvedValueOnce(page([row], { page: 1, totalPages: 3, total: 3 }))
      .mockResolvedValueOnce(page([row], { page: 2, totalPages: 3, total: 3 }))
      .mockResolvedValue(page([row], { page: 3, totalPages: 3, total: 3 }))

    const scan = await scanSaved({ list })
    expect(scan.items).toHaveLength(1)
  })

  it('stops at the cap and says so', async () => {
    const list = vi.fn<ListFn>(async ({ page: p }) =>
      page([resource({ id: `r${p}`, viewerHasBookmarked: true })], {
        page: p,
        totalPages: SAVED_MAX_PAGES + 3,
        total: 10_000,
      }),
    )

    const scan = await scanSaved({ list })
    expect(list).toHaveBeenCalledTimes(SAVED_MAX_PAGES)
    expect(scan.truncated).toBe(true)
    expect(scan.total).toBe(10_000)
  })

  it('keeps what it scanned when a later page fails', async () => {
    const list = vi
      .fn<ListFn>()
      .mockResolvedValueOnce(page([resource({ id: 'a', viewerHasBookmarked: true })], { totalPages: 2, total: 200 }))
      .mockRejectedValueOnce(new ApiError(0, 'offline'))

    const scan = await scanSaved({ list })
    expect(scan.items).toHaveLength(1)
    expect(scan.truncated).toBe(true)
  })

  it('throws when the first page fails, so the page can show one honest error', async () => {
    const list = vi.fn<ListFn>().mockRejectedValue(new ApiError(0, 'offline'))
    await expect(scanSaved({ list })).rejects.toBeInstanceOf(ApiError)
  })

  it('cancels between pages', async () => {
    let calls = 0
    const list = vi.fn<ListFn>(async () => {
      calls += 1
      return page([resource({ id: `r${calls}` })], { totalPages: 4, total: 4 })
    })
    const scan = await scanSaved({ list, isCancelled: () => calls >= 2 })
    expect(calls).toBe(2)
    expect(scan.items).toHaveLength(0)
  })
})

describe('sortSaved', () => {
  it('puts the most recently touched first', () => {
    const items: SavedItem[] = [
      { resource: resource({ id: 'old', updatedAt: '2026-10-01T00:00:00.000Z' }), reasons: ['bookmarked'] },
      { resource: resource({ id: 'new', updatedAt: '2026-11-05T00:00:00.000Z' }), reasons: ['downloaded'] },
    ]
    expect(sortSaved(items).map((item) => item.resource.id)).toEqual(['new', 'old'])
  })
})

describe('copy', () => {
  it('states the scan honestly in both cases', () => {
    expect(
      scanNote({ items: [{} as SavedItem, {} as SavedItem], scanned: 40, total: 40, truncated: false, pages: 1 }),
    ).toContain('Scanned all 40')
    expect(
      scanNote({ items: [{} as SavedItem], scanned: 500, total: 900, truncated: true, pages: 5 }),
    ).toContain('Scanned the latest 500 of 900')
  })

  it('separates the failures worth naming', () => {
    expect(scanErrorMessage(new ApiError(429, 'slow'))).toMatch(/Too many requests/)
    expect(scanErrorMessage(new ApiError(401, 'gone'))).toMatch(/session ended/)
    expect(scanErrorMessage(new Error('x'))).toMatch(/could not be loaded/)
  })
})
