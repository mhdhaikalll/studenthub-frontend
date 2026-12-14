<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { WORKSPACE_LIMITS } from '@/lib/workspaces-api'

/**
 * The pinned composer (06-workspaces.md §Page 3). Enter sends, Shift+Enter adds a
 * line, it grows to six lines and then scrolls. The 4,000-character bound from
 * `SendMessageDto` is a live counter, and the 30-a-minute budget is shown as a
 * countdown rather than a silent refusal (09-realtime.md §4).
 */
const props = defineProps<{
  /** Disabled when the room is locked or the viewer is not a member. */
  canSend: boolean
  sending: boolean
  /** Seconds left on the shared budget; 0 when clear. */
  cooldown: number
  /** A named error, shown under the field without clearing the draft. */
  error: string
  hint: string
}>()

const emit = defineEmits<{ send: [content: string] }>()

const draft = defineModel<string>({ default: '' })
const field = ref<HTMLTextAreaElement | null>(null)
const focused = ref(false)

const trimmed = computed(() => draft.value.trim())
const length = computed(() => trimmed.value.length)
const overflow = computed(() => length.value > WORKSPACE_LIMITS.messageMax)
const canSubmit = computed(
  () => props.canSend && !props.sending && props.cooldown === 0 && length.value > 0 && !overflow.value,
)

async function autosize() {
  await nextTick()
  const el = field.value
  if (!el) return
  el.style.height = 'auto'
  // Read the real metrics: the phone and desktop fields are set differently in CSS.
  const style = getComputedStyle(el)
  const line = parseFloat(style.lineHeight) || 23
  const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)
  const max = line * 6 + padding
  el.style.height = `${Math.min(Math.max(el.scrollHeight, line + padding), max)}px`
  el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden'
}

/** Touch keyboards add a line on Enter, so the desktop hint would be wrong there. */
// Reactive, so resizing the window or a device toolbar swap updates it live.
const compact = useMediaQuery('(pointer: coarse), (width < 48rem)')
const placeholder = computed(() => {
  if (!props.canSend) return props.hint
  return compact.value ? 'Message' : 'Write a message — Enter sends, Shift+Enter adds a line'
})

/** Nothing to say under the field: no error, no cooldown, nowhere near the limit. */
const idle = computed(
  () => !props.error && props.canSend && props.cooldown === 0 && length.value <= WORKSPACE_LIMITS.messageMax - 200,
)

watch(draft, () => void autosize())

function submit() {
  if (!canSubmit.value) return
  emit('send', trimmed.value)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  // A coarse pointer has no Shift+Enter affordance; Enter adds a line there.
  if (window.matchMedia?.('(pointer: coarse)').matches) return
  event.preventDefault()
  submit()
}

function focus() {
  field.value?.focus()
}

defineExpose({ focus })
</script>

<template>
  <div class="composer-wrap">
    <form class="composer" @submit.prevent="submit">
      <div class="pill" :class="focused ? 'pill-focused' : ''">
        <textarea
          ref="field"
          v-model="draft"
          rows="1"
          :maxlength="WORKSPACE_LIMITS.messageMax + 1"
          :disabled="!canSend"
          :placeholder="placeholder"
          aria-label="Message"
          class="field"
          @keydown="onKeydown"
          @focus="focused = true; void autosize()"
          @blur="focused = false"
        ></textarea>
        <span v-if="cooldown > 0" class="cooldown tnum">
          <UIcon name="i-lucide-timer" class="size-3.5" />
          {{ cooldown }}s
        </span>
      </div>

      <button type="submit" class="send" :disabled="!canSubmit" aria-label="Send message">
        <UIcon
          :name="sending ? 'i-lucide-loader-circle' : 'i-lucide-send-horizontal'"
          class="size-[18px]"
          :class="sending ? 'animate-spin' : ''"
        />
      </button>
    </form>

    <div class="footnote" :class="idle ? 'is-idle' : ''" aria-live="polite">
      <p v-if="error" class="error">
        <UIcon name="i-lucide-circle-alert" class="size-3.5" />
        {{ error }}
      </p>
      <p v-else-if="!canSend" class="quiet">{{ hint }}</p>
      <p v-else-if="cooldown > 0" class="quiet">Slow down — 30 messages a minute. Your draft is kept.</p>
      <p v-else class="quiet">
        <span class="kbd-hint"><kbd>Enter</kbd> sends</span>
        <span class="kbd-hint"><kbd>Shift</kbd> <kbd>Enter</kbd> new line</span>
      </p>
      <span class="count tnum" :class="overflow ? 'error-text' : length > WORKSPACE_LIMITS.messageMax - 200 ? 'warn-text' : ''">
        {{ length.toLocaleString('en-GB') }} / {{ WORKSPACE_LIMITS.messageMax.toLocaleString('en-GB') }}
      </span>
    </div>
  </div>
