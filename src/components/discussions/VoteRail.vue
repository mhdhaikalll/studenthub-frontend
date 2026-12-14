<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    score: number
    viewerVote: number
    pending?: boolean
    disabled?: boolean
    /** `rail` is the vertical column used beside a thread; `inline` sits in a row footer. */
    orientation?: 'rail' | 'inline'
    size?: 'sm' | 'md'
  }>(),
  { orientation: 'rail', size: 'md' },
)

const emit = defineEmits<{ vote: [value: 1 | -1] }>()

const signedOut = computed(() => Boolean(props.disabled))
const upLabel = computed(() => (props.viewerVote === 1 ? 'Remove your upvote' : 'Upvote'))
const downLabel = computed(() => (props.viewerVote === -1 ? 'Remove your downvote' : 'Downvote'))

function press(value: 1 | -1) {
  if (props.disabled || props.pending) return
  emit('vote', value)
}
</script>

<template>
  <div
    class="relative z-10 flex shrink-0 items-center"
    :class="orientation === 'rail' ? 'flex-col gap-1.5' : 'flex-row gap-2'"
    @click.stop
  >
    <button
      type="button"
      class="grid place-items-center rounded-[5px] transition-colors hover:bg-[var(--canvas-sunk)]"
      :class="[
        viewerVote === 1 ? 'text-[var(--accent)]' : 'text-[var(--ink-faint)] hover:text-[var(--ink)]',
        size === 'md' ? 'size-8' : 'size-7',
        signedOut ? 'cursor-not-allowed opacity-55 hover:bg-transparent' : '',
        pending ? 'opacity-70' : '',
      ]"
      :disabled="signedOut || pending"
      :title="signedOut ? 'Sign in to vote' : upLabel"
      :aria-label="signedOut ? 'Sign in to vote' : upLabel"
      :aria-pressed="viewerVote === 1"
      @click.stop="press(1)"
    >
      <svg
        viewBox="0 0 24 24"
        class="size-4"
        :fill="viewerVote === 1 ? 'currentColor' : 'none'"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      </svg>
    </button>

    <span
      class="tnum select-none text-center font-semibold leading-none"
      :class="[
        size === 'md' ? 'min-w-8' : 'min-w-6',
        viewerVote === 1 ? 'text-[var(--accent)]' : viewerVote === -1 ? 'text-[var(--signal)]' : 'text-[var(--ink-soft)]',
      ]"
      :aria-label="`Score ${score}`"
    >
      {{ score }}
    </span>

    <button
      type="button"
      class="grid place-items-center rounded-[5px] transition-colors hover:bg-[var(--canvas-sunk)]"
      :class="[
        viewerVote === -1 ? 'text-[var(--signal)]' : 'text-[var(--ink-faint)] hover:text-[var(--ink)]',
        size === 'md' ? 'size-8' : 'size-7',
        signedOut ? 'cursor-not-allowed opacity-55 hover:bg-transparent' : '',
        pending ? 'opacity-70' : '',
      ]"
      :disabled="signedOut || pending"
      :title="signedOut ? 'Sign in to vote' : downLabel"
      :aria-label="signedOut ? 'Sign in to vote' : downLabel"
      :aria-pressed="viewerVote === -1"
      @click.stop="press(-1)"
    >
      <svg
        viewBox="0 0 24 24"
        class="size-4 rotate-180"
        :fill="viewerVote === -1 ? 'currentColor' : 'none'"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      </svg>
    </button>
  </div>
</template>
