import type { UpdateDiscussionPayload } from '@/lib/discussions-api'

export interface DiscussionFormState {
  title: string
  content: string
  category: string
  courseCode: string
  tags: string[]
}

/**
 * PATCH accepts any subset (03-discussions.md §Page 3). Only changed fields are
 * sent so an untouched tag array stays untouched, while an emptied one is
 * explicitly cleared with `[]` and an emptied course code with `''`.
 *
 * `tags: undefined` never appears in the payload; a cleared tag list is `[]`.
 */
export function buildDiscussionPatch(
  baseline: DiscussionFormState,
  next: DiscussionFormState,
): UpdateDiscussionPayload {
  const payload: UpdateDiscussionPayload = {}

  const title = next.title.trim()
  if (title !== baseline.title.trim()) payload.title = title

  const content = next.content.trim()
  if (content !== baseline.content.trim()) payload.content = content

  const category = next.category.trim()
  if (category !== baseline.category.trim()) payload.category = category

  const courseCode = next.courseCode.trim()
  if (courseCode !== baseline.courseCode.trim()) payload.courseCode = courseCode

  const tagsChanged =
    next.tags.length !== baseline.tags.length || next.tags.some((tag, index) => tag !== baseline.tags[index])
  if (tagsChanged) payload.tags = [...next.tags]

  return payload
}

export function hasDiscussionPatch(payload: UpdateDiscussionPayload): boolean {
  return Object.keys(payload).length > 0
}
