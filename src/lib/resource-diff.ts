import type { UpdateResourcePayload } from '@/lib/resources-api'

export interface ResourceFormState {
  title: string
  description: string
  category: string
  courseCode: string
  tags: string[]
}

/**
 * 04-resources.md §Page 4 — PATCH accepts any subset. Only changed fields are
 * sent, so an untouched tag array stays untouched, while an emptied one is an
 * explicit `[]` and an emptied course code an explicit `''`.
 */
export function buildResourcePatch(
  baseline: ResourceFormState,
  next: ResourceFormState,
): UpdateResourcePayload {
  const payload: UpdateResourcePayload = {}

  const title = next.title.trim()
  if (title !== baseline.title.trim()) payload.title = title

  const description = next.description.trim()
  if (description !== baseline.description.trim()) payload.description = description

  const category = next.category.trim()
  if (category !== baseline.category.trim()) payload.category = category

  const courseCode = next.courseCode.trim()
  if (courseCode !== baseline.courseCode.trim()) payload.courseCode = courseCode

  const tagsChanged =
    next.tags.length !== baseline.tags.length || next.tags.some((tag, index) => tag !== baseline.tags[index])
  if (tagsChanged) payload.tags = [...next.tags]

  return payload
}

export function hasResourcePatch(payload: UpdateResourcePayload): boolean {
  return Object.keys(payload).length > 0
}
