<script setup lang="ts">
import SkeletonList from '@/components/common/SkeletonList.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import InsufficientPointsDialog from '@/components/resources/InsufficientPointsDialog.vue'
import ResourceFilters from '@/components/resources/ResourceFilters.vue'
import ResourceCard from '@/components/resources/ResourceCard.vue'
import ResourceListRow from '@/components/resources/ResourceListRow.vue'
import { useItemReveal } from '@/composables/useMotion'
import { useResourceDownload } from '@/composables/useResourceDownload'
import { ApiError } from '@/lib/http'
import {
  RESOURCE_SORTS,
  resourcesApi,
  type Resource,
  type ResourceFileType,
  type ResourceSort,
} from '@/lib/resources-api'
import { buildResourceQuery, readResourceQuery, type ResourceQueryState } from '@/lib/resource-query'
import type { RankedMeta } from '@/lib/discussions-api'
import { useAuthStore } from '@/stores/auth'
import { usePersonalizationStore } from '@/stores/personalization'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const personalization = usePersonalizationStore()
const toast = useToast()

const PAGE_SIZE = 20
const DEFAULT_SORT: ResourceSort = auth.isAuthenticated ? 'relevance' : 'recent'

const items = ref<Resource[]>([])
/** Rows arrive once per new page of records; in-place changes never replay it. */
const reveal = useItemReveal(() => JSON.stringify(items.value.map((item) => (item as { id?: string }).id ?? '')))
reveal.follow(() => items.value)
const meta = ref<RankedMeta | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')

const qDraft = ref('')
let qTimer: ReturnType<typeof setTimeout> | null = null

/**
 * View mode is a working preference, not a URL parameter: switching it must not
 * reload the page. Phones always render the compact list and hide the selector,
 * so the stored preference only matters above `sm`.
 */
type ViewMode = 'list' | 'card'
const VIEW_KEY = 'studenthub.resources.view'
const view = ref<ViewMode>('list')

try {
  if (localStorage.getItem(VIEW_KEY) === 'card') view.value = 'card'
} catch {
  view.value = 'list'
}

const isPhone = ref(false)
let phoneQuery: MediaQueryList | null = null

function syncPhone(event?: MediaQueryListEvent) {
  isPhone.value = event ? event.matches : (phoneQuery?.matches ?? false)
}

watch(view, (value) => {
  try {
    localStorage.setItem(VIEW_KEY, value)
  } catch {
    /* storage unavailable; the choice stays in memory */
  }
})

/** Query state is read from the URL only — back, forward and deep links all work. */
const filters = reactive<ResourceQueryState>({
  q: '',
  category: '',
  courseCode: '',
  fileType: null,
  tag: null,
  uploader: '',
  sort: DEFAULT_SORT,
  page: 1,
})

const sortOptions = computed(() =>
  RESOURCE_SORTS.map((option) => ({
    ...option,
    disabled: option.value === 'relevance' && !auth.isAuthenticated,
  })),
)

const hasFilters = computed(() =>
  Boolean(filters.q || filters.category || filters.courseCode || filters.fileType || filters.tag || filters.uploader),
)

const filterCount = computed(
  () => [filters.q, filters.category, filters.courseCode, filters.fileType, filters.tag, filters.uploader].filter(Boolean).length,
)

/**
 * The tag filter offers what the current page actually contains, in centrality
 * order as the server sent them. Proposal only: no extra request, and every
 * pill is guaranteed to have results behind it.
 */
const tagFacets = computed(() => {
  const seen = new Set<string>()
  for (const item of items.value) {
    for (const tag of item.tags) {
      if (!filters.tag || tag !== filters.tag) seen.add(tag)
      if (seen.size >= 8) return [...seen]
    }
  }
  return [...seen]
})

const ranked = computed(() => filters.sort === 'relevance')
const personalized = computed(() => meta.value?.personalized === true)
const truncated = computed(() => meta.value?.truncated === true)

/** On relevance `total` is the scored window, so it is never shown as a result count. */
const windowNote = computed(() => {
  if (!ranked.value) return ''
  const size = meta.value?.candidateWindow ?? meta.value?.total ?? 0
  if (!size) return ''
  return truncated.value
    ? `Ranked from the first ${size} matches; more exist beyond the window.`
    : `Ranked across ${size} matching ${size === 1 ? 'file' : 'files'}.`
})

const showFeedNotice = computed(() => ranked.value && meta.value !== null)

/** Download + 402 handling is shared with the detail page. */
const { downloadingId, pointsRequired, pointsBalance, pointsOpen, hasAccess, download } = useResourceDownload()

