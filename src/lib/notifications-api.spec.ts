import { describe, expect, it } from 'vitest'
import {
  destinationFor,
  kindOf,
  mergeNewestFirst,
  readIncoming,
  readPage,
  readType,
  type Notification,
} from '@/lib/notifications-api'

const row = (overrides: Partial<Notification> = {}): Notification => ({
  id: 'n-1',
  userId: 'u-1',
  type: 'DISCUSSION_COMMENT',
  title: 'New comment on your discussion',
  message: 'Someone commented on "How do I structure a NestJS monorepo?"',
  referenceId: 'd-1',
  isRead: false,
  createdAt: '2026-11-09T08:00:00.000Z',
  ...overrides,
})

const student = { isAdmin: false }
const admin = { isAdmin: true }

describe('readType', () => {
  it('accepts every type the backend can emit, including REPORT', () => {
    // REPORT is in the Prisma enum but missing from the DTO enum — it is real.
    for (const type of ['DISCUSSION_COMMENT', 'MENTORING_REPORT', 'REPORT', 'DIRECT_MESSAGE', 'SYSTEM']) {
      expect(readType(type)).toBe(type)
    }
  })

  it('returns null for a type this client does not know yet', () => {
    expect(readType('NEW_FANGLED_TYPE')).toBeNull()
    expect(kindOf('NEW_FANGLED_TYPE')).toBe('other')
  })
})

describe('destinationFor', () => {
  it('maps each documented type to its route', () => {
    expect(destinationFor(row({ type: 'DISCUSSION_COMMENT', referenceId: 'd-1' }), student).to).toBe('/discussions/d-1')
    expect(destinationFor(row({ type: 'MENTORING_REQUEST', referenceId: 'r-1' }), student).to).toBe(
      '/mentoring/requests/r-1',
    )
    expect(destinationFor(row({ type: 'MENTORING_DECISION', referenceId: 'r-1' }), student).to).toBe(
      '/mentoring/requests/r-1',
    )
    expect(destinationFor(row({ type: 'WORKSPACE_INVITATION', referenceId: 'w-1' }), student).to).toBe('/workspaces/w-1')
    expect(destinationFor(row({ type: 'PLANNER_REMINDER', referenceId: 't-1' }), student).to).toBe('/planner/tasks/t-1')
    expect(destinationFor(row({ type: 'MENTORING_REPORT', referenceId: 's-1' }), student).to).toBe('/reports?target=MENTORING')
  })

  it('resolves a session notice to the space list, never to a guessed session page', () => {
    // The expiry service sends session.id; the session service sends space.id.
    expect(destinationFor(row({ type: 'MENTORING_SESSION', referenceId: 'ambiguous' }), student).to).toBe(
      '/mentoring/spaces',
    )
    expect(destinationFor(row({ type: 'MENTORING_BADGE', referenceId: 'FIRST_REVIEW' }), student).to).toBe(
      '/mentoring/spaces',
    )
  })

  it('sends admins to the queue and students to nothing for REPORT', () => {
    expect(destinationFor(row({ type: 'REPORT', referenceId: 'rep-1' }), admin).to).toBe('/admin/reports')
    expect(destinationFor(row({ type: 'REPORT', referenceId: 'rep-1' }), student).to).toBeNull()
  })

  it('never links a notice that has no surface', () => {
    for (const type of ['DIRECT_MESSAGE', 'SYSTEM']) {
      const target = destinationFor(row({ type, referenceId: 'x' }), student)
      expect(target.to).toBeNull()
      expect(target.label).toBeNull()
    }
  })

  it('treats a null referenceId as informational whatever the type', () => {
    expect(destinationFor(row({ type: 'DISCUSSION_COMMENT', referenceId: null }), student).to).toBeNull()
  })
})

describe('readPage', () => {
  it('reads the offset envelope', () => {
    const page = readPage({
      data: [row()],
      meta: { page: 2, limit: 20, total: 41, totalPages: 3 },
    })
    expect(page?.data).toHaveLength(1)
    expect(page?.meta).toEqual({ page: 2, limit: 20, total: 41, totalPages: 3 })
  })

  it('drops rows without an id or a timestamp instead of rendering blanks', () => {
    const page = readPage({
      data: [row(), { ...row(), id: undefined }, { ...row(), createdAt: undefined }],
      meta: { page: 1, limit: 20, total: 3, totalPages: 1 },
    })
    expect(page?.data).toHaveLength(1)
  })

  it('rejects a payload that is not a page', () => {
    expect(readPage(null)).toBeNull()
    expect(readPage({ data: 'nope' })).toBeNull()
  })
})

describe('readIncoming', () => {
  it('admits a row for this user', () => {
    expect(readIncoming(row(), 'u-1')?.id).toBe('n-1')
  })

  it('refuses a socket row belonging to a previous session', () => {
    expect(readIncoming(row({ userId: 'someone-else' }), 'u-1')).toBeNull()
  })

  it('refuses a payload that is not a row', () => {
    expect(readIncoming({ title: 'no id' }, 'u-1')).toBeNull()
    expect(readIncoming(undefined, 'u-1')).toBeNull()
  })

  it('normalises a missing referenceId to null', () => {
    expect(readIncoming({ ...row(), referenceId: undefined }, 'u-1')?.referenceId).toBeNull()
  })
})

describe('mergeNewestFirst', () => {
  it('puts the socket row on top and keeps server order underneath', () => {
    const older = row({ id: 'n-old', createdAt: '2026-11-08T08:00:00.000Z' })
    const newer = row({ id: 'n-new', createdAt: '2026-11-09T09:00:00.000Z' })
    const merged = mergeNewestFirst([older], [newer], 20)
    expect(merged.map((n) => n.id)).toEqual(['n-new', 'n-old'])
  })

  it('does not duplicate a row that a refetch already delivered', () => {
    const same = row()
    expect(mergeNewestFirst([same], [same], 20)).toHaveLength(1)
  })
})
