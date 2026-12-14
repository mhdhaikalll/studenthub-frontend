import { describe, expect, it } from 'vitest'
import { readCard, readDetail, type WorkspaceCard, type WorkspaceDetail } from '@/lib/workspaces-api'

const card = (viewerRole: WorkspaceCard['viewerRole']) => ({
  id: 'ws-1',
  ownerId: 'u-1',
  name: 'CSC584 Final Project',
  description: 'Group 3 project room',
  courseCode: 'CSC584',
  visibility: 'PUBLIC' as const,
  isLocked: false,
  tags: [],
  createdAt: '2026-04-14T00:00:00.000Z',
  updatedAt: '2026-04-14T00:00:00.000Z',
  owner: { id: 'u-1', fullName: 'Mei Hui', avatarUrl: null },
  _count: { members: 6, messages: 128 },
  viewerRole,
  // The detail payload omits the flag; the app must not depend on it.
  viewerIsMember: false,
})

const member = {
  id: 'm-1',
  userId: 'u-1',
  role: 'OWNER' as const,
  joinedAt: '2026-04-11T00:00:00.000Z',
  user: { id: 'u-1', fullName: 'Mei Hui', avatarUrl: null, studentId: '2023123456' },
}

describe('readCard', () => {
  it('treats a role as membership even when the flag is missing (detail payload)', () => {
    for (const role of ['OWNER', 'ADMIN', 'MEMBER'] as const) {
      expect(readCard(card(role)).viewerIsMember).toBe(true)
    }
  })

  it('keeps an outsider an outsider', () => {
    expect(readCard(card(null)).viewerIsMember).toBe(false)
    expect(readCard({ ...card(null), viewerIsMember: false }).viewerIsMember).toBe(false)
  })
})

describe('readDetail', () => {
  it('keeps the roster for a member and the permissions it enables', () => {
    const detail = readDetail({ ...card('MEMBER'), members: [member] } as unknown as WorkspaceDetail)
    expect(detail.viewerIsMember).toBe(true)
    expect(detail.members).toHaveLength(1)
  })

  it('hides the roster from a non-member, as the server would', () => {
    const detail = readDetail({ ...card(null), members: [member] } as unknown as WorkspaceDetail)
    expect(detail.viewerIsMember).toBe(false)
    expect(detail.members).toEqual([])
  })

  it('tolerates a payload with no members key', () => {
    const detail = readDetail({ ...card('OWNER'), members: undefined } as unknown as WorkspaceDetail)
    expect(detail.members).toEqual([])
  })
})
