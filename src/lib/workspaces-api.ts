import { api } from '@/lib/client'
import type { RankedMeta } from '@/lib/discussions-api'

/**
 * Mirrors `src/workspaces/**` on the backend one-to-one. Nothing here derives a
 * value: `viewerRole`, `viewerIsMember`, `isLocked` and `_count` are rendered as
 * received (06-workspaces.md §0).
 */

export type WorkspaceVisibility = 'PUBLIC' | 'PRIVATE'
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER'
/** What the server accepts on `PATCH /workspaces/:id/members/:userId`. */
export type AssignableRole = 'ADMIN' | 'MEMBER'
export type WorkspaceScope = 'all' | 'member' | 'owned'
export type WorkspaceSort = 'relevance' | 'recent' | 'active'

export type WorkspaceActivityType =
  | 'WORKSPACE_CREATED'
  | 'WORKSPACE_UPDATED'
  | 'MEMBER_ADDED'
  | 'MEMBER_JOINED'
  | 'MEMBER_LEFT'
  | 'MEMBER_REMOVED'
  | 'ROLE_CHANGED'
  | 'OWNERSHIP_TRANSFERRED'

export interface PersonRef {
  id: string
  fullName: string
  avatarUrl: string | null
}

export interface WorkspaceCard {
  id: string
  ownerId: string
  name: string
  description: string
  courseCode: string | null
  visibility: WorkspaceVisibility
  /** A locked workspace is read-only: history stays, new messages are refused. */
  isLocked: boolean
  /** Ordered by centrality — never sort. Bare slugs, no leading `#`. */
  tags: string[]
  createdAt: string
  updatedAt: string
  owner: PersonRef
  _count: { members: number; messages: number }
  viewerRole: WorkspaceRole | null
  /**
   * Derived from `viewerRole` on read (see `readCards`/`readDetail`), never trusted
   * from the payload: `GET /workspaces/:id` returns `viewerRole` only, and trusting
   * a missing flag showed a joined member the public preview and a Join button.
   */
  viewerIsMember: boolean
}

/** `GET /workspaces` envelope. `personalized` is present on every sort here. */
export interface WorkspacePage {
  data: WorkspaceCard[]
  meta: RankedMeta
}

export interface WorkspaceMember {
  id: string
  userId: string
  role: WorkspaceRole
  joinedAt: string
  user: PersonRef & { studentId: string }
}

/** `GET /workspaces/:id`. Members also receive the roster; non-members get `[]`. */
export interface WorkspaceDetail extends WorkspaceCard {
  members: WorkspaceMember[]
}

export interface WorkspaceMessage {
  id: string
  content: string
  createdAt: string
  updatedAt: string
  sender: PersonRef
}

/** Chat is cursor-only: `{ data, meta: { limit, nextCursor, hasMore } }`. */
export interface MessagePage {
  data: WorkspaceMessage[]
  meta: { limit: number; nextCursor: string | null; hasMore: boolean }
}

export interface WorkspaceActivityEntry {
  id: string
  type: WorkspaceActivityType
  /** Not a fixed shape; known keys are rendered and anything else falls back. */
  metadata: Record<string, unknown> | null
  createdAt: string
  actor: PersonRef | null
}

