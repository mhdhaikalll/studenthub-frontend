<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import SkeletonList from '@/components/common/SkeletonList.vue'
import NotificationRow from '@/components/notifications/NotificationRow.vue'
import { campusTime } from '@/composables/useCampusClock'
import { useItemReveal } from '@/composables/useMotion'
import { NOTIFICATION_LIMITS, notificationApi, readPage, type Notification } from '@/lib/notifications-api'
import { useMeStore } from '@/stores/me'
import { useNotificationsStore } from '@/stores/notifications'

/**
 * The campus log: every notification, one ruled panel, newest first.
 *
 * The bell in the bar shows only what is unread; this page is the whole record,
 * read rows included, and it is where paging, the All/Unread tabs and
 * "mark all read" live at full size.
 *
 * Both tabs are the server's own filter over one endpoint, so the pager and the
 * count describe records that exist rather than one page's worth of them. Every
 * page-1 row is read back through the store, so a row read in the bell is read
 * here, and a row read here has already left the bell's panel.
 *
 * A socket row that arrives while the reader is past page 1 is held back rather
 * than spliced in — splicing would shift every row beneath the one being read —
 * and the reader is offered one pill to return to the top (08 §Ordering).
 */
const router = useRouter()
const me = useMeStore()
const store = useNotificationsStore()

type Filter = 'all' | 'unread'

const filter = ref<Filter>('all')
const page = ref(1)
const data = ref<Notification[]>([])
const meta = ref<{ page: number; limit: number; total: number; totalPages: number } | null>(null)
const loading = ref(true)
const failed = ref(false)
const stale = ref(false)
const markingAll = ref(false)

const isAdmin = computed(() => me.isAdmin)
const clock = campusTime()

/**
 * The phone reading of the same log. Below 48rem the header loses its third
 * band and the rows fold kind and destination into one line; nothing is shorter
 * than a thumb can hit.
 */
const isPhone = ref(false)
const phoneQuery = ref<MediaQueryList | null>(null)
const PHONE_TABS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
] as const
function syncPhone(event?: MediaQueryListEvent) {
  isPhone.value = event ? event.matches : (phoneQuery.value?.matches ?? false)
}

/** The store's copy of a row wins: it is the one the bell has already updated. */
function fromStore(rows: Notification[]): Notification[] {
  const byId = new Map(store.items.map((row) => [row.id, row]))
  const unreadById = new Map(store.unreadItems.map((row) => [row.id, row]))
  return rows.map((row) => (row.isRead ? byId.get(row.id) : unreadById.get(row.id)) ?? row)
}

async function fetchPage() {
  loading.value = true
  failed.value = false
  try {
    const raw = await notificationApi.list({
      page: page.value,
      limit: NOTIFICATION_LIMITS.pageSize,
      unreadOnly: filter.value === 'unread',
    })
    const next = readPage(raw)
    data.value = page.value === 1 ? fromStore(next?.data ?? []) : (next?.data ?? [])
    meta.value = next?.meta ?? null
  } catch {
    failed.value = true
    data.value = []
    meta.value = null
  } finally {
    loading.value = false
    stale.value = false
  }
}

/** Page 1 also refreshes the store, because the bell's count comes from it. */
async function refresh() {
  store.setViewingPage(page.value)
  if (page.value === 1) await store.load(true)
  await fetchPage()
}

async function setFilter(next: Filter) {
  if (filter.value === next) return
  filter.value = next
  page.value = 1
  store.setViewingPage(1)
  await refresh()
}