</template>

<style scoped>
/* A messenger composer: a rounded field and a round send button beside it. */
.composer-wrap {
  flex: none;
  border-top: 0.5px solid var(--line);
  padding: 8px 12px calc(8px + env(safe-area-inset-bottom));
  background: var(--surface-top);
}

.composer {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  max-width: 52rem;
  margin-inline: auto;
}

.pill {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-end;
  gap: 6px;
  border-radius: 22px;
  background: var(--ink-3);
  padding: 0 6px 0 16px;
  transition: background-color var(--dur-hover) ease, box-shadow var(--dur-hover) ease;
}

.pill-focused {
  background: var(--ink-4);
  box-shadow: 0 0 0 2px var(--focus-ring);
}

.field {
  flex: 1;
  min-width: 0;
  min-height: 40px;
  max-height: 160px;
  resize: none;
  border: 0;
  background: transparent;
  padding: 9px 0;
  font: inherit;
  font-size: 15px;
  line-height: 22px;
  color: var(--ink-12);
  outline: none;
}

.field::placeholder {
  color: var(--ink-10);
}

.field:disabled {
  cursor: not-allowed;
}

.cooldown {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  margin-bottom: 8px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--warn-wash);
  color: var(--warn-ink);
  font-size: 13px;
  flex: none;
}

.send {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.15);
  transition: transform var(--dur-hover) var(--ease-out), opacity var(--dur-hover), background-color var(--dur-hover);
}

.send:hover:not(:disabled) {
  background: color-mix(in oklab, var(--accent) 88%, var(--ink-12));
}

.send:active:not(:disabled) {
  transform: scale(0.94);
}

.send:disabled {
  opacity: 0.4;
  box-shadow: none;
}

/* Under the field only when there is something to say. */
.footnote {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  max-width: 52rem;
  margin: 6px auto 0;
  padding-inline: 16px 56px;
  font-size: 13px;
  line-height: 16px;
}

.footnote.is-idle {
  display: none;
}

.quiet {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--ink-10);
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.error {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--signal);
  font-weight: 600;
  min-width: 0;
}

.kbd-hint kbd {
  display: inline-flex;
  align-items: center;
  height: 16px;
  padding: 0 4px;
  border-radius: 3px;
  background: var(--ink-3);
  color: var(--ink-11);
  font-family: inherit;
  font-size: 12px;
}

.count {
  flex: none;
  color: var(--ink-10);
}

.warn-text {
  color: var(--warn-ink);
}

.error-text {
  color: var(--signal);
}

@media (width < 48rem) {
  .composer-wrap {
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
  }

  .composer {
    gap: 6px;
  }

  .pill {
    padding-left: 14px;
  }

  /* 16px is the floor: any smaller and iOS zooms the page when the field is tapped. */
  .field {
    font-size: 16px;
  }

  .footnote {
    padding-inline: 14px 46px;
  }

  .kbd-hint {
    display: none;
  }
}
</style>