export interface ActivityPage {
  data: WorkspaceActivityEntry[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

export interface WorkspaceListQuery {
  search?: string
  courseCode?: string
  tag?: string
  visibility?: WorkspaceVisibility
  scope: WorkspaceScope
  sort: WorkspaceSort
  page?: number
  limit?: number
}

export interface CreateWorkspacePayload {
  name: string
  description: string
  courseCode?: string
  visibility?: WorkspaceVisibility
  tags?: string[]
}

/** `PATCH` takes any subset; `courseCode: ""` clears it and `tags: []` clears tags. */
export type UpdateWorkspacePayload = Partial<CreateWorkspacePayload>

/**
 * DTO bounds from `src/workspaces/dto/workspace.dto.ts`. Copied verbatim — these
 * are not the discussion or comment bounds.
 */
export const WORKSPACE_LIMITS = {
  nameMin: 3,
  nameMax: 120,
  descriptionMin: 1,
  descriptionMax: 1_000,
  courseCodeMax: 20,
  tagCount: 5,
  tagLength: 40,
  searchMax: 200,
  messageMin: 1,
  messageMax: 4_000,
  messagePerMinute: 30,
  members: 200,
  admins: 10,
  chatPage: 30,
  pageSize: 20,
} as const

export const WORKSPACE_SCOPES: { value: WorkspaceScope; label: string; hint: string }[] = [
  { value: 'all', label: 'All', hint: 'Public groups plus yours' },
  { value: 'member', label: 'Mine', hint: 'Groups you belong to' },
  { value: 'owned', label: 'Owned', hint: 'Groups you created' },
]

export const WORKSPACE_SORTS: { value: WorkspaceSort; label: string; hint: string }[] = [
  { value: 'relevance', label: 'For you', hint: 'Ranked by your interests and activity' },
  { value: 'recent', label: 'Newest', hint: 'Newly created groups first' },
  { value: 'active', label: 'Active', hint: 'Most messages first' },
]

export const ROLE_RANK: Record<WorkspaceRole, number> = { OWNER: 3, ADMIN: 2, MEMBER: 1 }

/** The permission matrix (06-workspaces.md) encoded once, driven only by `viewerRole`. */
export function workspacePermissions(role: WorkspaceRole | null, isLocked: boolean) {
  return {
    send: role !== null && !isLocked,
    addMembers: role === 'OWNER' || role === 'ADMIN',
    grantAdmin: role === 'OWNER',
    removeMembers: role === 'OWNER' || role === 'ADMIN',
    update: role === 'OWNER' || role === 'ADMIN',
    delete: role === 'OWNER',
    transfer: role === 'OWNER',
    leave: role === 'MEMBER' || role === 'ADMIN',
  }
}

/** Rank comparison only, so the roster can hide actions the server would refuse. */
export function outranks(actor: WorkspaceRole | null, target: WorkspaceRole): boolean {
  if (!actor) return false
  return ROLE_RANK[actor] > ROLE_RANK[target]
}

/**
 * The one reading of a workspace card. `viewerIsMember` is always the presence of a
 * `viewerRole` — the server returns the role on every projection (list cards and
 * `GET /workspaces/:id`) but the flag only on the list, so a member whose detail
 * payload omitted it used to be treated as an outsider.
 */
export function readCard<T extends WorkspaceCard>(card: T): T {
  return { ...card, viewerIsMember: card.viewerRole !== null && card.viewerRole !== undefined }
}

/** A detail payload: same reading, plus the roster that the role entitles the caller to see. */
export function readDetail(detail: WorkspaceDetail): WorkspaceDetail {
  const card = readCard(detail)
  return { ...card, members: card.viewerIsMember ? (detail.members ?? []) : [] }
}

export const workspacesApi = {
  list: async (query: WorkspaceListQuery): Promise<WorkspacePage> => {
    const page = await api.get<WorkspacePage>('/workspaces', { ...query })
    return { ...page, data: (page.data ?? []).map(readCard) }
  },

  create: async (payload: CreateWorkspacePayload) => readCard(await api.post<WorkspaceCard>('/workspaces', payload)),

  detail: async (id: string) => readDetail(await api.get<WorkspaceDetail>(`/workspaces/${id}`)),

  update: async (id: string, payload: UpdateWorkspacePayload) =>
    readCard(await api.patch<WorkspaceCard>(`/workspaces/${id}`, payload)),

  remove: (id: string) => api.del<void>(`/workspaces/${id}`),

  join: async (id: string) => readDetail(await api.post<WorkspaceDetail>(`/workspaces/${id}/join`)),

  members: (id: string) => api.get<WorkspaceMember[]>(`/workspaces/${id}/members`),

  addMember: (id: string, userId: string) =>
    api.post<WorkspaceMember[]>(`/workspaces/${id}/members`, { userId }),

  changeRole: (id: string, userId: string, role: AssignableRole) =>
    api.patch<WorkspaceMember[]>(`/workspaces/${id}/members/${userId}`, { role }),

  removeMember: (id: string, userId: string) =>
    api.del<void>(`/workspaces/${id}/members/${userId}`),

  transfer: (id: string, userId: string) =>
    api.post<void>(`/workspaces/${id}/transfer-ownership`, { userId }),

  activity: (id: string, page = 1, limit: number = WORKSPACE_LIMITS.pageSize) =>
    api.get<ActivityPage>(`/workspaces/${id}/activity`, { page, limit }),

  messages: (id: string, query: { cursor?: string; limit?: number; order?: 'asc' | 'desc' }) =>
    api.get<MessagePage>(`/workspaces/${id}/messages`, { ...query }),

  sendMessage: (id: string, content: string) =>
    api.post<WorkspaceMessage>(`/workspaces/${id}/messages`, { content }),
}
