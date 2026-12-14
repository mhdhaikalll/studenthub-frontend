import { normalizeInterests } from '@/composables/useTags'
import type { UpdateProfilePayload } from '@/lib/types'

export interface ProfileFormState {
  fullName: string
  yearOfStudy: number
  bio: string
  avatarUrl: string
  interest: string[]
}

/**
 * `PATCH /users/me` accepts only the fields that changed.
 *  - Omitted `interest` leaves the stored list untouched; `[]` clears it.
 *  - Sending the whole form would clear interests the user never touched.
 *  - `email`, `role`, `studentId` and `points` are rejected as unknown fields (400),
 *    so they are never included.
 */
export function buildProfilePatch(baseline: ProfileFormState, current: ProfileFormState): UpdateProfilePayload {
  const payload: UpdateProfilePayload = {}

  const fullName = current.fullName.trim()
  if (fullName !== baseline.fullName) payload.fullName = fullName

  if (current.yearOfStudy !== baseline.yearOfStudy) payload.yearOfStudy = current.yearOfStudy

  const bio = current.bio.trim()
  if (bio !== baseline.bio) payload.bio = bio

  const avatarUrl = current.avatarUrl.trim()
  if (avatarUrl !== baseline.avatarUrl) payload.avatarUrl = avatarUrl

  const interests = normalizeInterests(current.interest)
  if (interests.join(',') !== baseline.interest.join(',')) payload.interest = interests

  return payload
}

export function hasPatch(payload: UpdateProfilePayload): boolean {
  return Object.keys(payload).length > 0
}
