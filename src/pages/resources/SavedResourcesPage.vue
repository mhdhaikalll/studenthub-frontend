<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import InsufficientPointsDialog from '@/components/resources/InsufficientPointsDialog.vue'
import ResourceCard from '@/components/resources/ResourceCard.vue'
import { useItemReveal } from '@/composables/useMotion'
import ResourceListRow from '@/components/resources/ResourceListRow.vue'
import { useResourceDownload } from '@/composables/useResourceDownload'
import { ApiError } from '@/lib/http'
import { FILE_TYPE_OPTIONS } from '@/lib/resource-format'
import { resourcesApi, type Resource, type ResourceFileType } from '@/lib/resources-api'
import {
  scanErrorMessage,
  scanNote,
  scanSaved,
  type SavedItem,
  type SavedReason,
  type SavedScan,
} from '@/lib/resource-saved'
import { useAuthStore } from '@/stores/auth'
import { usePersonalizationStore } from '@/stores/personalization'

/**
 * Saved is the library seen through this viewer's own flags. The endpoint has
 * no `saved` filter, so the list is built by scanning `GET /resources` by date
 * and keeping the rows the server marked `viewerHasAccess` or
 * `viewerHasBookmarked` — the only per-viewer truth there is. The scan is
 * bounded and the bound is disclosed; see `lib/resource-saved.ts`.
 */
const router = useRouter()
const auth = useAuthStore()
const personalization = usePersonalizationStore()
const toast = useToast()

type ViewMode = 'list' | 'card'
type SavedFilter = 'all' | SavedReason

const VIEW_KEY = 'studenthub.saved.view'

const scan = ref<SavedScan | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')

const view = ref<ViewMode>('list')
try {
  if (localStorage.getItem(VIEW_KEY) === 'card') view.value = 'card'
} catch {
  view.value = 'list'
}
watch(view, (value) => {
  try {
    localStorage.setItem(VIEW_KEY, value)
  } catch {
    /* storage unavailable; the choice stays in memory */
  }
})

const isPhone = ref(false)
let phoneQuery: MediaQueryList | null = null
function syncPhone(event?: MediaQueryListEvent) {
  isPhone.value = event ? event.matches : (phoneQuery?.matches ?? false)
}

const filters = reactive({
  q: '',
  reason: 'all' as SavedFilter,
  fileType: null as ResourceFileType | null,
})
const qDraft = ref('')
let qTimer: ReturnType<typeof setTimeout> | null = null

let cancelled = false

/** Download + 402 handling is shared with the library and the detail page. */
const { downloadingId, pointsRequired, pointsBalance, pointsOpen, hasAccess, download } = useResourceDownload()

const bookmarks = reactive<Record<string, boolean>>({})
const bookmarking = reactive<Record<string, boolean>>({})

function itemReasons(item: SavedItem): SavedReason[] {
  // A bookmark removed on this visit drops out of "bookmarked" immediately.
  const removed = bookmarks[item.resource.id] === false
  const kept = item.reasons.filter((reason) => reason !== 'bookmarked' || !removed)
  if (!removed && bookmarks[item.resource.id] === true && !kept.includes('bookmarked')) kept.unshift('bookmarked')
  return kept as SavedReason[]
}

function bookmarked(item: SavedItem): boolean {
  return itemReasons(item).includes('bookmarked')
}

/** After the local edits, only rows still saved by at least one reason stay. */
const visible = computed<SavedItem[]>(() => {
  if (!scan.value) return []
  return scan.value.items.filter((item) => itemReasons(item).length > 0)
})

const counts = computed(() => {
  let bookmarkedCount = 0
  let downloadedCount = 0
  for (const item of visible.value) {
    const reasons = itemReasons(item)
    if (reasons.includes('bookmarked')) bookmarkedCount += 1
    if (reasons.includes('downloaded')) downloadedCount += 1
  }
  return { all: visible.value.length, bookmarked: bookmarkedCount, downloaded: downloadedCount }
})

const query = computed(() => filters.q.trim().toLowerCase())