async function goTo(next: number) {
  if (next === page.value) return
  page.value = next
  store.setViewingPage(next)
  await fetchPage()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function openRow(row: Notification, to: string | null) {
  if (!row.isRead) {
    const result = await store.markRead(row.id)
    // A 404 means the row is gone (or was never this viewer's): it leaves the
    // list, and opening it would land on a page that no longer exists.
    if (result === 'gone') {
      data.value = data.value.filter((entry) => entry.id !== row.id)
      return
    }
    if (result === 'ok') {
      data.value = data.value.map((entry) => (entry.id === row.id ? { ...entry, isRead: true } : entry))
    }
  }
  if (to) await router.push(to)
}

async function markAll() {
  if (markingAll.value || !store.unreadCount) return
  markingAll.value = true
  const ok = await store.markAllRead()
  markingAll.value = false
  if (!ok) {
    stale.value = true
    return
  }
  data.value = data.value.map((row) => (row.isRead ? row : { ...row, isRead: true }))
  if (filter.value === 'unread') {
    data.value = []
    meta.value = { page: 1, limit: NOTIFICATION_LIMITS.pageSize, total: 0, totalPages: 0 }
  }
}

/** A row that arrived while deeper in the list: return to the top and take it. */
async function jumpToTop() {
  page.value = 1
  store.setViewingPage(1)
  store.acceptPending()
  await refresh()
}

const pendingCount = computed(() => store.pending.length)
const showEmpty = computed(() => !loading.value && !failed.value && data.value.length === 0)

const emptyCopy = computed(() =>
  filter.value === 'unread'
    ? {
        icon: 'i-lucide-check-check',
        title: 'You are caught up',
        description: 'Nothing is unread. Everything that has arrived is under All.',
      }
    : {
        icon: 'i-lucide-inbox',
        title: 'Nothing yet',
        description:
          'Answers to your questions, mentoring decisions, group activity and deadline reminders will land here.',
      },
)

const reveal = useItemReveal(() => `${filter.value}:${page.value}:${data.value.length}`)
reveal.follow(() => data.value)

onMounted(() => {
  if (!me.profile) void me.load().catch(() => undefined)
  phoneQuery.value = window.matchMedia('(max-width: 47.99rem)')
  syncPhone()
  phoneQuery.value.addEventListener('change', syncPhone)
  void refresh()
})

onBeforeUnmount(() => phoneQuery.value?.removeEventListener('change', syncPhone))

/** A row read in the bell is read on the page it is already shown on. */
watch(
  () => store.items,
  (items) => {
    if (loading.value || !items.length) return
    const byId = new Map(items.map((row) => [row.id, row]))
    data.value = data.value.map((row) => byId.get(row.id) ?? row)
  },
)
</script>

<template>
  <div class="w-full">
    <!--
      On a phone the header is two bands, not three: the title and the summary
      share the top line, and the tabs and the one action share the second. A
      stacked header costs a fifth of the screen before the first row is seen.
    -->
    <header
      class="sticky top-[3.25rem] z-20 -mx-4 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-5 lg:-mt-11 lg:px-5"
    >
      <div class="flex items-center justify-between gap-x-4" :class="isPhone ? 'gap-y-2.5 flex-wrap' : 'flex-wrap gap-y-3'">
        <div class="min-w-0" :class="isPhone ? 'flex flex-1 items-baseline gap-2' : ''">
          <h1
            class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]"
          >
            Notifications
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            <template v-if="store.unreadCount">
              <span class="tnum">{{ store.unreadCount }}</span> unread
              <template v-if="!isPhone"> · everything, newest first</template>
            </template>
            <template v-else>All read</template>
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-3" :class="isPhone ? 'order-3 w-full justify-between' : ''">
          <span
            v-if="!isPhone"
            class="hidden items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] xl:flex"
          >
            <UIcon name="i-lucide-clock" class="size-3.5" />
            <span class="tnum">Campus time {{ clock }}</span>
          </span>

          <!-- Phone: the tabs move up into this band, beside the one action. -->
          <div
            v-if="isPhone"
            class="relative flex shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1"
            role="group"
            aria-label="Show"
          >
            <button
              v-for="option in PHONE_TABS"
              :key="option.key"
              type="button"
              class="relative flex h-[var(--control-h-pill)] shrink-0 touch-target items-center gap-1.5 rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                filter === option.key
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="filter === option.key"
              @click="setFilter(option.key)"
            >
              {{ option.label }}
              <span v-if="option.key === 'unread' && store.unreadCount" class="tnum text-[var(--ink-10)]">
                {{ store.unreadCount }}
              </span>
            </button>
          </div>

          <button
            type="button"
            class="tone inline-flex h-[var(--control-h)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 sm:gap-2 sm:px-3.5"
            :disabled="!store.unreadCount || markingAll"
            @click="markAll"
          >
            <UIcon name="i-lucide-check-check" class="size-4 shrink-0 text-[var(--ink-10)]" />
            <span class="sm:hidden">Read all</span>
            <span class="hidden sm:inline">Mark all read</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto w-full max-w-[48rem] pt-5">
      <div class="flex flex-wrap items-center justify-between gap-3" :class="isPhone ? 'justify-end' : ''">
        <div v-if="!isPhone" class="relative flex shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1" role="group" aria-label="Show">
          <button
            type="button"
            class="relative flex h-[var(--control-h-pill)] shrink-0 touch-target items-center gap-1.5 rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
            :class="
              filter === 'all'
                ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
            "
            :aria-pressed="filter === 'all'"
            @click="setFilter('all')"
          >
            All
          </button>
          <button
            type="button"
            class="relative flex h-[var(--control-h-pill)] shrink-0 touch-target items-center gap-1.5 rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
            :class="
              filter === 'unread'
                ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
            "
            :aria-pressed="filter === 'unread'"
            @click="setFilter('unread')"
          >
            Unread
            <span v-if="store.unreadCount" class="tnum text-[var(--ink-10)]">{{ store.unreadCount }}</span>
          </button>
        </div>

        <button
          v-if="pendingCount"
          type="button"
          class="inline-flex h-[var(--control-h-pill)] items-center gap-1.5 rounded-full bg-[var(--accent-wash)] px-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] transition-transform duration-[var(--dur-hover)] active:scale-[0.97]"
          @click="jumpToTop"
        >
          <UIcon name="i-lucide-arrow-up" class="size-3.5" />
          {{ pendingCount }} new {{ pendingCount === 1 ? 'notification' : 'notifications' }}
        </button>
      </div>

      <p
        v-if="stale"
        role="alert"
        class="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]"
      >
        <UIcon name="i-lucide-circle-alert" class="mt-[3px] size-4 shrink-0" />
        Nothing was marked read — the server did not confirm. Try again.
      </p>

      <div v-if="loading" class="mt-4" aria-busy="true" aria-live="polite">
        <SkeletonList :rows="6" variant="ruled" leading="none" />
      </div>

      <ErrorState
        v-else-if="failed"
        class="py-10"
        title="Your notifications could not be loaded"
        message="Nothing was marked read. Try again."
        @retry="fetchPage"
      />

      <EmptyState
        v-else-if="showEmpty"
        class="mt-6"
        :icon="emptyCopy.icon"
        :title="emptyCopy.title"
        :description="emptyCopy.description"
      />

      <template v-else>
        <ul
          class="tcard mt-4 divide-y divide-[color:var(--line)] overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-panel)]"
        >
          <li v-for="row in data" :key="row.id" :ref="reveal.row">
            <NotificationRow :row="row" :phone="isPhone" :is-admin="isAdmin" @open="openRow" />
          </li>
        </ul>

        <PaginationBar v-model="page" :meta="meta" label="Notifications" class="mt-4" @update:model-value="goTo" />
      </template>
    </div>
  </div>
</template>
