<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  meta: { page: number; limit: number; total: number; totalPages: number } | null
  /** When true, `total` is the scored window size, so no exact count is claimed. */
  ranked?: boolean
  label?: string
}>()

const page = defineModel<number>({ default: 1 })

const visible = computed(() => Boolean(props.meta && props.meta.totalPages > 1))

/** A short page run around the current page; the pager is not a sitemap. */
const pages = computed<(number | 'gap')[]>(() => {
  const meta = props.meta
  if (!meta) return []
  const total = meta.totalPages
  const current = meta.page
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)

  const set = new Set<number>([1, total, current - 1, current, current + 1])
  if (current <= 4) [2, 3, 4, 5].forEach((n) => set.add(n))
  if (current >= total - 3) [total - 4, total - 3, total - 2, total - 1].forEach((n) => set.add(n))

  const sorted = [...set].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b)
  const out: (number | 'gap')[] = []
  for (const n of sorted) {
    const previous = out[out.length - 1]
    if (typeof previous === 'number' && n - previous > 1) out.push('gap')
    out.push(n)
  }
  return out
})

function go(next: number) {
  if (!props.meta || next < 1 || next > props.meta.totalPages || next === props.meta.page) return
  page.value = next
}
</script>

<template>
  <nav v-if="visible && meta" class="flex flex-wrap items-center justify-between gap-4 pt-2" :aria-label="label ?? 'Pagination'">
    <p class="text-[15px] text-[var(--ink-faint)] font-medium">
      <template v-if="ranked">
        Page <span class="tnum font-medium text-[var(--ink-soft)]">{{ meta.page }}</span> of
        <span class="tnum">{{ meta.totalPages }}</span>
      </template>
      <template v-else>
        <span class="tnum">{{ meta.total }}</span> {{ meta.total === 1 ? 'result' : 'results' }} ·
        <span class="tnum">{{ meta.page }}</span>/<span class="tnum">{{ meta.totalPages }}</span>
      </template>
    </p>

    <div class="flex items-center gap-2">
      <button
        type="button"
        class="grid size-8 place-items-center rounded-[5px] border border-[var(--rule)] text-[var(--ink-soft)] transition-colors hover:border-[var(--ink-faint)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="meta.page <= 1"
        aria-label="Previous page"
        @click="go(meta.page - 1)"
      >
        <UIcon name="i-lucide-chevron-left" class="size-4" />
      </button>

      <template v-for="(entry, index) in pages" :key="`${entry}-${index}`">
        <span v-if="entry === 'gap'" class="grid size-8 place-items-center text-[15px] text-[var(--ink-faint)] font-medium" aria-hidden="true">…</span>
        <button
          v-else
          type="button"
          class="tnum grid size-8 place-items-center rounded-[5px] border text-[15px] font-medium transition-colors"
          :class="
            entry === meta.page
              ? 'border-[var(--accent-ink)] bg-[var(--accent-wash)] text-[var(--accent-ink)]'
              : 'border-[var(--rule)] text-[var(--ink-soft)] hover:border-[var(--ink-faint)] hover:text-[var(--ink)]'
          "
          :aria-current="entry === meta.page ? 'page' : undefined"
          :aria-label="`Page ${entry}`"
          @click="go(entry)"
        >
          {{ entry }}
        </button>
      </template>

      <button
        type="button"
        class="grid size-8 place-items-center rounded-[5px] border border-[var(--rule)] text-[var(--ink-soft)] transition-colors hover:border-[var(--ink-faint)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="meta.page >= meta.totalPages"
        aria-label="Next page"
        @click="go(meta.page + 1)"
      >
        <UIcon name="i-lucide-chevron-right" class="size-4" />
      </button>
    </div>
  </nav>
</template>
