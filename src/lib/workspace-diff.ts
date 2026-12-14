import type { UpdateWorkspacePayload } from '@/lib/workspaces-api'

export interface WorkspaceFormState {
  name: string
  description: string
  courseCode: string
  visibility: 'PUBLIC' | 'PRIVATE'
  /** Ordered by centrality; compared as an ordered list, never sorted. */
  tags: string[]
}

const sameTags = (a: string[], b: string[]) => a.length === b.length && a.every((tag, index) => tag === b[index])

/**
 * 06-workspaces.md §Page 6 — only changed fields are sent. `tags: []` is an explicit
 * clear, so an emptied list is sent while an unchanged list is omitted; a course code
 * cleared to an empty string is sent as `""`, which the API treats as "no course".
 */
export function buildWorkspacePatch(
  before: WorkspaceFormState,
  after: WorkspaceFormState,
): UpdateWorkspacePayload {
  const patch: UpdateWorkspacePayload = {}

  if (after.name.trim() !== before.name.trim()) patch.name = after.name.trim()
  if (after.description.trim() !== before.description.trim()) patch.description = after.description.trim()

  const beforeCourse = before.courseCode.trim()
  const afterCourse = after.courseCode.trim()
  if (afterCourse !== beforeCourse) patch.courseCode = afterCourse.toUpperCase()

  if (after.visibility !== before.visibility) patch.visibility = after.visibility
  if (!sameTags(before.tags, after.tags)) patch.tags = [...after.tags]

  return patch
}

export function hasWorkspacePatch(patch: UpdateWorkspacePayload): boolean {
  return Object.keys(patch).length > 0
}
