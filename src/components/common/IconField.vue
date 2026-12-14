<script setup lang="ts">
/**
 * The one glyph holder for every failure page. It is set as a measured plate
 * rather than a decorative blob, so a 404, a revoked invite and a server
 * outage feel like three answers from the same desk.
 */
withDefaults(
  defineProps<{
    icon: string
    tone?: 'neutral' | 'signal' | 'warn'
    /** A short, non-technical reading under the glyph — a status, not a code. */
    aside?: string
  }>(),
  { tone: 'neutral' },
)

const tones = {
  neutral: 'bg-[var(--ink-3)] text-[var(--ink-11)]',
  signal: 'bg-[var(--signal-wash)] text-[var(--signal)]',
  warn: 'bg-[var(--warn-wash)] text-[var(--warn-ink)]',
} as const
</script>

<template>
  <div class="flex items-center gap-3">
    <span class="tone grid size-12 shrink-0 place-items-center rounded-[var(--radius-container)] shadow-[var(--shadow-button)]" :class="tones[tone]">
      <UIcon :name="icon" class="size-5.5" />
    </span>
    <span v-if="aside" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      {{ aside }}
    </span>
  </div>
</template>
