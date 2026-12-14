<script setup lang="ts">
import { computed } from 'vue'
import { unavailableCopy } from '@/lib/system-format'

/**
 * A panel whose data source is absent: what is missing and what to do, in two
 * lines on a bare sunken ground. Absent monitoring is a deployment choice on the
 * Pi, so this is neutral, never an error.
 */
const props = withDefaults(
  defineProps<{ reason?: string | null; title?: string; hint?: string; icon?: string }>(),
  { reason: null, title: '', hint: '', icon: 'i-lucide-chart-no-axes-column' },
)

// Explicit copy wins; otherwise the reason is translated into a next step.
const copy = computed(() => {
  const fallback = unavailableCopy(props.reason)
  return { title: props.title || fallback.title, hint: props.hint || fallback.hint }
})
</script>

<template>
  <div
    class="flex h-full min-h-28 flex-col items-center justify-center gap-1 rounded-[var(--radius-container)] bg-[var(--ink-2)] px-4 py-6 text-center"
  >
    <UIcon :name="icon" class="mb-1.5 size-[18px] text-[var(--ink-10)]" />
    <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">{{ copy.title }}</p>
    <p class="max-w-[52ch] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      {{ copy.hint }}
    </p>
  </div>
</template>
