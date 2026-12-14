import { describe, expect, it } from 'vitest'
import {
  asMessage,
  campusClock,
  campusDayKey,
  dayLabel,
  isAtBottom,
  mergeMessages,
  sortMessages,
  startsGroup,
  type ChatRow,
} from '@/lib/workspace-chat'
import type { WorkspaceMessage } from '@/lib/workspaces-api'

const row = (id: string, createdAt: string, senderId = 'u1', content = id): WorkspaceMessage => ({
  id,
  content,
  createdAt,
  updatedAt: createdAt,
  sender: { id: senderId, fullName: `User ${senderId}`, avatarUrl: null },
})

describe('asMessage', () => {
  it('rejects anything that is not a message row', () => {
    expect(asMessage(null)).toBeNull()
    expect(asMessage({})).toBeNull()
    expect(asMessage({ id: 'a', content: 'x', createdAt: 'nope', sender: { id: 'u', fullName: 'U' } })).toBeNull()
    expect(asMessage({ id: 'a', content: 'x', createdAt: new Date().toISOString() })).toBeNull()
  })

  it('normalizes a valid row and fills a missing updatedAt', () => {
    const created = new Date().toISOString()
    expect(
      asMessage({ id: 'a', content: 'hi', createdAt: created, sender: { id: 'u', fullName: 'U', avatarUrl: null } }),
    ).toEqual({ id: 'a', content: 'hi', createdAt: created, updatedAt: created, sender: { id: 'u', fullName: 'U', avatarUrl: null } })
  })
})

describe('mergeMessages', () => {
  it('dedupes the sender’s own message by id', () => {
    const created = '2026-04-14T01:00:00.000Z'
    const first = mergeMessages([], [row('m1', created)])
    const second = mergeMessages(first, [row('m1', created)])
    expect(second).toHaveLength(1)
  })

  it('replaces an optimistic row when the broadcast carries the same clientId', () => {
    const optimistic: ChatRow = {
      ...row('local-1', '2026-04-14T01:00:00.000Z'),
      clientId: 'local-1',
      delivery: 'sending',
    }
    const confirmed = { ...row('server-1', '2026-04-14T01:00:01.000Z'), clientId: 'local-1' }
    const merged = mergeMessages([optimistic], [confirmed])
    expect(merged).toHaveLength(1)
    expect(merged[0]!.id).toBe('server-1')
    expect(merged[0]!.delivery).toBeUndefined()
  })

  it('keeps ascending (createdAt, id) order across a prepended page', () => {
    const older = [row('b', '2026-04-14T00:00:00.000Z'), row('a', '2026-04-14T00:00:00.000Z')]
    const current = [row('c', '2026-04-14T00:01:00.000Z')]
    expect(mergeMessages(current, [...older].reverse()).map((m) => m.id)).toEqual(['a', 'b', 'c'])
    expect(sortMessages(older).map((m) => m.id)).toEqual(['a', 'b'])
  })
})

describe('isAtBottom', () => {
  it('treats a small distance as "follow the conversation"', () => {
    expect(isAtBottom(null)).toBe(true)
    expect(isAtBottom({ scrollHeight: 1000, scrollTop: 900, clientHeight: 100 })).toBe(true)
    expect(isAtBottom({ scrollHeight: 1000, scrollTop: 400, clientHeight: 100 })).toBe(false)
  })
})

describe('startsGroup', () => {
  it('breaks on a new speaker or a five-minute gap', () => {
    const base = row('a', '2026-04-14T01:00:00.000Z', 'u1')
    expect(startsGroup(undefined, base)).toBe(true)
    expect(startsGroup(base, row('b', '2026-04-14T01:02:00.000Z', 'u1'))).toBe(false)
    expect(startsGroup(base, row('b', '2026-04-14T01:06:00.000Z', 'u1'))).toBe(true)
    expect(startsGroup(base, row('b', '2026-04-14T01:01:00.000Z', 'u2'))).toBe(true)
  })
})

describe('campus time', () => {
  it('keys days in Asia/Kuala_Lumpur, not the browser zone', () => {
    // 16:30 UTC is already the next day in Kuala Lumpur (UTC+8).
    expect(campusDayKey('2026-04-14T16:30:00.000Z')).toBe('2026-04-15')
    expect(campusDayKey('2026-04-14T15:30:00.000Z')).toBe('2026-04-14')
  })

  it('formats a message clock in campus time', () => {
    expect(campusClock('2026-04-14T01:05:00.000Z')).toBe('09:05')
  })

  it('labels today and yesterday from the campus day key', () => {
    const now = new Date('2026-04-14T02:00:00.000Z')
    expect(dayLabel('2026-04-14', now)).toBe('Today')
    expect(dayLabel('2026-04-13', now)).toBe('Yesterday')
    expect(dayLabel('2026-03-02', now)).toContain('March')
  })
})
