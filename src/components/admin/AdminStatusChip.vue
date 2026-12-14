<script setup lang="ts">
import { computed } from 'vue'
import type { ChipTone } from '@/components/admin/chip-tone'

/**
 * The admin console's one status chip. It reads the same four tones as the rest
 * of the product (00-foundation §2 status map): success, waiting, danger,
 * neutral. A tone is a tint plus an ink plus an icon, so dark mode keeps the
 * meaning; it is never a coloured border.
 */
export type { ChipTone }

const props = withDefaults(
  defineProps<{
    tone: ChipTone
    label: string
    icon?: string
    /** A dot instead of an icon, for a live or polling state. */
    dot?: boolean
    size?: 'sm' | 'md'
  }>(),
  { icon: '', dot: false, size: 'sm' },
)

const TONES: Record<ChipTone, string> = {
  success: 'bg-[var(--accent-wash)] text-[var(--accent-ink)]',
  waiting: 'bg-[var(--warn-wash)] text-[var(--warn-ink)]',
  danger: 'bg-[var(--signal-wash)] text-[var(--signal)]',
  neutral: 'bg-[var(--root-ink-3)] text-[var(--ink-11)]',
  accent: 'bg-[var(--accent-wash)] text-[var(--accent-ink)]',
}

const DOT_TONES: Record<ChipTone, string> = {
  success: 'bg-[var(--accent-ink)]',
  waiting: 'bg-[var(--warn-ink)]',
  danger: 'bg-[var(--signal)]',
  neutral: 'bg-[var(--ink-9)]',
  accent: 'bg-[var(--accent-ink)]',
}

const pad = computed(() => (props.size === 'md' ? 'h-[var(--badge-h)] px-2.5' : 'h-[calc(var(--badge-h)-2px)] px-2'))
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center gap-1.5 rounded-full text-[length:var(--text-meta)] leading-none font-medium"
    :class="[TONES[tone], pad]"
  >
    <span v-if="dot" class="size-1.5 shrink-0 rounded-full" :class="DOT_TONES[tone]" aria-hidden="true" />
    <UIcon v-else-if="icon" :name="icon" class="size-3 shrink-0" />
    {{ label }}
  </span>
</template>
