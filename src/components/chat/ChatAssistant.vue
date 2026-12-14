<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { CHAT_MESSAGE_MAX } from '@/lib/chat-api'
import { useCooldown } from '@/composables/useCooldown'
import { useChatStore } from '@/stores/chat'
import ChatMessage from './ChatMessage.vue'

/**
 * The assistant: a button in the bar and a panel it opens. It sits in the bar
 * beside the bell, not as a floating bubble, so it can never cover a page's own
 * composer (the group chat's send button lives in that corner).
 *
 * The conversation lives in the chat store, not here, so closing the panel or
 * changing page never cuts a reply off. The service decides everything that
 * matters (what it may read, what it may change); this only shows it.
 */
const store = useChatStore()
const router = useRouter()
const cooldown = useCooldown()

const draft = ref('')
const field = ref<HTMLTextAreaElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const scroller = ref<HTMLElement | null>(null)

/** Complete questions, so a tap is a whole request. They are things the assistant can really answer. */
const SUGGESTIONS = [
  'What is due this week?',
  'Who can mentor me on databases?',
  'What is unread in my notifications?',
  'How many points do I have?',
]

const lastIndex = computed(() => store.messages.length - 1)
const blocked = computed(() => cooldown.blocked.value)
const canSubmit = computed(() => Boolean(draft.value.trim()) && !store.streaming && !blocked.value)
const nearLimit = computed(() => draft.value.length > CHAT_MESSAGE_MAX - 500)

watch(
  () => store.retryAt,
  (until) => {
    if (until) cooldown.start((until - Date.now()) / 1000)
  },
)

function toggle() {
  // Focus and scroll follow from the watcher on `store.open`.
  store.toggle()
}

function close(focusTrigger = false) {
  store.toggle(false)
  if (focusTrigger) trigger.value?.focus()
}

async function focusField(force = false) {
  await nextTick()
  // On a phone, focusing pops the keyboard over the sheet before the student
  // has read anything; only focus there when they asked for it.
  if (force || !phone()) field.value?.focus()
  scrollToEnd(true)
}

function phone() {
  return window.matchMedia('(max-width: 39.999rem)').matches
}

// ── Scrolling: follow the reply, unless the student scrolled up to read ─────
let following = true

function onScroll() {
  const el = scroller.value
  if (!el) return
  following = el.scrollHeight - el.scrollTop - el.clientHeight < 80
}

function scrollToEnd(force = false) {
  const el = scroller.value
  if (!el || (!force && !following)) return
  el.scrollTop = el.scrollHeight
}

watch(
  () => {
    const last = store.messages[lastIndex.value]
    return [store.messages.length, last?.text.length, last?.citations.length, last?.confirm?.state, last?.status]
  },
  async () => {
    await nextTick()
    scrollToEnd()
  },
)

watch(
  () => store.open,
  (isOpen) => {
    if (isOpen) {
      following = true
      void focusField()
    }
  },
)

