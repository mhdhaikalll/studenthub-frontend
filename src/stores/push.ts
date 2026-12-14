import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { userIdFromToken } from '@/lib/notifications-api'
import {
  PushSetupError,
  pushSupport,
  readPermission,
  resumeForSession,
  showSampleNotification,
  subscribeDevice,
  unsubscribeDevice,
  type PushSupport,
} from '@/lib/push'
import { useAuthStore } from '@/stores/auth'

/** What the settings control renders. One state, one sentence, no silent toggle. */
export type PushState = 'on' | 'off' | 'blocked' | Exclude<PushSupport, 'supported'>

/**
 * Push on this device for the signed-in student. The session watcher resumes it
 * for the student who switched it on here and for no one else; `lib/push` holds
 * the browser work and the sign-out release.
 */
export const usePushStore = defineStore('push', () => {
  const auth = useAuthStore()

  const support = ref<PushSupport>(pushSupport())
  const permission = ref<NotificationPermission>(readPermission())
  const enabled = ref(false)
  /** True until the session check has answered, so the switch does not flicker. */
  const checking = ref(false)
  const busy = ref(false)
  const error = ref('')

  const state = computed<PushState>(() => {
    if (support.value !== 'supported') return support.value
    if (permission.value === 'denied') return 'blocked'
    return enabled.value ? 'on' : 'off'
  })

  function sessionUserId(): string | null {
    return auth.user?.id ?? userIdFromToken(auth.token)
  }

  function describe(failure: unknown): string {
    if (failure instanceof PushSetupError) return failure.message
    return 'Push notifications could not be changed. Check your connection and try again.'
  }

  /** Must run from a tap: browsers refuse a permission prompt with no gesture. */
  async function enable(): Promise<boolean> {
    if (busy.value || support.value !== 'supported') return false
    const userId = sessionUserId()
    if (!userId) return false

    busy.value = true
    error.value = ''
    try {
      if (permission.value !== 'granted') {
        permission.value = await Notification.requestPermission()
        if (permission.value !== 'granted') return false
      }
      await subscribeDevice(userId)
      enabled.value = true
      return true
    } catch (failure) {
      if (failure instanceof PushSetupError && failure.reason === 'denied') permission.value = 'denied'
      error.value = describe(failure)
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
      await unsubscribeDevice()
      enabled.value = false
      return true
    } catch (failure) {
      error.value = describe(failure)
      return false
    } finally {
      busy.value = false
    }
  }

  async function sendSample(): Promise<boolean> {
    error.value = ''
    try {
      await showSampleNotification()
      return true
    } catch (failure) {
      error.value = describe(failure)
      return false
    }
  }

  /** Permission can change in browser settings while the app is open. */
  function refreshPermission() {
    support.value = pushSupport()
    permission.value = readPermission()
    if (permission.value !== 'granted') enabled.value = false
  }

  watch(
    () => auth.token,
    async (token) => {
      error.value = ''
      if (!token) {
        enabled.value = false
        return
      }
      const userId = userIdFromToken(token)
      if (!userId) return
      checking.value = true
      try {
        const on = await resumeForSession(userId)
        // A newer session may have started while this one was checking.
        if (auth.token === token) enabled.value = on
      } catch {
        if (auth.token === token) enabled.value = false
      } finally {
        checking.value = false
      }
    },
    { immediate: true },
  )

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshPermission()
    })
  }

  return {
    support,
    permission,
    enabled,
    checking,
    busy,
    error,
    state,
    enable,
    disable,
    sendSample,
    refreshPermission,
  }
})
