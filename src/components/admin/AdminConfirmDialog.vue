<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * The console's one confirmation step. Every destructive toggle states its exact
 * downstream effect (token invalidation, discovery removal, read-only chat) in
 * the body before the confirm; the consequence is passed in, never assumed.
 * Cancel is on the left, the confirm on the right, per DESIGN.md §Dialog.
 */
const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    body: string
    /** The exact effect, stated on its own line above the buttons. */
    consequence?: string
    confirmLabel: string
    /** `danger` commits with the primary fill and a signal icon; `neutral` does not. */
    tone?: 'neutral' | 'danger'
    pending?: boolean
    error?: string
  }>(),
  { tone: 'neutral', pending: false, error: '', consequence: '' },
)

const emit = defineEmits<{ 'update:open': [value: boolean]; confirm: [] }>()

const panel = ref<HTMLElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)

function close() {
  if (props.pending) return
  emit('update:open', false)
}

function onKey(event: KeyboardEvent) {
  if (!props.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  // A two-control dialog keeps focus inside: Tab cycles Cancel ↔ Confirm.
  if (event.key !== 'Tab' || !panel.value) return
  const focusable = [...panel.value.querySelectorAll<HTMLElement>('button:not([disabled])')]
  if (!focusable.length) return
  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      requestAnimationFrame(() => cancelButton.value?.focus())
    }
  },
)

onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[60] grid place-items-center bg-[var(--rail)]/50 px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-title"
      aria-describedby="admin-confirm-body"
      @click.self="close"
    >
      <div
        ref="panel"
        class="tone surface-overlay w-full max-w-[27rem] rounded-[var(--radius-container)] bg-[var(--surface-top)] p-6 shadow-[var(--shadow-modal)]"
      >
        <span
          class="grid size-9 place-items-center rounded-full"
          :class="tone === 'danger' ? 'bg-[var(--signal-wash)]' : 'bg-[var(--ink-3)]'"
        >
          <UIcon
            :name="tone === 'danger' ? 'i-lucide-shield-alert' : 'i-lucide-info'"
            class="size-4"
            :class="tone === 'danger' ? 'text-[var(--signal)]' : 'text-[var(--ink-11)]'"
          />
        </span>

        <h2 id="admin-confirm-title" class="mt-4 text-[1.15rem] leading-[1.3] tracking-[-0.015em] text-[var(--ink-12)]">
          {{ title }}
        </h2>
        <p id="admin-confirm-body" class="mt-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          {{ body }}
        </p>

        <p
          v-if="consequence"
          class="mt-3 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]"
        >
          {{ consequence }}
        </p>

        <p
          v-if="error"
          role="alert"
          class="mt-3 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]"
        >
          {{ error }}
        </p>

        <div class="mt-6 flex items-center justify-end gap-2">
          <button
            ref="cancelButton"
            type="button"
            class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97] disabled:opacity-50"
            :disabled="pending"
            @click="close"
          >
            Cancel
          </button>
          <button
            type="button"
            class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] disabled:opacity-60"
            :disabled="pending"
            @click="emit('confirm')"
          >
            <UIcon v-if="pending" name="i-lucide-loader-circle" class="size-4 animate-spin" />
            {{ pending ? 'Working…' : confirmLabel }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
