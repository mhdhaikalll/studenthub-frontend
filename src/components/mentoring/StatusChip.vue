<script setup lang="ts">
import { computed } from 'vue'
import { statusToneClass, type StatusTone } from '@/lib/mentoring-status'

/**
 * The module's one status chip. Every tone is stated as tint + ink + icon, so a
 * dark surface keeps the meaning (05-mentoring.md §Status → colour).
 */
const props = withDefaults(
  defineProps<{
    label: string
    tone: StatusTone
    icon?: string
    size?: 'sm' | 'md'
  }>(),
  { icon: '', size: 'sm' },
)

const classes = computed(() => statusToneClass(props.tone))
</script>

<template>
  <span
    class="tone inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium"
    :class="[classes, size === 'md' ? 'h-[var(--badge-h)] px-2.5 text-[length:var(--text-meta)]' : 'h-[var(--badge-h)] px-2 text-[length:var(--text-meta)]']"
  >
    <UIcon v-if="icon" :name="icon" class="size-3 shrink-0" />
    {{ label }}
  </span>
</template>
