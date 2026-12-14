<script setup lang="ts">
import { computed } from 'vue'
import { fileExtension } from '@/lib/resource-format'

/**
 * A file is drawn as an object, not an icon: a sheet with a folded corner and the
 * extension set in mono. No second accent is spent on file types — the shape and
 * the monogram carry the difference, as DESIGN.md requires.
 */
const props = withDefaults(
  defineProps<{
    fileType: string
    fileName?: string
    size?: 'sm' | 'md' | 'lg'
  }>(),
  { size: 'md' },
)

const extension = computed(() => fileExtension(props.fileName ?? '', props.fileType).toUpperCase())

const box = computed(() => (props.size === 'sm' ? 'h-9 w-8' : props.size === 'lg' ? 'h-16 w-13' : 'h-12 w-10'))
</script>

<template>
  <span
    class="tone relative inline-grid shrink-0 place-items-end overflow-hidden rounded-[var(--radius-sm)] bg-[var(--surface-top)] pb-2 pl-2 shadow-[var(--shadow-button)]"
    :class="box"
    aria-hidden="true"
  >
    <!-- Folded corner: geometry that names the object -->
    <span class="absolute right-0 top-0 size-[28%] rounded-bl-[2px] border-b border-l border-[color:var(--line)] bg-[var(--canvas)]"></span>

    <!-- Ruled lines, the way a page reads at a glance -->
    <span class="absolute inset-x-[18%] top-[34%] space-y-[7px]" aria-hidden="true">
      <span class="block h-px bg-[var(--ink-5)]"></span>
      <span class="block h-px w-3/4 bg-[var(--ink-5)]"></span>
    </span>

    <span class="relative font-mono text-[length:var(--text-meta)] uppercase leading-none tracking-[-0.02em] text-[var(--ink-12)]">
      {{ extension }}
    </span>
  </span>
</template>
