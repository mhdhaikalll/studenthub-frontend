import { normalizeTag } from '@/composables/useTags'
import {
  WORKSPACE_SCOPES,
  WORKSPACE_SORTS,
  type WorkspaceScope,
  type WorkspaceSort,
  type WorkspaceVisibility,
} from '@/lib/workspaces-api'

export interface WorkspaceQueryState {
  search: string
  courseCode: string
  tag: string | null
  visibility: WorkspaceVisibility | null
  scope: WorkspaceScope
  sort: WorkspaceSort
  page: number
}

export type RawQuery = Record<string, string | string[] | null | undefined>

const isSort = (value: string): value is WorkspaceSort =>
  WORKSPACE_SORTS.some((option) => option.value === value)

const isScope = (value: string): value is WorkspaceScope =>
  WORKSPACE_SCOPES.some((option) => option.value === value)

function text(raw: RawQuery, key: string, max: number): string {
  const value = raw[key]
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

/**
 * 06-workspaces.md §Page 1 — filter state lives in the URL. Every page under
 * /workspaces requires auth, so relevance is the default order (10-personalization.md).
 * A malformed tag would be a 400, so it is normalized before it can be sent.
 */
export function readWorkspaceQuery(raw: RawQuery): WorkspaceQueryState {
  const sortRaw = typeof raw.sort === 'string' ? raw.sort : ''
  const scopeRaw = typeof raw.scope === 'string' ? raw.scope : ''
  const visibilityRaw = typeof raw.visibility === 'string' ? raw.visibility.toUpperCase() : ''
  const tag = normalizeTag(typeof raw.tag === 'string' ? raw.tag : '')

  return {
    search: text(raw, 'search', 200),
    courseCode: text(raw, 'courseCode', 20),
    tag: tag || null,
    visibility: visibilityRaw === 'PUBLIC' || visibilityRaw === 'PRIVATE' ? visibilityRaw : null,
    scope: isScope(scopeRaw) ? scopeRaw : 'all',
    sort: isSort(sortRaw) ? sortRaw : 'relevance',
    page: Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1),
  }
}

/** Always writes `scope` and `sort` explicitly so the tab matches the server order. */
export function buildWorkspaceQuery(state: WorkspaceQueryState): Record<string, string> {
  const query: Record<string, string> = {}
  if (state.search) query.search = state.search
  if (state.courseCode) query.courseCode = state.courseCode
  if (state.tag) query.tag = state.tag
  if (state.visibility) query.visibility = state.visibility
  query.scope = state.scope
  query.sort = state.sort
  if (state.page > 1) query.page = String(state.page)
  return query
}

export function hasWorkspaceFilter(state: WorkspaceQueryState): boolean {
  return Boolean(state.search || state.courseCode || state.tag || state.visibility || state.scope !== 'all')
}

export function emptyWorkspaceQuery(): WorkspaceQueryState {
  return {
    search: '',
    courseCode: '',
    tag: null,
    visibility: null,
    scope: 'all',
    sort: 'relevance',
    page: 1,
  }
}

/** Two-digit index number for a row, so the index reads as a numbered sheet. */
export function channelNumber(index: number): string {
  return String(index + 1).padStart(2, '0')
}

export interface ActivityFact {
  /** `{name}` placeholders are filled from metadata, falling back to a neutral noun. */
  template: string
  detail?: string
  /** Rendered as tabular data rather than prose. */
  fields?: { label: string; value: string }[]
}

const ROLE_WORD: Record<string, string> = { OWNER: 'owner', ADMIN: 'admin', MEMBER: 'member' }

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function shortenId(value: string): string {
  return value.length > 12 ? `${value.slice(0, 8)}…` : value
}

/**
 * 06-workspaces.md §Page 5 — copy templates per activity type. `metadata` is not a
 * fixed shape, so unknown keys never break the line: known keys are rendered and
 * a missing subject falls back to a neutral phrase rather than being invented.
 */
export function describeActivity(
  type: string,
  metadata: Record<string, unknown> | null,
): ActivityFact {
  const meta = metadata ?? {}

  switch (type) {
    case 'WORKSPACE_CREATED':
      return { template: 'created this workspace' }
    case 'WORKSPACE_UPDATED': {
      const fields = Array.isArray(meta.fields)
        ? meta.fields.filter((field): field is string => typeof field === 'string')
        : []
      return {
        template: 'changed the workspace details',
        detail: fields.length ? fields.join(', ') : undefined,
        fields: fields.length ? [{ label: 'Fields', value: fields.join(' · ') }] : undefined,
      }
    }
    case 'MEMBER_ADDED':
      return { template: 'added a member', detail: subjectId(meta.userId) }
    case 'MEMBER_JOINED':
      return { template: 'joined the workspace' }
    case 'MEMBER_LEFT':
      return { template: 'left the workspace' }
    case 'MEMBER_REMOVED':
      return { template: 'removed a member', detail: subjectId(meta.userId) }
    case 'ROLE_CHANGED': {
      const role = stringOf(meta.role).toUpperCase()
      return {
        template: `changed a member's role to ${ROLE_WORD[role] ?? 'a new role'}`,
        detail: subjectId(meta.userId),
      }
    }
    case 'OWNERSHIP_TRANSFERRED':
      return {
        template: 'transferred ownership',
        detail: subjectId(meta.to),
        fields: meta.to ? [{ label: 'New owner', value: shortenId(String(meta.to)) }] : undefined,
      }
    default:
      return { template: 'updated the workspace' }
  }
}

function subjectId(value: unknown): string | undefined {
  const id = stringOf(value)
  return id ? shortenId(id) : undefined
}
