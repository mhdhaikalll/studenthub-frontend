<script setup lang="ts">
import { computed } from 'vue'
import type { ChatConfirm } from '@/stores/chat'

/**
 * A write the assistant wants to make. The sentence comes from the service,
 * built from the exact arguments it stored, so what is shown is what runs.
 * Nothing is sent until Approve; Cancel is as final as Approve.
 */
const props = defineProps<{ confirm: ChatConfirm }>()
const emit = defineEmits<{ resolve: [approved: boolean] }>()

const working = computed(() => props.confirm.state === 'working')
const decided = computed(() => ['done', 'cancelled', 'expired', 'failed'].includes(props.confirm.state))
</script>

<template>
  <div class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-3 shadow-[var(--shadow-button)]">
    <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
      {{ confirm.humanSummary }}
    </p>

    <div v-if="!decided" class="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
      <button
        type="button"
        class="touch-target inline-flex h-[var(--control-h)] items-center justify-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] font-medium text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97] disabled:opacity-60"
        :disabled="working"
        @click="emit('resolve', false)"
      >
        Cancel
      </button>
      <button
        type="button"
        class="touch-target inline-flex h-[var(--control-h)] items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] font-medium text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] disabled:opacity-60"
        :disabled="working"
        @click="emit('resolve', true)"
      >
        <UIcon v-if="working" name="i-lucide-loader-circle" class="size-4 motion-safe:animate-spin" />
        {{ working ? 'Working…' : 'Approve' }}
      </button>
    </div>

    <p
      v-if="confirm.state === 'done'"
      class="mt-2 flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]"
    >
      <UIcon name="i-lucide-check" class="size-3.5" />
      Done
    </p>
    <p v-else-if="confirm.state === 'cancelled'" class="mt-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
      Cancelled. Nothing was changed.
    </p>

    <p
      v-if="confirm.note"
      role="status"
      class="mt-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)]"
      :class="confirm.state === 'pending' || confirm.state === 'working' ? 'text-[var(--ink-11)]' : 'text-[var(--signal)]'"
    >
      {{ confirm.note }}
    </p>
  </div>
</template>
