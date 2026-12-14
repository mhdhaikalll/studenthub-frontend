import { api } from '@/lib/client'
import { ApiError } from '@/lib/http'
import type { Me, PublicProfile, UpdateProfilePayload } from '@/lib/types'

export const usersApi = {
  me: () => api.get<Me>('/users/me'),

  updateMe: (payload: UpdateProfilePayload) => api.patch<Me>('/users/me', payload),

  publicProfile: (id: string) => api.get<PublicProfile>(`/users/${id}`),

  /**
   * The only way to know whether a student has an active mentor profile.
   * 404 is the documented "no mentor profile" answer, not an error.
   */
  async hasMentorProfile(userId: string): Promise<boolean> {
    try {
      await api.get<unknown>(`/mentors/${userId}`)
      return true
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return false
      throw error
    }
  },
}
