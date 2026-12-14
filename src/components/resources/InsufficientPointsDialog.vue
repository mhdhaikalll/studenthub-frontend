<script setup lang="ts">
defineProps<{
  open: boolean
  required: number
  balance: number
}>()

const emit = defineEmits<{ 'update:open': [value: boolean]; upload: [] }>()
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 grid place-items-center bg-[var(--rail)]/50 px-5 backdrop-blur-[2px]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="points-title"
    @click.self="emit('update:open', false)"
  >
    <div class="min-w-0 w-full max-w-[26rem] rounded-[var(--radius-container)] bg-[var(--surface-top)] p-6 tone surface-overlay shadow-[var(--shadow-modal)]">
      <span class="grid size-9 place-items-center rounded-full bg-[var(--signal-wash)]">
        <UIcon name="i-lucide-coins" class="size-4 text-[var(--signal)]" />
      </span>
      <h2 id="points-title" class="mt-4 text-[1.15rem] font-semibold tracking-[-0.015em]">Not enough points</h2>
      <p class="mt-3 text-[15px] leading-[1.6] text-[var(--ink-soft)] font-medium">
        This download costs
        <strong class="tnum font-semibold text-[var(--ink)]">{{ required }}</strong>
        {{ required === 1 ? 'point' : 'points' }}. You have
        <strong class="tnum font-semibold text-[var(--ink)]">{{ balance }}</strong>.
      </p>
      <p class="mt-2.5 text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
        Uploading a resource earns 2 points. Nothing was charged and no access was created.
      </p>

      <div class="mt-5 flex items-center justify-end gap-3">
        <button
          type="button"
          class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97]"
          @click="emit('update:open', false)"
        >
          Cancel
        </button>
        <button
          type="button"
          class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
          @click="emit('upload')"
        >
          Upload a resource
        </button>
      </div>
    </div>
  </div>
</template>