const bookmarks = reactive<Record<string, boolean>>({})
const bookmarking = reactive<Record<string, boolean>>({})

function bookmarked(resource: Resource): boolean {
  return bookmarks[resource.id] ?? resource.viewerHasBookmarked
}

async function toggleBookmark(resource: Resource) {
  if (bookmarking[resource.id]) return
  bookmarking[resource.id] = true
  const next = !bookmarked(resource)
  try {
    if (next) await resourcesApi.bookmark(resource.id)
    else await resourcesApi.unbookmark(resource.id)
    bookmarks[resource.id] = next
    personalization.invalidate()
  } catch (error) {
    toast.add({
      title: 'Bookmark not saved',
      description:
        error instanceof ApiError && error.status === 429
          ? 'Too many changes. Wait a moment.'
          : error instanceof ApiError
            ? error.message
            : 'Try again.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  } finally {
    bookmarking[resource.id] = false
  }
}

function readQuery() {
  return readResourceQuery(route.query as Record<string, string | string[] | null | undefined>, auth.isAuthenticated)
}

function writeQuery(patch: Partial<typeof filters>, resetPage = true) {
  const next = { ...filters, ...patch }
  if (resetPage) next.page = 1
  void router.replace({ path: '/resources', query: buildResourceQuery(next) })
}

async function load() {
  const first = items.value.length === 0
  if (first) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''

  try {
    const page = await resourcesApi.list({
      q: filters.q || undefined,
      category: filters.category || undefined,
      courseCode: filters.courseCode || undefined,
      fileType: filters.fileType ?? undefined,
      tag: filters.tag ?? undefined,
      uploader: filters.uploader || undefined,
      sort: filters.sort,
      page: filters.page,
      limit: PAGE_SIZE,
    })
    items.value = page.data
    meta.value = page.meta
    for (const key of Object.keys(bookmarks)) delete bookmarks[key]
  } catch (error) {
    failed.value = true
    items.value = []
    meta.value = null
    failureMessage.value =
      error instanceof ApiError && error.status === 0
        ? error.message
        : error instanceof ApiError && error.status === 429
          ? 'Too many requests. Wait a moment and try again.'
          : 'The library could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function syncFromRoute() {
  const next = readQuery()
  const changed =
    next.q !== filters.q ||
    next.category !== filters.category ||
    next.courseCode !== filters.courseCode ||
    next.fileType !== filters.fileType ||
    next.tag !== filters.tag ||
    next.uploader !== filters.uploader ||
    next.sort !== filters.sort ||
    next.page !== filters.page

  Object.assign(filters, next)
  if (qDraft.value !== next.q) qDraft.value = next.q
  if (changed || items.value.length === 0) void load()
}

watch(
  () => route.query,
  () => {
    if (route.name !== 'resources') return
    syncFromRoute()
  },
)

/** A ranked page is only valid for the signal set that produced it. */
watch(
  () => personalization.version,
  () => {
    if (route.name === 'resources' && filters.sort === 'relevance') void load()
  },
)

onMounted(() => {
  Object.assign(filters, readQuery())
  qDraft.value = filters.q
  void load()

  phoneQuery = window.matchMedia('(max-width: 639px)')
  syncPhone()
  phoneQuery.addEventListener('change', syncPhone)
})

onBeforeUnmount(() => {
  if (qTimer) clearTimeout(qTimer)
  phoneQuery?.removeEventListener('change', syncPhone)
})

function onSearchInput() {
  if (qTimer) clearTimeout(qTimer)
  qTimer = setTimeout(() => {
    const next = qDraft.value.trim().slice(0, 200)
    if (next !== filters.q) writeQuery({ q: next })
  }, 320)
}

function setSort(sort: ResourceSort) {
  if (sort === 'relevance' && !auth.isAuthenticated) return
  if (sort === filters.sort) return
  writeQuery({ sort })
}

function setFileType(value: ResourceFileType | null) {
  writeQuery({ fileType: value })
}

function clearAll() {
  qDraft.value = ''
  writeQuery({ q: '', category: '', courseCode: '', fileType: null, tag: null, uploader: '' })
}

function goToPage(page: number) {
  writeQuery({ page }, false)
}

function onDownload(resource: Resource) {
  if (!auth.isAuthenticated) {
    void router.push('/login')
    return
  }
  void download(resource)
}

function signIn() {
  void router.push('/login')
}

const emptyKind = computed<'cold' | 'personalized' | 'filtered'>(() => {
  if (hasFilters.value) return 'filtered'
  if (ranked.value && personalized.value) return 'personalized'
  return 'cold'
})

watch(() => [items.value, loading.value], () => reveal.claim(), { flush: 'post' })
</script>

<template>
  <div class="w-full">
    <!-- Page header rides under the shell bar: the title and the primary action never leave -->
    <header
      class="sticky top-[3.25rem] z-20 -mx-4 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-5 lg:-mt-11 lg:px-5"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            Resources
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Notes, past papers and slides shared by students on this campus
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-3">
          <RouterLink
            v-if="auth.isAuthenticated"
            to="/resources/upload"
            class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] shadow-[var(--shadow-primary)]"
          >
            <UIcon name="i-lucide-upload" class="size-4" />
            Upload a file
          </RouterLink>
          <RouterLink
            v-else
            to="/login"
            class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] shadow-[var(--shadow-primary)]"
          >
            Sign in to upload
          </RouterLink>
        </div>
      </div>
    </header>

    <div class="grid gap-x-6 gap-y-6 pt-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside class="lg:sticky lg:top-[9.75rem] lg:self-start">
        <details class="group lg:hidden" :open="hasFilters">
          <summary
            class="tone tcard flex h-[var(--control-h)] cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97] shadow-[var(--shadow-button)]"
          >
            <span class="flex items-center gap-2">
              <UIcon name="i-lucide-sliders-horizontal" class="size-4 text-[var(--ink-10)]" />
              Filter
              <span
                v-if="filterCount"
                class="tnum grid h-[var(--badge-h)] min-w-[var(--badge-h)] place-items-center rounded-full bg-[var(--root-ink-3)] px-1.5 text-[length:var(--text-meta)] leading-none"
              >
                {{ filterCount }}
              </span>
            </span>
            <UIcon name="i-lucide-chevron-down" class="size-4 text-[var(--ink-10)] transition-transform duration-[var(--dur-hover)] ease-[var(--ease-out)] group-open:rotate-180" />
          </summary>
          <div class="mt-3">
            <ResourceFilters
              :category="filters.category"
              :course-code="filters.courseCode"
              :file-type="filters.fileType"
              :tag="filters.tag"
          :tag-options="tagFacets"
              :uploader="filters.uploader"
              @update:category="writeQuery({ category: $event })"
              @update:course-code="writeQuery({ courseCode: $event.trim().slice(0, 20) })"
              @update:file-type="setFileType"
              @update:tag="writeQuery({ tag: $event })"
              @clear-uploader="writeQuery({ uploader: '' })"
              @clear-all="clearAll"
            />
          </div>
        </details>

        <ResourceFilters
          class="hidden lg:block"
          :category="filters.category"
          :course-code="filters.courseCode"
          :file-type="filters.fileType"
          :tag="filters.tag"
          :tag-options="tagFacets"
          :uploader="filters.uploader"
          @update:category="writeQuery({ category: $event })"
          @update:course-code="writeQuery({ courseCode: $event.trim().slice(0, 20) })"
          @update:file-type="setFileType"
          @update:tag="writeQuery({ tag: $event })"
          @clear-uploader="writeQuery({ uploader: '' })"
          @clear-all="clearAll"
        />
      </aside>

      <section class="min-w-0">
        <!-- Sticky the moment the page scrolls: search, order and layout stay reachable -->
        <div class="sticky top-[9rem] z-10 -mx-1 bg-[var(--canvas)]/92 px-1 py-2 backdrop-blur-md">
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
                placeholder="Search titles and descriptions"
                aria-label="Search resources"
                class="h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] pl-9 pr-3 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] [&::-webkit-search-cancel-button]:appearance-none"
                @input="onSearchInput"
                @keydown.enter="onSearchInput"
              />
              <button
                v-if="qDraft"
                type="button"
                class="absolute right-1.5 top-1/2 grid size-[var(--control-h-icon)] ease-[var(--ease-out)] -translate-y-1/2 touch-target place-items-center rounded-full text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.92]"
                aria-label="Clear search"
                @click="qDraft = ''; onSearchInput()"
              >
                <UIcon name="i-lucide-x" class="size-3.5" />
              </button>
            </div>

            <!-- Segmented order: one sliding pill, the chosen option raised -->
            <div
              class="relative flex shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1"
              role="group"
              aria-label="Order results"
            >
              <button
                v-for="option in sortOptions"
                :key="option.value"
                type="button"
                class="relative h-[var(--control-h-pill)] shrink-0 touch-target rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-40"
                :class="filters.sort === option.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] ' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
                :disabled="option.disabled"
                :title="option.disabled ? 'Sign in to see a ranked library' : option.hint"
                :aria-pressed="filters.sort === option.value"
                @click="setSort(option.value)"
              >
                <span class="flex items-center gap-1.5">
                  <UIcon v-if="option.value === 'relevance'" name="i-lucide-sparkles" class="size-3.5" />
                  {{ option.label }}
                </span>
              </button>
            </div>

            <!-- View selector: a presentation choice, so it lives beside search and sort -->
            <div
              class="hidden shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1 sm:flex"
              role="group"
              aria-label="Layout"
            >
              <button
                type="button"
                class="grid size-[var(--control-h-pill)] touch-target place-items-center rounded-full transition-[transform,scale,background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
                :class="view === 'list' ? 'bg-[var(--surface-top)] text-[var(--ink-12)] ' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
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
                :class="view === 'card' ? 'bg-[var(--surface-top)] text-[var(--ink-12)] ' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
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

        <div
          v-if="showFeedNotice"
          class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        >
          <span
            class="tone inline-flex h-[var(--badge-h)] items-center gap-1.5 rounded-full px-2 text-[var(--ink-11)] shadow-[var(--shadow-button)]"
            :class="personalized ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]' : 'bg-[var(--surface-top)]'"
          >
            <UIcon :name="personalized ? 'i-lucide-sparkles' : 'i-lucide-clock'" class="size-3" />
            {{ personalized ? 'For you' : 'Newest first' }}
          </span>
          <span>{{ windowNote }}</span>
          <RouterLink
            v-if="!personalized && auth.isAuthenticated"
            to="/profile/edit"
            class="text-[var(--ink-12)] underline decoration-[color:var(--line)] underline-offset-2 transition-colors duration-[var(--dur-hover)] hover:decoration-current"
          >
            Add interests to improve this
          </RouterLink>
        </div>

        <div
          v-if="loading"
          class="mt-3 flex flex-col gap-3"
          aria-busy="true"
          aria-live="polite"
        >
          <SkeletonList :rows="4" variant="card" leading="square" />
        </div>

        <ErrorState
          v-else-if="failed"
          class="mt-6"
          title="The library could not be loaded"
          :message="failureMessage"
          @retry="load"
        />

        <div v-else-if="items.length === 0" class="mt-6">
          <EmptyState
            v-if="emptyKind === 'filtered'"
            icon="i-lucide-filter-x"
            title="Nothing matches these filters"
            description="Try removing a filter, or clear them all."
            action-label="Clear filters"
            @action="clearAll"
          />
          <EmptyState
            v-else-if="emptyKind === 'personalized'"
            icon="i-lucide-sparkles"
            title="No files in your interest areas yet"
            description="Ranking is built from the tags you follow and what you download. Add a few interests, or upload the first file for this course."
            action-label="Edit interests"
            @action="router.push('/profile/edit')"
          />
          <EmptyState
            v-else
            icon="i-lucide-files"
            title="The library is empty"
            description="Nothing has been uploaded yet. Sharing your notes earns 2 points and gives the next student a head start."
            :action-label="auth.isAuthenticated ? 'Upload the first file' : undefined"
            @action="router.push('/resources/upload')"
          />
        </div>

        <div v-else class="mt-3 transition-opacity duration-200" :class="refreshing ? 'opacity-60' : ''">
          <!-- Phones always get the compact list; the selector only exists above `sm`. -->
          <div v-if="isPhone || view === 'list'" class="flex flex-col gap-3">
            <ResourceListRow
              v-for="item in items"
              :key="item.id"
              :ref="reveal.row"
              :resource="item"
              :authenticated="auth.isAuthenticated"
              :access-granted="hasAccess(item)"
              :downloading="downloadingId === item.id"
              :bookmarking="Boolean(bookmarking[item.id])"
              :bookmarked="bookmarked(item)"
              :compact="isPhone"
              @download="onDownload"
              @bookmark="toggleBookmark"
              @sign-in="signIn"
            />
          </div>
          <div v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <ResourceCard
              v-for="item in items"
              :key="item.id"
              :ref="reveal.row"
              :resource="item"
              :authenticated="auth.isAuthenticated"
              :access-granted="hasAccess(item)"
              :downloading="downloadingId === item.id"
              :bookmarking="Boolean(bookmarking[item.id])"
              :bookmarked="bookmarked(item)"
              @download="onDownload"
              @bookmark="toggleBookmark"
              @sign-in="signIn"
            />
          </div>
          <PaginationBar
            class="mt-6"
            :meta="meta"
            :ranked="ranked"
            :model-value="filters.page"
            label="Resource pages"
            @update:model-value="goToPage"
          />
        </div>
      </section>
    </div>

    <InsufficientPointsDialog
      v-model:open="pointsOpen"
      :required="pointsRequired"
      :balance="pointsBalance"
      @upload="router.push('/resources/upload')"
    />
  </div>
</template>



