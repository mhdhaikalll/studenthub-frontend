<script setup lang="ts">
defineProps<{
  icon?: string
  title: string
  description?: string
  actionLabel?: string
}>()

defineEmits<{ action: [] }>()
</script>

<template>
  <div class="tone rounded-[var(--radius-container)] border-[length:var(--hairline)] border-dashed border-[color:var(--line)] bg-[var(--surface-top)] px-6 py-10 text-center shadow-[var(--shadow-card)]">
    <span class="mx-auto grid size-10 place-items-center rounded-full bg-[var(--ink-3)]">
      <UIcon :name="icon ?? 'i-lucide-inbox'" class="size-5 text-[var(--ink-11)]" />
    </span>
    <p class="mt-4 text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">{{ title }}</p>
    <p
      v-if="description"
      class="mx-auto mt-2 max-w-[42ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]"
    >
      {{ description }}
    </p>
    <button
      v-if="actionLabel"
      type="button"
      class="mt-4 inline-flex h-[var(--control-h)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
      @click="$emit('action')"
    >
      {{ actionLabel }}
    </button>
  </div>
</template>