/** The scan reads the bookmarks; the rows never arrive blank before it. */
const filtered = computed(() => {
  return visible.value.filter((item) => {
    const reasons = itemReasons(item)
    if (filters.reason !== 'all' && !reasons.includes(filters.reason)) return false
    if (filters.fileType && item.resource.fileType.toLowerCase() !== filters.fileType) return false
    if (!query.value) return true
    const { title, description, courseCode, category, tags, uploader } = item.resource
    return (
      title.toLowerCase().includes(query.value) ||
      (description ?? '').toLowerCase().includes(query.value) ||
      (courseCode ?? '').toLowerCase().includes(query.value) ||
      category.toLowerCase().includes(query.value) ||
      uploader.fullName.toLowerCase().includes(query.value) ||
      tags.some((tag) => tag.toLowerCase().includes(query.value))
    )
  })
})

const hasFilters = computed(() => Boolean(filters.q || filters.reason !== 'all' || filters.fileType))

/** Rows arrive once per new scan or filter; in-place changes never replay it. */
const reveal = useItemReveal(() => JSON.stringify(filtered.value.map((item) => item.resource.id)))
reveal.follow(() => filtered.value)

/** The badge attached to a row: the reason it earns its place in this list. */
function badgeFor(item: SavedItem): string {
  const reasons = itemReasons(item)
  if (reasons.includes('bookmarked') && reasons.includes('downloaded')) return 'Bookmarked · downloaded'
  if (reasons.includes('bookmarked')) return 'Bookmarked'
  if (reasons.includes('downloaded')) return 'Downloaded'
  return ''
}

