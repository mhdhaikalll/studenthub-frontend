import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { clearApiCache } from '@/lib/api-cache'
import { authApi } from '@/lib/auth-api'
import { readToken, writeToken } from '@/lib/http'
import { dropBrowserSubscription, releaseDeviceOnSignOut } from '@/lib/push'
import { usersApi } from '@/lib/users-api'
import type { LoginPayload, SafeUser } from '@/lib/types'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(readToken())
  const user = ref<SafeUser | null>(null)
  const verified = ref(true)
  /** Bumped once when the role has been read from the session for this token. */
  const syncedToken = ref<string | null>(null)

  const isAuthenticated = computed(() => Boolean(token.value))
  const isAdmin = computed(() => user.value?.role === 'ADMIN')
  const sessionExpired = computed(() => !verified.value)

  async function login(payload: LoginPayload) {
    const result = await authApi.login(payload)
    token.value = result.accessToken
    user.value = result.user
    verified.value = true
    writeToken(result.accessToken)
    return result.user
  }

  function expire() {
    token.value = null
    user.value = null
    verified.value = false
    syncedToken.value = null
    writeToken(null)
    void clearApiCache()
    // The token is already dead, so the API cannot be told; dropping the browser
    // subscription makes the push service answer 410 and the API prune the row.
    void dropBrowserSubscription()
  }

  function logout() {
    // First, while the token is still stored: this device must stop receiving
    // this student's notifications before the next one sits down.
    void releaseDeviceOnSignOut()
    token.value = null
    user.value = null
    verified.value = true
    syncedToken.value = null
    writeToken(null)
    // A shared machine must not keep this student's API responses after logout.
    void clearApiCache()
  }

  function setUser(next: SafeUser | null) {
    user.value = next
  }

  /**
   * A reload keeps the token but not the user object, and the admin guard asks
   * for the role before any page renders. This reads it once per token from
   * `/users/me` (the only endpoint that carries `role` for the session) and
   * caches the answer.
   */
  async function ensureUser(): Promise<SafeUser | null> {
    if (!token.value) return null
    if (user.value && syncedToken.value === token.value) return user.value
    try {
      const me = await usersApi.me()
      user.value = {
        id: me.id,
        email: me.email,
        fullName: me.fullName,
        studentId: me.studentId,
        program: me.program,
        yearOfStudy: me.yearOfStudy,
        bio: me.bio,
        avatarUrl: me.avatarUrl,
        interest: me.interest,
        role: me.role,
        isEmailVerified: me.isEmailVerified,
        createdAt: me.createdAt,
        updatedAt: me.updatedAt,
      }
      syncedToken.value = token.value
      return user.value
    } catch {
      // A failed read leaves the session intact; the page it guards will 401
      // and the global handler ends the session in one place.
      return user.value
    }
  }

  return { token, user, isAuthenticated, isAdmin, sessionExpired, login, expire, logout, setUser, ensureUser }
})
