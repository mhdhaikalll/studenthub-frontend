<script setup lang="ts">
import { computed } from 'vue'

/**
 * The console's pager. Offset pagination, exact totals (no personalization on
 * admin lists), a page run short enough to read, and a footer that states how
 * many records the filter is looking at.
 */
const props = defineProps<{
  meta: { page: number; limit: number; total: number; totalPages: number }
  /** Plural noun for the footer, e.g. "users". */
  noun: string
  busy?: boolean
}>()

const emit = defineEmits<{ change: [page: number] }>()

const from = computed(() => (props.meta.total === 0 ? 0 : (props.meta.page - 1) * props.meta.limit + 1))
const to = computed(() => Math.min(props.meta.total, props.meta.page * props.meta.limit))

const pages = computed<(number | 'gap')[]>(() => {
  const total = props.meta.totalPages
  const current = props.meta.page
  if (total <= 1) return []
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
  if (props.busy || next < 1 || next > props.meta.totalPages || next === props.meta.page) return
  emit('change', next)
}

const nav =
  'grid size-8 place-items-center rounded-[var(--radius-control)] border border-[color:var(--line)] text-[var(--ink-11)] transition-[background-color,border-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:border-[var(--ink-8)] hover:text-[var(--ink-12)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40'
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3">
    <p class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      <template v-if="meta.total === 0">No {{ noun }}</template>
      <template v-else>
        <span class="text-[var(--ink-12)]">{{ from }}–{{ to }}</span>
        of <span class="text-[var(--ink-12)]">{{ meta.total }}</span> {{ noun }}
      </template>
    </p>

    <nav v-if="meta.totalPages > 1" class="flex items-center gap-1.5" :aria-label="`${noun} pages`">
      <button type="button" :class="nav" :disabled="busy || meta.page <= 1" aria-label="Previous page" @click="go(meta.page - 1)">
        <UIcon name="i-lucide-chevron-left" class="size-4" />
      </button>

      <template v-for="(entry, index) in pages" :key="`${entry}-${index}`">
        <span v-if="entry === 'gap'" class="grid w-6 place-items-center text-[var(--ink-10)]" aria-hidden="true">…</span>
        <button
          v-else
          type="button"
          class="tnum grid h-8 min-w-8 place-items-center rounded-[var(--radius-control)] border px-2 text-[length:var(--text-meta)] transition-[background-color,border-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.96]"
          :class="
            entry === meta.page
              ? 'border-[var(--primary-bg)] bg-[var(--primary-bg)] text-[var(--primary-fg)]'
              : 'border-[color:var(--line)] text-[var(--ink-11)] hover:border-[var(--ink-8)] hover:text-[var(--ink-12)]'
          "
          :aria-current="entry === meta.page ? 'page' : undefined"
          :aria-label="`Page ${entry}`"
          :disabled="busy"
          @click="go(entry)"
        >
          {{ entry }}
        </button>
      </template>

      <button
        type="button"
        :class="nav"
        :disabled="busy || meta.page >= meta.totalPages"
        aria-label="Next page"
        @click="go(meta.page + 1)"
      >
        <UIcon name="i-lucide-chevron-right" class="size-4" />
      </button>
    </nav>
  </div>
</template>
