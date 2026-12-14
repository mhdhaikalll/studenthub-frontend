<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: 'error' | 'info' | 'success' | 'warning'
    title: string
    body?: string
  }>(),
  { tone: 'error' },
)

const tones = {
  error: {
    wrap: 'border-[var(--signal)]/30 bg-[var(--signal-wash)]',
    icon: 'text-[var(--signal)]',
    glyph: 'i-lucide-circle-alert',
  },
  info: {
    wrap: 'border-[var(--rule)] bg-[var(--canvas-sunk)]',
    icon: 'text-[var(--ink-soft)]',
    glyph: 'i-lucide-info',
  },
  success: {
    wrap: 'border-[var(--accent)]/25 bg-[var(--accent-wash)]',
    icon: 'text-[var(--accent-ink)]',
    glyph: 'i-lucide-circle-check',
  },
  warning: {
    wrap: 'border-[var(--ink-faint)]/35 bg-[var(--canvas-sunk)]',
    icon: 'text-[var(--ink-soft)]',
    glyph: 'i-lucide-triangle-alert',
  },
} as const
</script>

<template>
  <div
    role="alert"
    class="flex gap-3.5 rounded-[6px] border px-4.5 py-4"
    :class="tones[tone].wrap"
  >
    <UIcon :name="tones[tone].glyph" class="mt-px size-4 shrink-0" :class="tones[tone].icon" />
    <div class="min-w-0 text-[15px] leading-[1.55] font-medium">
      <p class="font-medium text-[var(--ink)]">{{ title }}</p>
      <p v-if="body" class="mt-2 text-[var(--ink-soft)]">{{ body }}</p>
      <div v-if="$slots.default" class="mt-3">
        <slot />
      </div>
    </div>
  </div>
</template>