// ── Composer ─────────────────────────────────────────────────────────────────
function autosize() {
  const el = field.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 128)}px`
}

function submit(text = draft.value) {
  const value = text.trim()
  if (!value || store.streaming || blocked.value) return
  following = true
  draft.value = ''
  void nextTick(autosize)
  void store.send(value)
}

function onKeydown(event: KeyboardEvent) {
  // Enter sends, Shift+Enter breaks the line. Never while an IME is composing.
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
  event.preventDefault()
  submit()
}

async function newChat() {
  await store.newChat()
  draft.value = ''
  void focusField(true)
}

// ── Dismissal ────────────────────────────────────────────────────────────────
function onDocumentKeydown(event: KeyboardEvent) {
  if (!store.open || event.key !== 'Escape') return
  // Only when focus is in the panel or on its button: Escape elsewhere is not ours.
  const active = document.activeElement
  if (active && !panel.value?.contains(active) && active !== trigger.value && active !== document.body) return
  event.stopPropagation()
  close(true)
}


// ── Phone sheet: keyboard, page scroll, swipe to close ──────────────────────
/**
 * iOS does not resize the layout viewport for the keyboard, so a sheet fixed to
 * `bottom: 0` ends up behind it. The visual viewport says how much is covered;
 * the sheet sits on top of that and shrinks to what is left.
 */
const keyboardInset = ref(0)
const viewportHeight = ref<number | null>(null)

function syncViewport() {
  const vv = window.visualViewport
  // Rotating past the phone width turns the sheet into a popover: release the page.
  lockPage(store.open && phone())
  if (!vv || !phone()) {
    keyboardInset.value = 0
    viewportHeight.value = null
    return
  }
  keyboardInset.value = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
  viewportHeight.value = Math.round(vv.height)
}

const sheetStyle = computed(() => {
  if (viewportHeight.value === null) return undefined
  const style: Record<string, string> = { maxHeight: `${viewportHeight.value - 8}px` }
  if (keyboardInset.value > 0) {
    style.bottom = `${keyboardInset.value}px`
    // The keyboard already covers the home indicator.
    style.paddingBottom = '0px'
  }
  if (dragY.value > 0) style.transform = `translateY(${dragY.value}px)`
  return style
})

let lockedOverflow: string | null = null
function lockPage(lock: boolean) {
  const root = document.documentElement
  if (lock && lockedOverflow === null) {
    lockedOverflow = root.style.overflow
    root.style.overflow = 'hidden'
  } else if (!lock && lockedOverflow !== null) {
    root.style.overflow = lockedOverflow
    lockedOverflow = null
  }
}

watch(
  () => store.open,
  (isOpen) => {
    lockPage(isOpen && phone())
    syncViewport()
  },
  { immediate: true },
)

/** Drag the handle or header down to dismiss, as the handle promises. */
const dragY = ref(0)
let dragStart: number | null = null

function onDragStart(event: TouchEvent) {
  if (!phone() || event.touches.length !== 1) return
  dragStart = event.touches[0]!.clientY
}

function onDragMove(event: TouchEvent) {
  if (dragStart === null) return
  dragY.value = Math.max(0, event.touches[0]!.clientY - dragStart)
}

function onDragEnd() {
  if (dragStart === null) return
  dragStart = null
  const dismiss = dragY.value > 90
  dragY.value = 0
  if (dismiss) close()
}

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown)
  window.visualViewport?.addEventListener('resize', syncViewport)
  window.visualViewport?.addEventListener('scroll', syncViewport)
  window.addEventListener('resize', syncViewport)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
  window.visualViewport?.removeEventListener('resize', syncViewport)
  window.visualViewport?.removeEventListener('scroll', syncViewport)
  window.removeEventListener('resize', syncViewport)
  lockPage(false)
})

// On a phone the panel is a sheet over the page, so following a link must reveal it.
watch(
  () => router.currentRoute.value.fullPath,
  () => {
    if (store.open && phone()) close()
  },
)

const triggerLabel = computed(() => {
  if (store.unread) return 'Assistant, new reply'
  return store.open ? 'Close assistant' : 'Open assistant'
})
</script>

<template>
  <button
    ref="trigger"
    type="button"
    class="relative grid size-[var(--control-h-compact)] touch-target place-items-center rounded-[var(--radius-control)] text-[var(--ink-soft)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--canvas-sunk)] hover:text-[var(--ink)] active:scale-[0.94]"
    :class="store.open ? 'bg-[var(--canvas-sunk)] text-[var(--ink)]' : ''"
    :aria-expanded="store.open"
    aria-controls="assistant-panel"
    aria-haspopup="dialog"
    :aria-label="triggerLabel"
    @click="toggle"
  >
    <UIcon name="i-lucide-bot-message-square" class="size-4" />
    <span
      v-if="store.unread"
      class="absolute right-1 top-1 size-2 rounded-full bg-[var(--accent)]"
      aria-hidden="true"
    ></span>
  </button>

  <Teleport to="body">
    <Transition name="assistant">
      <div v-if="store.open">
        <!-- A scrim only where the panel covers the page: on a phone. -->
        <div
          class="fixed inset-0 z-[60] bg-[var(--rail)]/40 backdrop-blur-[1px] sm:hidden"
          aria-hidden="true"
          @click="close()"
        ></div>

        <section
          id="assistant-panel"
          ref="panel"
          class="tcard fixed inset-x-0 bottom-0 z-[61] flex h-[min(88dvh,46rem)] min-h-0 flex-col overflow-hidden rounded-t-[var(--radius-container)] bg-[var(--surface-top)] pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-modal)] sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-[3.5rem] sm:h-[min(40rem,calc(100dvh-4.5rem))] sm:w-[26rem] sm:rounded-[var(--radius-container)] sm:pb-0"
          :class="dragY > 0 ? 'transition-none' : 'transition-[bottom,max-height,transform] duration-[var(--dur-hover)] ease-[var(--ease-out)]'"
          :style="sheetStyle"
          role="dialog"
          aria-label="Assistant"
        >
          <header
            class="shrink-0 touch-pan-x border-b border-[color:var(--line)] px-3 pb-2 pt-2 sm:touch-auto sm:px-3.5 sm:pb-2.5 sm:pt-2.5"
            @touchstart.passive="onDragStart"
            @touchmove.passive="onDragMove"
            @touchend="onDragEnd"
            @touchcancel="onDragEnd"
          >
            <div class="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--ink-4)] sm:hidden" aria-hidden="true"></div>
            <div class="flex items-center justify-between gap-3">
              <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Assistant</p>
              <div class="flex items-center gap-1">
                <button
                  v-if="!store.isEmpty"
                  type="button"
                  class="inline-flex h-[var(--control-h)] touch-target items-center gap-1.5 rounded-full px-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-wash)] sm:h-[var(--control-h-inline)]"
                  @click="newChat"
                >
                  <UIcon name="i-lucide-square-pen" class="size-3.5" />
                  New chat
                </button>
                <button
                  type="button"
                  class="grid size-[var(--control-h)] touch-target place-items-center rounded-full text-[var(--ink-10)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] sm:size-[var(--control-h-icon)]"
                  aria-label="Close assistant"
                  @click="close(true)"
                >
                  <UIcon name="i-lucide-x" class="size-4" />
                </button>
              </div>
            </div>
          </header>

          <div
            ref="scroller"
            class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-3"
            role="log"
            aria-label="Conversation"
            aria-live="polite"
            :aria-busy="store.streaming"
            @scroll.passive="onScroll"
          >
            <div v-if="store.isEmpty" class="flex min-h-full flex-col justify-center py-4">
              <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                Ask about notes, discussions, mentors or your week.
              </p>
              <p class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                It answers from StudentHub and can suggest changes, but only changes something after you approve.
              </p>
              <ul class="mt-4 space-y-1.5">
                <li v-for="suggestion in SUGGESTIONS" :key="suggestion">
                  <button
                    type="button"
                    class="touch-target flex min-h-[var(--control-h)] w-full items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-left text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.99] disabled:opacity-60"
                    :disabled="blocked"
                    @click="submit(suggestion)"
                  >
                    {{ suggestion }}
                  </button>
                </li>
              </ul>
            </div>

            <div v-else class="space-y-4">
              <ChatMessage
                v-for="(message, index) in store.messages"
                :key="message.id"
                :message="message"
                :can-retry="index === lastIndex && !store.streaming"
                @retry="store.retry()"
                @resolve="store.resolveConfirm(message.id, $event)"
              />
            </div>
          </div>

          <form
            class="shrink-0 border-t border-[color:var(--line)] p-2.5 sm:p-3"
            @submit.prevent="submit()"
          >
            <div class="flex items-end gap-2">
              <label class="sr-only" for="assistant-field">Message the assistant</label>
              <textarea
                id="assistant-field"
                ref="field"
                v-model="draft"
                rows="1"
                :maxlength="CHAT_MESSAGE_MAX"
                placeholder="Ask a question…"
                class="max-h-32 min-h-[var(--control-h)] min-w-0 flex-1 resize-none rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3 py-[7px] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)]"
                @input="autosize"
                @keydown="onKeydown"
              ></textarea>

              <button
                v-if="store.streaming"
                type="button"
                class="touch-target inline-flex h-[var(--control-h)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] font-medium text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
                @click="store.stop()"
              >
                <UIcon name="i-lucide-square" class="size-3.5" />
                Stop
              </button>
              <button
                v-else
                type="submit"
                class="touch-target inline-flex h-[var(--control-h)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] font-medium text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] disabled:opacity-60"
                :disabled="!canSubmit"
              >
                <UIcon name="i-lucide-send" class="size-3.5" />
                {{ blocked ? `Wait ${cooldown.label.value}` : 'Send' }}
              </button>
            </div>
            <p
              v-if="nearLimit"
              class="tnum mt-1.5 text-right text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
            >
              {{ draft.length }} / {{ CHAT_MESSAGE_MAX }}
            </p>
          </form>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.assistant-enter-active,
.assistant-leave-active {
  transition:
    opacity var(--dur-hover) var(--ease-out),
    transform var(--dur-hover) var(--ease-out);
}
.assistant-enter-from,
.assistant-leave-to {
  opacity: 0;
}
.assistant-enter-from :deep(#assistant-panel),
.assistant-leave-to :deep(#assistant-panel) {
  transform: translateY(16px);
}
@media (min-width: 40rem) {
  .assistant-enter-from :deep(#assistant-panel),
  .assistant-leave-to :deep(#assistant-panel) {
    transform: translateY(-6px) scale(0.98);
    transform-origin: top right;
  }
}
@media (prefers-reduced-motion: reduce) {
  .assistant-enter-from :deep(#assistant-panel),
  .assistant-leave-to :deep(#assistant-panel) {
    transform: none;
  }
}
</style>