async function load() {
  if (!auth.isAuthenticated) {
    loading.value = false
    return
  }

  const first = scan.value === null
  if (first) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  cancelled = false

  try {
    const next = await scanSaved({
      list: resourcesApi.list,
      isCancelled: () => cancelled,
    })
    scan.value = next
    for (const key of Object.keys(bookmarks)) delete bookmarks[key]
  } catch (error) {
    failed.value = true
    scan.value = null
    failureMessage.value = scanErrorMessage(error)
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

onMounted(() => {
  void load()
  phoneQuery = window.matchMedia('(max-width: 639px)')
  syncPhone()
  phoneQuery.addEventListener('change', syncPhone)
})

onBeforeUnmount(() => {
  cancelled = true
  if (qTimer) clearTimeout(qTimer)
  phoneQuery?.removeEventListener('change', syncPhone)
})

/** A bookmark made anywhere else changes what belongs on this page. */
watch(
  () => personalization.version,
  () => {
    if (!loading.value) void load()
  },
)

function onSearchInput() {
  if (qTimer) clearTimeout(qTimer)
  qTimer = setTimeout(() => {
    filters.q = qDraft.value
  }, 220)
}

function clearFilters() {
  qDraft.value = ''
  filters.q = ''
  filters.reason = 'all'
  filters.fileType = null
}

async function removeBookmark(item: SavedItem) {
  const id = item.resource.id
  if (bookmarking[id]) return
  bookmarking[id] = true
  try {
    await resourcesApi.unbookmark(id)
    bookmarks[id] = false
    personalization.invalidate()
    toast.add({ title: 'Bookmark removed', icon: 'i-lucide-bookmark-minus' })
  } catch (error) {
    toast.add({
      title: 'Bookmark not removed',
      description:
        error instanceof ApiError && error.status === 429 ? 'Too many changes. Wait a moment.' : 'Try again.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  } finally {
    bookmarking[id] = false
  }
}

function onBookmark(item: SavedItem) {
  if (bookmarked(item)) void removeBookmark(item)
  else void addBack(item)
}

async function addBack(item: SavedItem) {
  const id = item.resource.id
  if (bookmarking[id]) return
  bookmarking[id] = true
  try {
    await resourcesApi.bookmark(id)
    bookmarks[id] = true
    personalization.invalidate()
  } catch (error) {
    toast.add({
      title: 'Bookmark not saved',
      description: error instanceof ApiError && error.message ? error.message : 'Try again.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  } finally {
    bookmarking[id] = false
  }
}

function onDownload(resource: Resource) {
  void download(resource)
}

const note = computed(() => (scan.value ? scanNote(scan.value) : ''))
</script>

<template>
  <div class="w-full">
    <header
      class="sticky top-[3.25rem] z-20 -mx-4 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-5 lg:-mt-11 lg:px-5"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            Saved
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Files you bookmarked or downloaded
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-3">
          <RouterLink
            to="/resources"
            class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-library" class="size-4" />
            Browse the library
          </RouterLink>
        </div>
      </div>
    </header>

    <!-- Signed out: the flags this page is built from only exist for a viewer. -->
    <div v-if="!auth.isAuthenticated" class="mt-6">
      <EmptyState
        icon="i-lucide-bookmark"
        title="Sign in to see your saved files"
        description="Saved collects the files you bookmark and the ones you download, so you have one place to come back to."
        action-label="Sign in"
        @action="router.push('/login')"
      />
    </div>

    <div v-else class="pt-5">
      <!-- Toolbar: search, reason, file type. Same shape as the library. -->
      <div class="sticky top-[9.75rem] z-10 -mx-1 bg-[var(--canvas)]/92 px-1 py-2 backdrop-blur-md">
        <div class="flex flex-wrap items-center gap-3">
          <div class="relative min-w-[12rem] flex-1">
            <UIcon
              name="i-lucide-search"
              class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--ink-10)]"
            />
            <input
              v-model="qDraft"
              type="search"
              maxlength="200"
              placeholder="Search your saved files"
              aria-label="Search saved files"
              class="h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] pl-9 pr-3 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] [&::-webkit-search-cancel-button]:appearance-none"
              @input="onSearchInput"
              @keydown.enter="onSearchInput"
            />
            <button
              v-if="qDraft"
              type="button"
              class="absolute right-1.5 top-1/2 grid size-[var(--control-h-icon)] touch-target -translate-y-1/2 place-items-center rounded-full text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.92]"
              aria-label="Clear search"
              @click="qDraft = ''; filters.q = ''"
            >
              <UIcon name="i-lucide-x" class="size-3.5" />
            </button>
          </div>

          <div class="relative flex shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1" role="group" aria-label="Show">
            <button
              v-for="option in [
                { value: 'all' as const, label: 'All', count: counts.all },
                { value: 'bookmarked' as const, label: 'Bookmarked', count: counts.bookmarked },
                { value: 'downloaded' as const, label: 'Downloaded', count: counts.downloaded },
              ]"
              :key="option.value"
              type="button"
              class="relative flex h-[var(--control-h-pill)] shrink-0 touch-target items-center gap-1.5 rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                filters.reason === option.value
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="filters.reason === option.value"
              @click="filters.reason = option.value"
            >
              {{ option.label }}
              <span class="tnum text-[var(--ink-10)]">{{ option.count }}</span>
            </button>
          </div>

          <div class="hidden shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1 sm:flex" role="group" aria-label="File type">
            <button
              type="button"
              class="h-[var(--control-h-pill)] touch-target rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[transform,scale,background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                filters.fileType === null
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="filters.fileType === null"
              @click="filters.fileType = null"
            >
              Any
            </button>
            <button
              v-for="option in FILE_TYPE_OPTIONS"
              :key="option.value"
              type="button"
              class="h-[var(--control-h-pill)] touch-target rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[transform,scale,background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                filters.fileType === option.value
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="filters.fileType === option.value"
              @click="filters.fileType = filters.fileType === option.value ? null : option.value"
            >
              {{ option.label }}
            </button>
          </div>

          <div class="hidden shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1 sm:flex" role="group" aria-label="Layout">
            <button
              type="button"
              class="grid size-[var(--control-h-pill)] touch-target place-items-center rounded-full transition-[transform,scale,background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                view === 'list'
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="view === 'list'"
              title="List view"
              @click="view = 'list'"
            >
              <UIcon name="i-lucide-list" class="size-4" />
              <span class="sr-only">List view</span>
            </button>
            <button
              type="button"
              class="grid size-[var(--control-h-pill)] touch-target place-items-center rounded-full transition-[transform,scale,background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                view === 'card'
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="view === 'card'"
              title="Card view"
              @click="view = 'card'"
            >
              <UIcon name="i-lucide-layout-grid" class="size-4" />
              <span class="sr-only">Card view</span>
            </button>
          </div>
        </div>
      </div>

      <!--
        The disclosure that makes this page honest: "Saved" is a scan of the
        library, and the scan is bounded. Never present it as an exhaustive list.
      -->
      <div
        v-if="note"
        class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
      >
        <UIcon :name="scan?.truncated ? 'i-lucide-scan-search' : 'i-lucide-check-check'" class="size-3.5" />
        <span>{{ note }}</span>
        <button
          v-if="scan?.truncated"
          type="button"
          class="text-[var(--ink-12)] underline decoration-[color:var(--line)] underline-offset-2 transition-colors duration-[var(--dur-hover)] hover:decoration-current"
          title="Rescan the library from the most recent file"
          @click="load"
        >
          Scan again
        </button>
      </div>

      <div v-if="loading" class="mt-3 flex flex-col gap-3" aria-busy="true" aria-live="polite">
        <div
          v-for="n in 3"
          :key="n"
          class="tone tcard flex animate-pulse gap-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]"
        >
          <div class="hidden h-16 w-13 shrink-0 rounded-[var(--radius-sm)] bg-[var(--ink-3)] sm:block"></div>
          <div class="min-w-0 flex-1 space-y-2.5">
            <div class="h-4 w-2/3 rounded-[var(--radius-sm)] bg-[var(--ink-3)]"></div>
            <div class="h-3 w-24 rounded-[var(--radius-sm)] bg-[var(--ink-3)]"></div>
            <div class="h-3 w-full rounded-[var(--radius-sm)] bg-[var(--ink-3)]"></div>
          </div>
        </div>
      </div>

      <ErrorState
        v-else-if="failed"
        class="mt-6"
        title="Your saved files could not be loaded"
        :message="failureMessage"
        @retry="load"
      />

      <div v-else-if="visible.length === 0" class="mt-6">
        <EmptyState
          icon="i-lucide-bookmark"
          title="Nothing saved yet"
          description="Bookmark a file, or download one, and it will appear here — one place to come back to before an exam."
          action-label="Browse the library"
          @action="router.push('/resources')"
        />
      </div>

      <div v-else-if="filtered.length === 0" class="mt-6">
        <EmptyState
          icon="i-lucide-filter-x"
          title="Nothing matches here"
          description="Try another reason or file type, or clear what you typed."
          action-label="Clear filters"
          @action="clearFilters"
        />
      </div>

      <div v-else class="mt-3 transition-opacity duration-200" :class="refreshing ? 'opacity-60' : ''">
        <!-- Phones always get the compact list. -->
        <div v-if="isPhone || view === 'list'" class="flex flex-col gap-3">
          <ResourceListRow
            v-for="item in filtered"
            :key="item.resource.id"
            :ref="reveal.row"
            :resource="item.resource"
            :authenticated="auth.isAuthenticated"
            :access-granted="hasAccess(item.resource)"
            :downloading="downloadingId === item.resource.id"
            :bookmarking="Boolean(bookmarking[item.resource.id])"
            :bookmarked="bookmarked(item)"
            :saved-badge="badgeFor(item)"
            :compact="isPhone"
            @download="onDownload"
            @bookmark="onBookmark(item)"
            @sign-in="router.push('/login')"
          />
        </div>
        <div v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <ResourceCard
            v-for="item in filtered"
            :key="item.resource.id"
            :ref="reveal.row"
            :resource="item.resource"
            :authenticated="auth.isAuthenticated"
            :access-granted="hasAccess(item.resource)"
            :downloading="downloadingId === item.resource.id"
            :bookmarking="Boolean(bookmarking[item.resource.id])"
            :bookmarked="bookmarked(item)"
            :saved-badge="badgeFor(item)"
            @download="onDownload"
            @bookmark="onBookmark(item)"
            @sign-in="router.push('/login')"
          />
        </div>
      </div>

      <p
        v-if="!loading && !failed && filtered.length > 0 && hasFilters"
        class="mt-6 text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
      >
        {{ filtered.length }} of {{ visible.length }} shown ·
        <button
          type="button"
          class="text-[var(--ink-12)] underline decoration-[color:var(--line)] underline-offset-2 hover:decoration-current"
          @click="clearFilters"
        >
          Clear filters
        </button>
      </p>
    </div>

    <InsufficientPointsDialog
      v-model:open="pointsOpen"
      :required="pointsRequired"
      :balance="pointsBalance"
      @upload="router.push('/resources/upload')"
    />
  </div>
</template>








