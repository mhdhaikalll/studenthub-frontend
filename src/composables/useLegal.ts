import { readonly, ref } from 'vue'
import type { LegalDoc } from '@/lib/legal-content'

/**
 * One legal dialog for the whole app (mounted in App.vue). Any link opens it
 * with `openLegal('privacy' | 'terms')`; `#privacy` and `#terms` in the URL open
 * it on load, so the notices can be linked from an email.
 */
const current = ref<LegalDoc | null>(null)

export function legalDocFromHash(hash: string): LegalDoc | null {
  if (hash === '#privacy') return 'privacy'
  if (hash === '#terms') return 'terms'
  return null
}

export function useLegal() {
  return {
    current: readonly(current),
    openLegal(doc: LegalDoc) {
      current.value = doc
    },
    closeLegal() {
      current.value = null
    },
  }
}
