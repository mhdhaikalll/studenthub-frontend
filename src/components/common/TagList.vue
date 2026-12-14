<script setup lang="ts">
import { stripHash } from '@/composables/useTags'

withDefaults(
  defineProps<{
    tags: string[]
    prefix?: string
    /** Show the ordinal so the reader sees the weighting order. */
    numbered?: boolean
    size?: 'sm' | 'md'
  }>(),
  { prefix: '#', numbered: false, size: 'sm' },
)
</script>

<template>
  <ul class="flex flex-wrap items-center gap-2.5">
    <!-- Server order is preserved verbatim: never sort this array. -->
    <li
      v-for="(tag, index) in tags"
      :key="`${tag}-${index}`"
      class="tone inline-flex items-center gap-2.5 rounded-full bg-[var(--root-ink-3)] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] shadow-[var(--shadow-button)]"
      :class="size === 'md' ? 'h-[var(--badge-h)] px-2.5' : 'h-[var(--badge-h)] px-2'"
    >
      <span v-if="numbered" class="tnum text-[var(--ink-10)]">{{ index + 1 }}</span>
      <span>{{ prefix }}{{ stripHash(tag) }}</span>
    </li>
  </ul>
</template>
