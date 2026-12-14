import { api } from '@/lib/client'

/**
 * Mirrors `src/notifications/*` on the backend one-to-one (08-notifications.md).
 * The item shape is the Prisma row as serialised: seven fields, nothing more.
 * The client never creates a notification and never recomputes one — it renders
 * `title`, `message` and `isRead` exactly as received.
 */

export type NotificationType =
  | 'DISCUSSION_COMMENT'
  | 'MENTORING_REQUEST'
  | 'MENTORING_DECISION'
  | 'MENTORING_SESSION'
  | 'MENTORING_CLOSED'
  | 'MENTORING_BADGE'
  | 'MENTORING_SUGGESTION'
  | 'MENTORING_REPORT'
  | 'REPORT'
  | 'WORKSPACE_INVITATION'
  | 'WORKSPACE_ACTIVITY'
  | 'DIRECT_MESSAGE'
  | 'PLANNER_REMINDER'
  | 'SYSTEM'
  | 'BADGE'

export interface Notification {
  id: string
  userId: string
  /**
   * Carried as a string on purpose: the backend enum can gain a member before
   * the client ships, and an unknown type must render as a plain row rather
   * than break the list. `type` narrows to `NotificationType` only through
   * `readType`.
   */
  type: string
  title: string
  message: string
  /** Nullable. When null the row is informational and links nowhere. */
  referenceId: string | null
  isRead: boolean
  createdAt: string
}

