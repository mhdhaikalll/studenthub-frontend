<script setup lang="ts">
import { useTheme } from '@/composables/useTheme'

const { isDark, toggle } = useTheme()
</script>

<template>
  <button
    type="button"
    class="grid size-8 place-items-center rounded-[5px] text-[var(--ink-soft)] transition-colors hover:bg-[var(--canvas-sunk)] hover:text-[var(--ink)]"
    :aria-label="isDark ? 'Switch to light theme' : 'Switch to dark theme'"
    :aria-pressed="isDark"
    :title="isDark ? 'Light theme' : 'Dark theme'"
    @click="toggle"
  >
    <UIcon :name="isDark ? 'i-lucide-sun' : 'i-lucide-moon'" class="size-4" />
  </button>
</template>
