<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    name?: string | null
    avatarUrl?: string | null
    size?: number
    tone?: 'accent' | 'ink'
  }>(),
  { size: 44, tone: 'accent' },
)

const failed = ref(false)

watch(
  () => props.avatarUrl,
  () => {
    failed.value = false
  },
)

const initials = computed(() => {
  const source = (props.name ?? '').trim()
  if (!source) return '?'
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase()
})

const showImage = computed(() => Boolean(props.avatarUrl) && !failed.value)

const toneClass = computed(() =>
  props.tone === 'accent'
    ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]'
    : 'bg-[var(--canvas-sunk)] text-[var(--ink-soft)]',
)
</script>

<template>
  <span
    class="relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full border border-[var(--rule)]"
    :class="toneClass"
    :style="{ width: `${size}px`, height: `${size}px` }"
    aria-hidden="true"
  >
    <img
      v-if="showImage"
      :src="avatarUrl ?? undefined"
      alt=""
      class="size-full object-cover"
      loading="lazy"
      decoding="async"
      @error="failed = true"
    />
    <span
      v-else
      class="font-semibold leading-none"
      :style="{ fontSize: `${Math.max(14, Math.round(size * 0.34))}px` }"
    >
      {{ initials }}
    </span>
  </span>
</template>