export interface NotificationPage {
  data: Notification[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

export interface ListNotificationsQuery {
  page?: number
  limit?: number
  /** Sent as the literal `true`/`false` — never `1`/`0` (08-notifications.md). */
  unreadOnly?: boolean
}

/** Copy bounds from `src/notifications/notifications.controller.ts`. */
export const NOTIFICATION_LIMITS = {
  pageSize: 20,
  maxPageSize: 100,
  /** The bell shows the five most recent, per 08-notifications.md. */
  bellSize: 5,
} as const

export const notificationApi = {
  list: (query: ListNotificationsQuery = {}): Promise<NotificationPage> =>
    api.get<NotificationPage>('/notifications', {
      page: query.page,
      limit: query.limit,
      unreadOnly: query.unreadOnly === true ? true : query.unreadOnly === false ? false : undefined,
    }),

  markRead: (id: string) => api.patch<void>(`/notifications/${id}/read`),

  markAllRead: () => api.patch<void>('/notifications/read-all'),
}

// ── Reading the type ──────────────────────────────────────────────────────

/**
 * Who a bearer token belongs to, read without verifying it — the server already
 * did. A JWT carries its subject in the payload; a reload has no other way to
 * know the session's id, and `/users/me` may not have answered yet.
 */
export function userIdFromToken(token: string | null): string | null {
  if (!token) return null
  const [, payload] = token.split('.')
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const claims = JSON.parse(
      typeof atob === 'function' ? atob(padded) : Buffer.from(padded, 'base64').toString('utf8'),
    ) as { sub?: unknown; userId?: unknown; id?: unknown }
    const id = claims.sub ?? claims.userId ?? claims.id
    return typeof id === 'string' ? id : null
  } catch {
    return null
  }
}

export type NotificationKind =
  | 'discussion'
  | 'mentoring'
  | 'group'
  | 'planner'
  | 'report'
  | 'message'
  | 'badge'
  | 'system'
  | 'other'

const KIND_OF: Record<NotificationType, NotificationKind> = {
  DISCUSSION_COMMENT: 'discussion',
  MENTORING_REQUEST: 'mentoring',
  MENTORING_DECISION: 'mentoring',
  MENTORING_SESSION: 'mentoring',
  MENTORING_CLOSED: 'mentoring',
  MENTORING_BADGE: 'mentoring',
  MENTORING_SUGGESTION: 'mentoring',
  MENTORING_REPORT: 'mentoring',
  REPORT: 'report',
  WORKSPACE_INVITATION: 'group',
  WORKSPACE_ACTIVITY: 'group',
  DIRECT_MESSAGE: 'message',
  PLANNER_REMINDER: 'planner',
  SYSTEM: 'system',
  BADGE: 'badge',
}

const KNOWN_TYPES = new Set<string>(Object.keys(KIND_OF))

export function readType(raw: string): NotificationType | null {
  return KNOWN_TYPES.has(raw) ? (raw as NotificationType) : null
}

/** The noun the row prints beside the time. An unknown type reads as a notice. */
export function kindOf(raw: string): NotificationKind {
  const type = readType(raw)
  return type ? KIND_OF[type] : 'other'
}

export const KIND_LABEL: Record<NotificationKind, string> = {
  discussion: 'Discussion',
  mentoring: 'Mentoring',
  group: 'Group',
  planner: 'Planner',
  report: 'Report',
  message: 'Message',
  badge: 'Badge',
  system: 'Notice',
  other: 'Notice',
}

export const KIND_ICON: Record<NotificationKind, string> = {
  discussion: 'i-lucide-messages-square',
  mentoring: 'i-lucide-heart-handshake',
  group: 'i-lucide-users',
  planner: 'i-lucide-calendar-check',
  report: 'i-lucide-shield-alert',
  message: 'i-lucide-mail',
  badge: 'i-lucide-award',
  system: 'i-lucide-info',
  other: 'i-lucide-bell',
}

// ── Where a row goes ──────────────────────────────────────────────────────

export interface Destination {
  /** Null when the row is informational: no route is claimed and none is linked. */
  to: string | null
  /** What opening it will do, printed in the row. Never a generic "click here". */
  label: string | null
}

/**
 * The deep-link table from 08-notifications.md, resolved against the viewer.
 *
 * Two entries are deliberately not links:
 *  - `DIRECT_MESSAGE` has no message surface in the product, so it renders as a
 *    notice instead of pointing back at the page it is already on.
 *  - `SYSTEM`, and any row with no `referenceId`, is informational only.
 *
 * `MENTORING_SESSION` carries two different references depending on the
 * producer (`session.id` from the expiry and reminder services, `space.id` from
 * the session service), so it resolves to the space list — the surface that
 * serves both — and never claims a specific session it cannot verify.
 */
export function destinationFor(
  row: Pick<Notification, 'type' | 'referenceId'>,
  viewer: { isAdmin: boolean },
): Destination {
  const type = readType(row.type)
  const ref = row.referenceId

  if (!type || !ref) return { to: null, label: null }

  switch (type) {
    case 'DISCUSSION_COMMENT':
      return { to: `/discussions/${ref}`, label: 'Opens the discussion' }
    case 'MENTORING_REQUEST':
    case 'MENTORING_DECISION':
    case 'MENTORING_SUGGESTION':
      return { to: `/mentoring/requests/${ref}`, label: 'Opens the request' }
    case 'MENTORING_SESSION':
    case 'MENTORING_CLOSED':
    case 'MENTORING_BADGE':
      return { to: '/mentoring/spaces', label: 'Opens your mentoring spaces' }
    case 'MENTORING_REPORT':
      return { to: '/reports?target=MENTORING', label: 'Opens your mentoring reports' }
    case 'WORKSPACE_INVITATION':
    case 'WORKSPACE_ACTIVITY':
      return { to: `/workspaces/${ref}`, label: 'Opens the group' }
    case 'PLANNER_REMINDER':
      return { to: `/planner/tasks/${ref}`, label: 'Opens the task' }
    case 'REPORT':
      // Filing notifies the admins with the queue; resolving notifies the
      // reporter with an outcome. Only the first has a page to open.
      return viewer.isAdmin
        ? { to: '/admin/reports', label: 'Opens the report queue' }
        : { to: null, label: null }
    case 'DIRECT_MESSAGE':
      return { to: null, label: null }
    case 'SYSTEM':
      return { to: null, label: null }
    case 'BADGE':
      // Discussion and resource badges; mentoring keeps MENTORING_BADGE above.
      return { to: '/profile?tab=badges', label: 'Opens your badges' }
    default:
      return { to: null, label: null }
  }
}

// ── Reading a page ────────────────────────────────────────────────────────

/** Drops rows the list cannot read (no id, no timestamp) rather than rendering blanks. */
export function readPage(raw: unknown): NotificationPage | null {
  if (!raw || typeof raw !== 'object') return null
  const page = raw as Partial<NotificationPage>
  if (!Array.isArray(page.data) || !page.meta || typeof page.meta !== 'object') return null

  const data = page.data.filter(
    (row): row is Notification =>
      Boolean(row) && typeof row.id === 'string' && typeof row.createdAt === 'string',
  )

  return {
    data,
    meta: {
      page: Number(page.meta.page) || 1,
      limit: Number(page.meta.limit) || NOTIFICATION_LIMITS.pageSize,
      total: Number(page.meta.total) || 0,
      totalPages: Number(page.meta.totalPages) || 0,
    },
  }
}

/** A socket row is only admitted if it is a row this list can render and own. */
export function readIncoming(raw: unknown, userId: string | null): Notification | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Partial<Notification>
  if (typeof row.id !== 'string' || typeof row.createdAt !== 'string') return null
  if (typeof row.title !== 'string' || typeof row.type !== 'string') return null
  // The namespace only carries this user's rows; a mismatch means a stale
  // connection from a previous session, and must not enter this list.
  if (userId && typeof row.userId === 'string' && row.userId !== userId) return null
  return {
    id: row.id,
    userId: typeof row.userId === 'string' ? row.userId : (userId ?? ''),
    type: row.type,
    title: row.title,
    message: typeof row.message === 'string' ? row.message : '',
    referenceId: typeof row.referenceId === 'string' ? row.referenceId : null,
    isRead: row.isRead === true,
    createdAt: row.createdAt,
  }
}

/**
 * The head of the list after a socket row: the new arrival first, then what was
 * already there in the order the server sent it. The server guarantees newest
 * first, so re-sorting by the client clock would let a row jump on a skew; the
 * arrival is simply first, deduped by id.
 */
export function prependNewest(current: Notification[], incoming: Notification[], limit: number): Notification[] {
  const seen = new Set<string>()
  const out: Notification[] = []
  for (const row of [...incoming, ...current]) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    out.push(row)
  }
  return out.slice(0, Math.max(limit, incoming.length))
}

/** Newest first, deduped by id. Used when a page is rebuilt, where order is not yet known. */
export function mergeNewestFirst(current: Notification[], incoming: Notification[], limit: number): Notification[] {
  const seen = new Set<string>()
  const out: Notification[] = []
  for (const row of [...incoming, ...current]) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    out.push(row)
  }
  out.sort((a, b) => {
    const delta = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    return delta !== 0 ? delta : a.id.localeCompare(b.id)
  })
  return out.slice(0, Math.max(limit, current.length))
}
