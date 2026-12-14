import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * 10-personalization.md §6 — ranked feeds are only valid for the exact signal set
 * that produced them. Every signal change bumps this counter; query keys that
 * include it refetch on next visit. Nothing here ranks anything.
 */
export const usePersonalizationStore = defineStore('personalization', () => {
  const version = ref(0)

  function invalidate() {
    version.value += 1
  }

  function reset() {
    version.value = 0
  }

  return { version, invalidate, reset }
})
