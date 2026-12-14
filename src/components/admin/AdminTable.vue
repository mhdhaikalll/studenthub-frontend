<script setup lang="ts">
/**
 * The console's one table frame: a raised white panel with a ruled header, ruled
 * rows, and a single scroller so a wide operational table never widens the page.
 * The columns themselves belong to the page; this only owns the frame and the
 * four states the console needs (loading rows, empty, error, populated).
 */
withDefaults(
  defineProps<{
    label: string
    loading?: boolean
    /** Rendered inside the frame when there are no rows. */
    empty?: boolean
    /** Rows per skeleton; matches what the viewer expects to land. */
    skeletonRows?: number
  }>(),
  { loading: false, empty: false, skeletonRows: 6 },
)
</script>

<template>
  <div
    class="tone tcard min-w-0 max-w-full overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]"
  >
    <div class="w-full overflow-x-auto">
      <table class="w-full border-collapse text-left" :aria-label="label" :aria-busy="loading">
        <slot name="head" />
        <tbody v-if="loading">
          <tr v-for="n in skeletonRows" :key="n" class="border-t border-[color:var(--line)]">
            <td :colspan="32" class="px-4 py-3.5">
              <div class="flex items-center gap-3">
                <div class="sk size-7 shrink-0 rounded-full" />
                <div class="sk h-3 w-1/3" />
                <div class="ml-auto sk h-3 w-16" />
              </div>
            </td>
          </tr>
        </tbody>
        <tbody v-else-if="empty">
          <tr>
            <td :colspan="32" class="px-4">
              <slot name="empty" />
            </td>
          </tr>
        </tbody>
        <tbody v-else>
          <slot />
        </tbody>
      </table>
    </div>
    <slot name="footer" />
  </div>
</template>
