import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/lib/http'
import type { Notification } from '@/lib/notifications-api'

const list = vi.fn<(query: { page: number; limit: number; unreadOnly: boolean }) => Promise<unknown>>()
const markRead = vi.fn<(id: string) => Promise<unknown>>()
const markAllRead = vi.fn<() => Promise<unknown>>()

vi.mock('@/lib/notifications-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/notifications-api')>()
  return {
    ...actual,
    notificationApi: {
      list: (query: { page: number; limit: number; unreadOnly: boolean }) => list(query),
      markRead: (id: string) => markRead(id),
      markAllRead: () => markAllRead(),
    },
  }
})

vi.mock('@/stores/socket', () => ({
  useSocketStore: () => ({
    notificationReconnects: 0,
    subscribeNotifications: () => () => undefined,
  }),
}))

import { useNotificationsStore } from '@/stores/notifications'

const row = (overrides: Partial<Notification> = {}): Notification => ({
  id: 'n-1',
  userId: 'u-1',
  type: 'DISCUSSION_COMMENT',
  title: 'New comment on your discussion',
  message: 'Someone commented on "Graphs"',
  referenceId: 'd-1',
  isRead: false,
  createdAt: '2026-11-09T08:00:00.000Z',
  ...overrides,
})

function page(rows: Notification[], total = rows.length, unreadOnly = false) {
  return { data: rows, meta: { page: 1, limit: 20, total, totalPages: total > 20 ? 2 : 1, unreadOnly } }
}

beforeEach(() => {
  localStorage.clear()
  // A session is a token: without one the store correctly refuses to ask.
  localStorage.setItem(
    'studenthub.token',
    `h.${Buffer.from(JSON.stringify({ sub: 'u-1' })).toString('base64url')}.s`,
  )
  setActivePinia(createPinia())
  list.mockReset()
  markRead.mockReset()
  markAllRead.mockReset()
})

describe('notifications store', () => {
  it('seeds the count from the server total, not from the rows on the page', async () => {
    list.mockImplementation(({ unreadOnly }: { unreadOnly?: boolean }) =>
      Promise.resolve(unreadOnly ? page([row()], 41, true) : page([row()], 41)),
    )
    const store = useNotificationsStore()
    await store.load()

    expect(store.items).toHaveLength(1)
    expect(store.unreadCount).toBe(41)
    expect(store.badge).toBe('41')
  })

  it('sends booleans, never 1/0, and always a page', async () => {
    list.mockResolvedValue(page([]))
    const store = useNotificationsStore()
    await store.load()
    const queries = list.mock.calls.map((call) => call[0] as { unreadOnly?: boolean; page: number })
    expect(queries).toHaveLength(2)
    expect(queries.every((q) => typeof q.unreadOnly === 'boolean' && q.page === 1)).toBe(true)
  })

  it('marks a row read optimistically and keeps it on success', async () => {
    list.mockImplementation(({ unreadOnly }: { unreadOnly?: boolean }) =>
      Promise.resolve(unreadOnly ? page([row()], 1, true) : page([row()])),
    )
    markRead.mockResolvedValue(undefined)
    const store = useNotificationsStore()
    await store.load()

    const pending = store.markRead('n-1')
    expect(store.items[0]?.isRead).toBe(true)
    expect(store.unreadCount).toBe(0)
    expect(store.unreadItems).toHaveLength(0)
    await expect(pending).resolves.toBe('ok')
  })

  it('puts the marker back when the read fails', async () => {
    list.mockImplementation(({ unreadOnly }: { unreadOnly?: boolean }) =>
      Promise.resolve(unreadOnly ? page([row()], 1, true) : page([row()])),
    )
    markRead.mockRejectedValue(new ApiError(500, 'boom'))
    const store = useNotificationsStore()
    await store.load()

    await expect(store.markRead('n-1')).resolves.toBe('failed')
    expect(store.items[0]?.isRead).toBe(false)
    expect(store.unreadCount).toBe(1)
    expect(store.unreadItems).toHaveLength(1)
  })

  it('drops a row the server says is gone (404) instead of reporting an error', async () => {
    list.mockImplementation(({ unreadOnly }: { unreadOnly?: boolean }) =>
      Promise.resolve(unreadOnly ? page([row()], 1, true) : page([row()])),
    )
    markRead.mockRejectedValue(new ApiError(404, 'Notification not found'))
    const store = useNotificationsStore()
    await store.load()

    await expect(store.markRead('n-1')).resolves.toBe('gone')
    expect(store.items).toHaveLength(0)
    expect(store.unreadCount).toBe(0)
  })

  it('reverts every marker when mark-all fails', async () => {
    list.mockImplementation(({ unreadOnly }: { unreadOnly?: boolean }) =>
      Promise.resolve(unreadOnly ? page([row()], 2, true) : page([row(), row({ id: 'n-2' })])),
    )
    markAllRead.mockRejectedValue(new ApiError(500, 'boom'))
    const store = useNotificationsStore()
    await store.load()

    await expect(store.markAllRead()).resolves.toBe(false)
    expect(store.items.every((entry) => !entry.isRead)).toBe(true)
    expect(store.unreadCount).toBe(2)
  })

  it('holds a socket row aside on page 2, then accepts it on return to the top', async () => {
    list.mockImplementation(({ unreadOnly }: { unreadOnly?: boolean }) =>
      Promise.resolve(unreadOnly ? page([row()], 1, true) : page([row()])),
    )
    const store = useNotificationsStore()
    await store.load()
    store.setViewingPage(2)

    store.receive(row({ id: 'n-live', title: 'Session in 1 hour', type: 'MENTORING_SESSION' }))
    expect(store.items.map((entry) => entry.id)).toEqual(['n-1'])
    expect(store.pending.map((entry) => entry.id)).toEqual(['n-live'])
    expect(store.unreadCount).toBe(2)

    store.acceptPending()
    expect(store.items.map((entry) => entry.id)).toEqual(['n-live', 'n-1'])
    expect(store.pending).toHaveLength(0)
  })

  it('puts a socket row straight on top when page 1 is open', async () => {
    list.mockImplementation(({ unreadOnly }: { unreadOnly?: boolean }) =>
      Promise.resolve(unreadOnly ? page([row()], 1, true) : page([row()])),
    )
    const store = useNotificationsStore()
    await store.load()

    store.receive(row({ id: 'n-live', createdAt: '2026-11-09T09:00:00.000Z' }))
    expect(store.items.map((entry) => entry.id)).toEqual(['n-live', 'n-1'])
    expect(store.unreadCount).toBe(2)
  })

  it('refuses a socket row for a different account', async () => {
    list.mockResolvedValue(page([]))
    const store = useNotificationsStore()
    await store.load()
    // The session's id comes from the token, which is the only durable record of
    // it after a reload (see userIdFromToken).
    store.receive(row({ id: 'n-own' }))
    expect(store.items.map((entry) => entry.id)).toEqual(['n-own'])

    expect(store.receive(row({ id: 'n-theirs', userId: 'someone-else' }))).toBeNull()
    expect(store.items.map((entry) => entry.id)).toEqual(['n-own'])
  })

  it('reports failure instead of pretending the list loaded', async () => {
    list.mockRejectedValue(new ApiError(0, 'The server could not be reached.'))
    const store = useNotificationsStore()
    await expect(store.load()).resolves.toBe(false)
    expect(store.failed).toBe(true)
    expect(store.failureMessage).toContain('could not be reached')
  })
})
