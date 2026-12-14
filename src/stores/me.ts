import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { usersApi } from '@/lib/users-api'
import type { Me, UpdateProfilePayload } from '@/lib/types'

/**
 * The private profile. `/users/me` is the single source of `points`
 * (11-points.md §6); nothing else may derive a balance.
 */
export const useMeStore = defineStore('me', () => {
  const profile = ref<Me | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const loadedAt = ref(0)

  const points = computed(() => profile.value?.points ?? null)
  const isAdmin = computed(() => profile.value?.role === 'ADMIN')

  async function load(force = false) {
    if (loading.value) return profile.value
    if (!force && profile.value && Date.now() - loadedAt.value < 30_000) return profile.value

    loading.value = true
    error.value = null
    try {
      profile.value = await usersApi.me()
      loadedAt.value = Date.now()
      return profile.value
    } catch (caught) {
      error.value = caught instanceof Error ? caught.message : 'Could not load your profile'
      throw caught
    } finally {
      loading.value = false
    }
  }

  async function save(payload: UpdateProfilePayload) {
    const next = await usersApi.updateMe(payload)
    profile.value = next
    loadedAt.value = Date.now()
    return next
  }

  function reset() {
    profile.value = null
    error.value = null
    loadedAt.value = 0
  }

  return { profile, loading, error, points, isAdmin, load, save, reset }
})
