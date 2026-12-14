<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import NotificationRow from '@/components/notifications/NotificationRow.vue'
import { useMeStore } from '@/stores/me'
import { type Notification } from '@/lib/notifications-api'
import { useNotificationsStore } from '@/stores/notifications'

/**
 * The bell in the bar: a count, and a popup of what is unread.
 *
 * It answers one question — "what still needs me?" — so it never shows a row
 * that is already read. The full log, read rows included and paged, is the
 * Notifications page under Manage; this panel is the quick look between them.
 *
 * The panel reads the store's unread page, which is the same list the badge
 * counts, so the two cannot disagree. Opening a row marks it read and it leaves
 * the panel on the spot, which is the honest consequence of having seen it.
 */
const router = useRouter()
const me = useMeStore()
const store = useNotificationsStore()

const open = ref(false)
const trigger = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)

const isAdmin = computed(() => me.isAdmin)

const unreadLabel = computed(() => {
  const count = store.unreadCount
  if (!count) return 'Notifications, nothing unread'
  return `Notifications, ${count} unread`
})

const unread = computed(() => store.unreadItems)

function toggle() {
  open.value = !open.value
  if (!open.value) return
  void store.load()
  // Focus lands in the panel, so Escape and Tab behave as a dialog should.
  requestAnimationFrame(() => panel.value?.focus())
}

function close(focusTrigger = false) {
  open.value = false
  if (focusTrigger) trigger.value?.focus()
}

async function openRow(row: Notification, to: string | null) {
  // Read on sight: the row is about to be acted on. A failed mark still opens —
  // the server keeps the row unread and the page will say so.
  if (!row.isRead) void store.markRead(row.id)
  if (to) {
    close()
    await router.push(to)
  }
}

async function markAll() {
  if (!store.unreadCount) return
  await store.markAllRead()
}

/**
 * Dismissal is a click outside the button and the panel. `click`, not
 * `pointerdown`: the panel sits over the page, and a pointerdown inside it
 * would close it before the row it landed on could be read as a click.
 */
function onClick(event: MouseEvent) {
  if (!open.value) return
  const target = event.target
  if (!(target instanceof Node)) return
  if (trigger.value?.contains(target) || panel.value?.contains(target)) return
  close()
}

function onKeydown(event: KeyboardEvent) {
  if (!open.value) return
  if (event.key === 'Escape') {
    event.stopPropagation()
    close(true)
    return
  }
  if (event.key === 'Tab' && panel.value) {
    const focusable = panel.value.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    )
    if (!focusable.length) return
    const first = focusable[0]!
    const last = focusable[focusable.length - 1]!
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    }
  }
}

onMounted(() => {
  document.addEventListener('click', onClick)
  document.addEventListener('keydown', onKeydown)
  void store.load()
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onClick)
  document.removeEventListener('keydown', onKeydown)
})

watch(
  () => router.currentRoute.value.fullPath,
  () => {
    if (open.value) close()
  },
)
</script>

<!--
  The bell carries the count. The sheet is teleported to <body> so it is laid
  out against the viewport: inside the sticky bar a fixed element would resolve
  its box against that 44px bar, which is how a bottom sheet ends up 50px tall
  and off-screen. One sheet serves both shapes — a bottom sheet on a phone with
  a dimming scrim, an anchored dropdown from the bell on a pointer.
