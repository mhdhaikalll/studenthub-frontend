import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { ChatApiError, companionApi, type CompanionDigest } from '@/lib/chat-api'
import { ApiError } from '@/lib/http'
import { userIdFromToken } from '@/lib/notifications-api'
import { usersApi } from '@/lib/users-api'
import { useAuthStore } from '@/stores/auth'

/**
 * The daily digest the chatbot service builds for students who opted in
 * (15-companion.md). The subscription lives on the service, per account; this
 * device only remembers who switched it on, so it can hand the service a fresh
 * token at each sign-in (the service stores the token of the opt-in request,
 * and a platform token expires).
 */
export const OPT_IN_KEY = 'studenthub.companion.optIn'

function readMarker(): string | null {
  try {
    return localStorage.getItem(OPT_IN_KEY)
  } catch {
    return null
  }
}

function writeMarker(userId: string | null) {
  try {
    if (userId) localStorage.setItem(OPT_IN_KEY, userId)
    else localStorage.removeItem(OPT_IN_KEY)
  } catch {
    // Storage blocked: the digest still works, it just won't be refreshed at sign-in.
  }
}

export const useCompanionStore = defineStore('companion', () => {
  const auth = useAuthStore()

  /** Null until something has told us; the switch reads the marker meanwhile. */
  const optedIn = ref<boolean | null>(null)
  const digest = ref<CompanionDigest | null>(null)
  const dismissed = ref(false)
  /** The digest is read-once on the service, so it is asked for once per session. */
  const loaded = ref(false)
  const checking = ref(false)
  const busy = ref(false)
  const error = ref('')

  function sessionUserId(): string | null {
    return auth.user?.id ?? userIdFromToken(auth.token)
  }

  function reset() {
    optedIn.value = null
    digest.value = null
    dismissed.value = false
    loaded.value = false
    error.value = ''
  }

  /**
   * The chatbot checks tokens with its own copy of the secret, so its 401 is not
   * proof the session ended (same reasoning as `stores/chat.ts`). The API decides:
   * its 401 goes through the app's one global handler.
   */
  async function describe(failure: unknown): Promise<string> {
    if (failure instanceof ChatApiError && failure.status === 401) {
      try {
        await usersApi.me()
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 401) return 'Your session ended. Sign in to continue.'
      }
      return 'The digest service could not verify your sign-in. Try again in a moment.'
    }
    return 'The daily digest could not be changed right now. Try again in a moment.'
  }

  async function enable(): Promise<boolean> {
    const userId = sessionUserId()
    if (busy.value || !userId) return false
    busy.value = true
    error.value = ''
    try {
      await companionApi.optIn()
      optedIn.value = true
      writeMarker(userId)
      return true
    } catch (failure) {
      error.value = await describe(failure)
      return false
    } finally {
      busy.value = false
    }
  }

  async function disable(): Promise<boolean> {
    if (busy.value) return false
    busy.value = true
    error.value = ''
    try {
      await companionApi.optOut()
      optedIn.value = false
      digest.value = null
      writeMarker(null)
      return true
    } catch (failure) {
      error.value = await describe(failure)
      return false
    } finally {
      busy.value = false
    }
  }

  /** Home calls this on every visit; only the first call of a session reaches the service. */
  async function loadDigest(): Promise<void> {
    if (loaded.value || !auth.token) return
    loaded.value = true
    const token = auth.token
    try {
      const status = await companionApi.takeDigest()
      if (auth.token !== token) return
      optedIn.value = status.optedIn
      digest.value = status.digest
      // The server is the authority: an opt-in that ran out there is off here too.
      if (!status.optedIn && readMarker() === sessionUserId()) writeMarker(null)
    } catch {
      // Optional card: a failed read hides it and leaves the switch as it was.
      // Allow one more try later this session; nothing was consumed.
      if (auth.token === token) loaded.value = false
    }
  }

  function dismiss() {
    dismissed.value = true
  }

  /**
   * Each new session hands the service the new token, for the student who
   * switched the digest on here and for no one else. Signing out never opts out:
   * the subscription belongs to the account, not this device.
   */
  watch(
    () => auth.token,
    async (token) => {
      reset()
      if (!token) return
      const userId = userIdFromToken(token)
      if (!userId || readMarker() !== userId) return
      optedIn.value = true
      checking.value = true
      try {
        await companionApi.optIn()
      } catch {
        // Not fatal: Home's digest read tells the truth about the subscription.
      } finally {
        if (auth.token === token) checking.value = false
      }
    },
    { immediate: true },
  )

  return { optedIn, digest, dismissed, checking, busy, error, enable, disable, loadDigest, dismiss }
})
