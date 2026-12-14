<script setup lang="ts">
import type { ChipTone } from '@/components/admin/chip-tone'
import AdminStatusChip from '@/components/admin/AdminStatusChip.vue'

/**
 * One reading in the overview grid. A stat tile is a label, a large tabular
 * figure with its unit, and one line that says what the figure means. When a
 * value has a shape over time (CPU, event loop lag), its recent history is drawn
 * in the same tile so the number is never read alone.
 */
withDefaults(
  defineProps<{
    label: string
    value: string
    unit?: string
    note?: string
    chip?: { tone: ChipTone; label: string; icon?: string; dot?: boolean }
    /** Whether the tile's reading is a live polled value. */
    live?: boolean
  }>(),
  { unit: '', note: '', live: false },
)
</script>

<template>
  <div
    class="tone tcard flex min-w-0 flex-col rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]"
  >
    <div class="flex items-start justify-between gap-3">
      <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">{{ label }}</p>
      <AdminStatusChip v-if="chip" :tone="chip.tone" :label="chip.label" :icon="chip.icon" :dot="chip.dot" />
    </div>

    <div class="mt-3 flex items-baseline gap-1.5">
      <span class="tnum text-[length:var(--text-display)] leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
        {{ value }}
      </span>
      <span v-if="unit" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-10)]">{{ unit }}</span>
      <span v-if="live" class="ml-auto life-rail" aria-hidden="true">
        <span class="life-dot" />
      </span>
    </div>

    <div v-if="$slots.default" class="mt-3">
      <slot />
    </div>

    <p v-if="note" class="mt-auto pt-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      {{ note }}
    </p>
  </div>
</template>

<style scoped>
.life-rail {
  display: none;
}
@media (prefers-reduced-motion: no-preference) {
  .life-rail {
    display: block;
  }
  .life-dot {
    display: block;
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--accent-ink);
    animation: life 2.4s var(--ease-out) infinite;
  }
  @keyframes life {
    0%,
    100% {
      transform: scale(0.7);
      opacity: 0.35;
    }
    50% {
      transform: scale(1);
      opacity: 1;
    }
  }
}
</style>