-->
<template>
  <button
    ref="trigger"
    type="button"
    class="relative grid size-[var(--control-h-compact)] touch-target place-items-center rounded-[var(--radius-control)] text-[var(--ink-soft)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--canvas-sunk)] hover:text-[var(--ink)] active:scale-[0.94]"
    :class="open ? 'bg-[var(--canvas-sunk)] text-[var(--ink)]' : ''"
    :aria-expanded="open"
    aria-controls="notification-unread-panel"
    aria-haspopup="dialog"
    :aria-label="unreadLabel"
    @click="toggle"
  >
    <UIcon name="i-lucide-bell" class="size-4" />
    <span
      v-if="store.badge"
      class="tnum absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--accent)] px-1 text-[12px] font-semibold leading-none text-[var(--on-accent)]"
      aria-hidden="true"
    >
      {{ store.badge }}
    </span>
  </button>

  <Teleport to="body">
    <Transition name="sheet">
      <div v-if="open">
        <div
          class="fixed inset-0 z-[60] bg-[var(--rail)]/40 backdrop-blur-[1px] sm:hidden"
          aria-hidden="true"
          @click="close()"
        ></div>
        <div
          id="notification-unread-panel"
          ref="panel"
          class="tcard fixed inset-x-0 bottom-0 z-[61] flex max-h-[min(78dvh,calc(100dvh-4.5rem))] min-h-0 flex-col overflow-hidden rounded-t-[var(--radius-container)] bg-[var(--surface-top)] pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-modal)] sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-[3.5rem] sm:w-[24rem] sm:rounded-[var(--radius-container)] sm:pb-0"
          role="dialog"
          aria-label="Unread notifications"
          tabindex="-1"
        >
          <!-- Sheet head: on a phone a grab handle and two thumb-high controls. -->
          <div class="shrink-0 border-b border-[color:var(--line)] px-3 pb-2 pt-2 sm:px-3.5 sm:pb-2.5 sm:pt-2.5">
            <div class="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--ink-4)] sm:hidden" aria-hidden="true"></div>
            <div class="flex items-center justify-between gap-3">
              <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                Unread
                <span v-if="store.unreadCount" class="tnum ml-1.5 text-[var(--ink-10)]">{{ store.unreadCount }}</span>
              </p>
              <div class="flex items-center gap-1">
                <button
                  v-if="store.unreadCount"
                  type="button"
                  class="inline-flex h-[var(--control-h)] touch-target items-center rounded-full px-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-wash)] sm:h-[var(--control-h-inline)]"
                  @click="markAll"
                >
                  Mark all read
                </button>
                <button
                  type="button"
                  class="grid size-[var(--control-h)] touch-target place-items-center rounded-full text-[var(--ink-10)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] sm:size-[var(--control-h-icon)]"
                  aria-label="Close unread notifications"
                  @click="close(true)"
                >
                  <UIcon name="i-lucide-x" class="size-4" />
                </button>
              </div>
            </div>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div v-if="store.loading && !store.loaded" class="space-y-2 p-3" aria-busy="true">
              <div v-for="n in 3" :key="n" class="sk h-10 w-full"></div>
            </div>

            <div v-else-if="store.failed && !store.loaded" class="px-4 py-7 text-center">
              <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
                Unread notifications could not be loaded.
              </p>
              <button
                type="button"
                class="mt-3 inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-12)] shadow-[var(--shadow-button)] hover:bg-[var(--ink-2)]"
                @click="store.load(true)"
              >
                Try again
              </button>
            </div>

            <div v-else-if="!unread.length" class="px-4 py-8 text-center">
              <span class="mx-auto grid size-9 place-items-center rounded-full bg-[var(--ink-3)]">
                <UIcon name="i-lucide-check-check" class="size-4 text-[var(--ink-11)]" />
              </span>
              <p class="mt-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                You are caught up
              </p>
              <p class="mx-auto mt-1 max-w-[30ch] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                Nothing is waiting on you. Earlier notifications are on the page.
              </p>
            </div>

            <ul v-else class="divide-y divide-[color:var(--line)]">
              <li v-for="row in unread" :key="row.id">
                <NotificationRow :row="row" compact :is-admin="isAdmin" @open="openRow" />
              </li>
            </ul>
          </div>

          <RouterLink
            to="/notifications"
            class="flex h-[var(--control-h)] shrink-0 items-center justify-between gap-2 border-t border-[color:var(--line)] px-3.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] font-medium text-[var(--ink-12)] transition-colors hover:bg-[var(--ink-2)]"
            @click="close()"
          >
            See all notifications
            <UIcon name="i-lucide-arrow-right" class="size-3.5 text-[var(--ink-10)]" />
          </RouterLink>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* 78dvh with a top margin: the sheet never covers the bar it opens from. */
.sheet-enter-active,
.sheet-leave-active {
  transition:
    opacity var(--dur-hover) var(--ease-out),
    transform var(--dur-hover) var(--ease-out);
}
.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}
.sheet-enter-from :deep(#notification-unread-panel),
.sheet-leave-to :deep(#notification-unread-panel) {
  transform: translateY(16px);
}
@media (min-width: 40rem) {
  .sheet-enter-from :deep(#notification-unread-panel),
  .sheet-leave-to :deep(#notification-unread-panel) {
    transform: translateY(-6px) scale(0.98);
    transform-origin: top right;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sheet-enter-from :deep(#notification-unread-panel),
  .sheet-leave-to :deep(#notification-unread-panel) {
    transform: none;
  }
}
</style>
