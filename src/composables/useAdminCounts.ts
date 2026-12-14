import { inject, watch } from 'vue'

export type AdminCounts = Partial<Record<string, number>>

/**
 * Publishes the counts a page owns (pending reports, a filtered total) to the
 * console rail. The rail renders a badge only above zero, so an absent or zero
 * value simply shows nothing.
 */
export function useAdminCounts(desk: string, source: () => number | null | undefined) {
  const publish = inject<((patch: AdminCounts) => void) | null>('adminCounts', null)
  if (!publish) return
  watch(
    source,
    (value) => publish({ [desk]: typeof value === 'number' ? value : undefined }),
    { immediate: true },
  )
}
