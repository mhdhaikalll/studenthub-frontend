<script setup lang="ts">
defineProps<{ title?: string; message?: string }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div class="flex min-h-[60vh] flex-col items-center justify-center px-7 text-center">
    <span class="grid size-11 place-items-center rounded-full border border-[var(--rule)] bg-[var(--canvas-sunk)]">
      <UIcon name="i-lucide-triangle-alert" class="size-5 text-[var(--ink-soft)]" />
    </span>
    <h1 class="mt-6 text-[1.15rem] font-semibold tracking-[-0.015em]">{{ title ?? 'Something went wrong' }}</h1>
    <p class="mt-3 max-w-[42ch] text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
      {{ message ?? 'Try again. If it keeps happening, the server may be down.' }}
    </p>
    <button
      type="button"
      class="mt-6 flex h-10 items-center gap-3 rounded-[6px] bg-[var(--accent)] px-5 text-[17px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)]"
      @click="$emit('retry')"
    >
      <UIcon name="i-lucide-rotate-cw" class="size-4" />
      Try again
    </button>
  </div>
</template>
