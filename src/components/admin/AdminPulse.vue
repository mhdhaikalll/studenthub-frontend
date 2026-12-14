<script setup lang="ts">
import { computed } from 'vue'

/**
 * The live strip under the overview: one line that says whether the page is
 * polling, how often, and when it last read the server. Rendered once, so the
 * two rhythm rules (poll every 20 s, stop when hidden) are visible rather than
 * implied.
 */
const props = defineProps<{ lastUpdated?: number | null; intervalMs?: number }>()

const time = computed(() => {
  if (!props.lastUpdated) return null
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(props.lastUpdated))
})

const every = computed(() => Math.round((props.intervalMs ?? 20_000) / 1000))
</script>

<template>
  <p class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
    <span class="inline-flex items-center gap-1.5">
      <span class="size-1.5 rounded-full bg-[var(--accent-ink)]" aria-hidden="true" />
      Live
    </span>
    <span aria-hidden="true">·</span>
    <span>Polling every {{ every }} s while this tab is visible; paused when it is hidden.</span>
    <template v-if="time">
      <span aria-hidden="true">·</span>
      <span class="tnum">Last read {{ time }} Asia/Kuala Lumpur</span>
    </template>
  </p>
</template>
