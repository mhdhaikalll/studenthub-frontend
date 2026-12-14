<script setup lang="ts">
import { computed } from 'vue'
import { meterTone } from '@/lib/system-format'

/**
 * A usage bar: a sunken track with the used share filled in. The fill changes
 * colour at the same marks the server alerts on (85%, 95%), so the bar and the
 * attention list never disagree.
 */
const props = defineProps<{ value: number | null; label: string }>()

const FILL = {
  accent: 'bg-[var(--accent-ink)]',
  warn: 'bg-[var(--warn-ink)]',
  signal: 'bg-[var(--signal)]',
} as const

const width = computed(() => `${Math.min(100, Math.max(0, (props.value ?? 0) * 100))}%`)
const fill = computed(() => FILL[meterTone(props.value)])
</script>

<template>
  <div
    class="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ink-3)]"
    role="meter"
    :aria-label="label"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="value === null ? undefined : Math.round(value * 100)"
  >
    <div v-if="value !== null" class="h-full rounded-full" :class="fill" :style="{ width }" />
  </div>
</template>
