import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { ApiError } from '@/lib/http'
import {
  prependNewest,
  NOTIFICATION_LIMITS,
  notificationApi,
  readIncoming,
  readPage,
  userIdFromToken,
  type Notification,
} from '@/lib/notifications-api'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'
import { useSocketStore } from '@/stores/socket'

/**
 * 08-notifications.md §Store — only the state that must survive navigation lives
 * here: the first page, the unread count, and the socket's pending rows. Page 2+
 * belong to the page that asked for them.
 *
 * The unread count has no endpoint of its own, so it is seeded from a first page
 * filtered to `unreadOnly` and then moved by exactly two facts: a row the server
 * marked read, or a `notification:new` that has not been read yet.
 */
export const useNotificationsStore = defineStore('notifications', () => {
  const auth = useAuthStore()
  // The id a socket row must carry. `/users/me` is the one endpoint that tells
  // the client who the session belongs to; the login payload may not be replayed
  // after a reload, so the profile is the reliable source when it is loaded.
  const me = useMeStore()

  /** The first page, newest first. The bell and the centre both read this. */
  const items = ref<Notification[]>([])
  /** The centre's current page. Page 1 is `items`; the page owns any other. */
  const unreadCount = ref(0)
  /** The unread tab's first page. Rows read elsewhere drop out of it. */
  const unreadItems = ref<Notification[]>([])
  const loading = ref(false)
  const loaded = ref(false)
  const failed = ref(false)
  const failureMessage = ref('')

  /** Rows that arrived by socket while the visitor was on page 2+. */
  const pending = ref<Notification[]>([])

  /** Which page the centre last fetched, so a socket row knows whether to splice. */
  const viewingPage = ref(1)

  let inFlight: Promise<boolean> | null = null

  /**
   * Refetches this page and the count together. `unreadOnly` seeds the count
   * from the same server pass that fills the list (08 §Global bell), so the two
   * can never disagree by a request.
   */
  async function load(force = false): Promise<boolean> {
    if (inFlight) return inFlight
    if (!force && loaded.value) return true
    if (!auth.isAuthenticated) return false

    loading.value = true
    failed.value = false
    failureMessage.value = ''

    inFlight = (async () => {
      try {
        const [all, unread] = await Promise.all([
          notificationApi.list({ page: 1, limit: NOTIFICATION_LIMITS.pageSize, unreadOnly: false }),
          notificationApi.list({ page: 1, limit: NOTIFICATION_LIMITS.pageSize, unreadOnly: true }),
        ])

        const allPage = readPage(all)
        const unreadPage = readPage(unread)
        items.value = allPage?.data ?? []
        unreadItems.value = unreadPage?.data ?? []
        // The unread page is at most one page of rows; past that the count is a
        // floor, which the badge states as "20+" rather than pretending.
        unreadCount.value = unreadPage?.meta.total ?? 0
        pending.value = []
        loaded.value = true
        return true
      } catch (error) {
        failed.value = true
        failureMessage.value =
          error instanceof ApiError && error.message
            ? error.message
            : 'Your notifications could not be loaded. Check your connection and try again.'
        return false
      } finally {
        loading.value = false
        inFlight = null
      }
    })()

    return inFlight
  }

  /** Signs the store out without a request: the session is already gone. */
  function reset() {
    items.value = []
    unreadItems.value = []
    unreadCount.value = 0
    pending.value = []
    loaded.value = false
    loading.value = false
    failed.value = false
    failureMessage.value = ''
    viewingPage.value = 1
    inFlight = null
  }

  function patchRow(id: string, next: Partial<Notification>) {
    items.value = items.value.map((row) => (row.id === id ? { ...row, ...next } : row))
    unreadItems.value = unreadItems.value.map((row) => (row.id === id ? { ...row, ...next } : row))
    pending.value = pending.value.map((row) => (row.id === id ? { ...row, ...next } : row))
  }

  function dropRow(id: string) {
    items.value = items.value.filter((row) => row.id !== id)
    unreadItems.value = unreadItems.value.filter((row) => row.id !== id)
    pending.value = pending.value.filter((row) => row.id !== id)
  }

  /**
   * Optimistic read, reverted on failure. A 404 means the row is gone or was
   * never this viewer's (the server does not disclose which): the row is dropped
   * rather than reported as an error, per 08-notifications.md.
   */
  async function markRead(id: string): Promise<'ok' | 'gone' | 'failed'> {
    const existing = items.value.find((row) => row.id === id) ?? pending.value.find((row) => row.id === id)
    const wasUnread = existing ? !existing.isRead : false

    if (wasUnread) {
      patchRow(id, { isRead: true })
      unreadItems.value = unreadItems.value.filter((row) => row.id !== id)
      unreadCount.value = Math.max(0, unreadCount.value - 1)
    }

    try {
      await notificationApi.markRead(id)
      return 'ok'
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        if (wasUnread) unreadCount.value = Math.max(0, unreadCount.value - 1)
        dropRow(id)
        return 'gone'
      }
      if (wasUnread) {
        patchRow(id, { isRead: false })
        unreadCount.value += 1
        const row = items.value.find((entry) => entry.id === id)
        if (row) unreadItems.value = prependNewest(unreadItems.value, [row], NOTIFICATION_LIMITS.pageSize)
      }
      return 'failed'
    }
  }

  /** One request for every row. Markers clear at once and come back on failure. */
  async function markAllRead(): Promise<boolean> {
    const previousItems = items.value
    const previousUnread = unreadItems.value
    const previousPending = pending.value
    const previousCount = unreadCount.value

    items.value = items.value.map((row) => (row.isRead ? row : { ...row, isRead: true }))
    pending.value = pending.value.map((row) => (row.isRead ? row : { ...row, isRead: true }))
    unreadItems.value = []
    unreadCount.value = 0

    try {
      await notificationApi.markAllRead()
      return true
    } catch {
      items.value = previousItems
      unreadItems.value = previousUnread
      pending.value = previousPending
      unreadCount.value = previousCount
      return false
    }
  }

  /**
   * A row from `notification:new`. On page 1 it joins the list; deeper in the
   * list it is held aside so the pager never splices and the reader is offered
   * one pill to jump to the top (08 §Ordering).
   */
  function receive(raw: unknown) {
    const row = readIncoming(raw, null)
    if (!row) return null

    // A socket row belongs to this account or it belongs to no one here. The
    // namespace only carries this user's rows, but a connection that outlived
    // the previous sign-in can still hand one over; it must not enter the list.
    const selfId = me.profile?.id ?? auth.user?.id ?? userIdFromToken(auth.token)
    if (selfId && row.userId && row.userId !== selfId) return null

    if (items.value.some((existing) => existing.id === row.id)) return row

    if (viewingPage.value > 1) {
      pending.value = prependNewest(pending.value, [row], NOTIFICATION_LIMITS.maxPageSize)
    } else {
      items.value = prependNewest(items.value, [row], NOTIFICATION_LIMITS.pageSize)
    }
    if (!row.isRead) {
      unreadItems.value = prependNewest(unreadItems.value, [row], NOTIFICATION_LIMITS.pageSize)
      unreadCount.value += 1
    }
    return row
  }

  /** "3 new notifications": the reader accepts them by returning to page 1. */
  function acceptPending() {
    if (!pending.value.length) return
    items.value = prependNewest(items.value, pending.value, NOTIFICATION_LIMITS.pageSize)
    const unread = pending.value.filter((row) => !row.isRead)
    if (unread.length) unreadItems.value = prependNewest(unreadItems.value, unread, NOTIFICATION_LIMITS.pageSize)
    pending.value = []
  }

  function setViewingPage(page: number) {
    viewingPage.value = page
  }

  /**
   * The socket is subscribed for the whole session, not per page: the bell shows
   * the same rows, and a row that arrives while the visitor is on Home must still
   * reach the count. A resumed connection lost everything emitted while it was
   * down, so the first page is refetched instead of trusting the gap
   * (09-realtime.md §2).
   */
  const sockets = useSocketStore()

  watch(
    () => auth.token,
    (token) => {
      if (!token) return
      void load(true)
    },
    { immediate: true },
  )

  watch(
    () => sockets.notificationReconnects,
    (count, previous) => {
      if (count > previous && auth.isAuthenticated) void load(true)
    },
  )

  sockets.subscribeNotifications((raw) => {
    if (!auth.isAuthenticated) return
    receive(raw)
  })

  /** The badge figure: an empty string, so a zero is not a count worth showing. */
  const badge = computed(() => {
    if (unreadCount.value > 99) return '99+'
    return unreadCount.value ? String(unreadCount.value) : ''
  })

  const latest = computed(() => items.value.slice(0, NOTIFICATION_LIMITS.bellSize))

  return {
    items,
    unreadItems,
    unreadCount,
    badge,
    latest,
    pending,
    loading,
    loaded,
    failed,
    failureMessage,
    viewingPage,
    load,
    reset,
    markRead,
    markAllRead,
    receive,
    acceptPending,
    setViewingPage,
  }
})
