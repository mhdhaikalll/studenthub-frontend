import type { WorkspaceMessage } from '@/lib/workspaces-api'

/**
 * Pure helpers for the workspace chat (06-workspaces.md §Page 3, 09-realtime.md §4).
 * They exist so the invariants that matter stay testable: the cursor belongs to
 * the page the reader is extending, a broadcast replaces its optimistic row
 * instead of duplicating it, and the lane groups by speaker and campus day.
 */

export type DeliveryState = 'sending' | 'failed'

export interface ChatRow extends WorkspaceMessage {
  /** Present only while a message is in flight or failed; absent on server rows. */
  delivery?: DeliveryState
  /** Set on an optimistic row so the ack can replace it. */
  clientId?: string
}

/** Socket payloads are unknown JSON; anything that is not a message row is dropped. */
export function asMessage(raw: unknown): WorkspaceMessage | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Partial<WorkspaceMessage> & { sender?: Partial<WorkspaceMessage['sender']> }
  if (typeof row.id !== 'string' || !row.id) return null
  if (typeof row.content !== 'string') return null
  if (typeof row.createdAt !== 'string' || Number.isNaN(new Date(row.createdAt).getTime())) return null
  if (!row.sender || typeof row.sender.id !== 'string' || typeof row.sender.fullName !== 'string') return null
  return {
    id: row.id,
    content: row.content,
    createdAt: row.createdAt,
    updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : row.createdAt,
    sender: {
      id: row.sender.id,
      fullName: row.sender.fullName,
      avatarUrl: typeof row.sender.avatarUrl === 'string' ? row.sender.avatarUrl : null,
    },
  }
}

const stamp = (message: { createdAt: string; id: string }) => `${message.createdAt}|${message.id}`

/** Ascending, with the server's own `(createdAt, id)` tie-break so merged pages never reorder. */
export function sortMessages<T extends { createdAt: string; id: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (stamp(a) < stamp(b) ? -1 : stamp(a) > stamp(b) ? 1 : 0))
}

/**
 * Merges fetched or broadcast rows into the ones on screen. A real row replaces any
 * optimistic placeholder with the same `clientId` or the same `id`, and duplicates
 * are dropped, so a sender never sees a message twice.
 */
export function mergeMessages(current: ChatRow[], incoming: ChatRow[]): ChatRow[] {
  const byId = new Map<string, ChatRow>()
  const optimistic = new Map<string, string>()
  for (const row of current) {
    byId.set(row.id, row)
    if (row.clientId) optimistic.set(row.clientId, row.id)
  }
  for (const row of incoming) {
    if (row.clientId && optimistic.has(row.clientId)) {
      byId.delete(optimistic.get(row.clientId)!)
      optimistic.delete(row.clientId)
    }
    byId.set(row.id, row)
  }
  return sortMessages([...byId.values()])
}

/** True when the reader is close enough to the end that a new message may scroll into view. */
export function isAtBottom(el: { scrollHeight: number; scrollTop: number; clientHeight: number } | null): boolean {
  if (!el) return true
  return el.scrollHeight - el.scrollTop - el.clientHeight < 80
}

/** A new message starts a group when the speaker changed or five minutes passed. */
export const GROUP_WINDOW_MS = 5 * 60 * 1000

export function startsGroup(
  previous: { sender: { id: string }; createdAt: string } | undefined,
  current: { sender: { id: string }; createdAt: string },
): boolean {
  if (!previous) return true
  if (previous.sender.id !== current.sender.id) return true
  const gap = new Date(current.createdAt).getTime() - new Date(previous.createdAt).getTime()
  return !Number.isFinite(gap) || gap > GROUP_WINDOW_MS || gap < 0
}

/** Group breaks are per campus day, the day key the conversation is read in. */
export function campusDayKey(instant: string | Date): string {
  const date = typeof instant === 'string' ? new Date(instant) : instant
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

/** "Today" / "Yesterday" / a long campus date, from a campus day key. */
export function dayLabel(dayKey: string, now = new Date()): string {
  if (!dayKey) return 'Undated'
  const today = campusDayKey(now)
  const yesterday = campusDayKey(new Date(now.getTime() - 86_400_000))
  if (dayKey === today) return 'Today'
  if (dayKey === yesterday) return 'Yesterday'
  const [year, month, day] = dayKey.split('-').map(Number)
  if (!year || !month || !day) return dayKey
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(year === Number(today.slice(0, 4)) ? {} : { year: 'numeric' }),
  }).format(Date.UTC(year, month - 1, day, 4))
}

/** The time a message was sent, in campus time. */
const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export function campusClock(instant: string): string {
  const date = new Date(instant)
  return Number.isNaN(date.getTime()) ? '' : timeFmt.format(date)
}

/** A fresh id for an optimistic row; never sent to the server. */
export function optimisticId(): string {
  const random = globalThis.crypto?.randomUUID?.()
  return random ? `local-${random}` : `local-${Date.now()}-${Math.random().toString(36).slice(2)}`
}
