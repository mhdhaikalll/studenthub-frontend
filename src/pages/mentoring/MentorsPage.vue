<script setup lang="ts">
import SkeletonList from '@/components/common/SkeletonList.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import { useItemReveal } from '@/composables/useMotion'
import MentorCardView from '@/components/mentoring/MentorCardView.vue'
import MentorFilters from '@/components/mentoring/MentorFilters.vue'
import { ApiError } from '@/lib/http'
import {
  MENTOR_SORTS,
  mentoringApi,
  type MentorCard,
  type MentorSort,
} from '@/lib/mentoring-api'
import { buildMentorQuery, emptyMentorQuery, hasMentorFilter, readMentorQuery } from '@/lib/mentor-query'
import type { RankedMeta } from '@/lib/discussions-api'
import { useAuthStore } from '@/stores/auth'
import { usePersonalizationStore } from '@/stores/personalization'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const personalization = usePersonalizationStore()

const PAGE_SIZE = 20
const SUGGESTED_LIMIT = 4

const items = ref<MentorCard[]>([])
const meta = ref<RankedMeta | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')

const suggested = ref<MentorCard[]>([])
const suggestedFailed = ref(false)

const qDraft = ref('')
let qTimer: ReturnType<typeof setTimeout> | null = null

const filters = reactive(readMentorQuery({}, auth.isAuthenticated))

const sortOptions = computed(() =>
  MENTOR_SORTS.map((option) => ({
    ...option,
    disabled:
      (option.value === 'relevance' && !auth.isAuthenticated) || filters.hasCapacity,
  })),
)

const filterCount = computed(
  () =>
    [
      filters.program,
      filters.year,
      filters.level,
      filters.expertise,
      filters.course,
      filters.minRating,
      filters.hasCapacity,
      filters.availableWeekday,
    ].filter((value) => value !== null && value !== '' && value !== false).length,
)

const ranked = computed(() => filters.sort === 'relevance')
const personalized = computed(() => meta.value?.personalized === true)
const truncated = computed(() => meta.value?.truncated === true)
const hasFilters = computed(() => hasMentorFilter(filters))

/**
 * On relevance the server reports the real table count in `total`, but the
 * scored window is what was ranked, so the label says "ranked from" instead of
 * claiming an exhaustive result set. `meta.total` is never printed as an exact
 * count on a ranked page.
 */
const windowNote = computed(() => {
  if (!ranked.value) return ''
  if (!meta.value) return ''
  const size = meta.value.candidateWindow ?? 0
  if (!size) return ''
  return truncated.value
    ? `Ranked from the first ${size} matching mentors; more exist beyond that window.`
    : `Ranked across ${size} matching ${size === 1 ? 'mentor' : 'mentors'}.`
})

const showSuggested = computed(
  () => auth.isAuthenticated && !hasFilters.value && suggested.value.length > 0,
)

function readQuery() {
  return readMentorQuery(route.query as Record<string, string | string[] | null | undefined>, auth.isAuthenticated)
}

function writeQuery(patch: Partial<typeof filters>, resetPage = true) {
  const next = { ...filters, ...patch }
  if (resetPage) next.page = 1
  // A capacity search ignores relevance: the tab must follow the real order.
  if (next.hasCapacity) next.sort = 'recent'
  void router.replace({ path: '/mentors', query: buildMentorQuery(next) })
}

async function load() {
  const first = items.value.length === 0
  if (first) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''

  try {
    const page = await mentoringApi.discover({
      search: filters.search || undefined,
      program: filters.program || undefined,
      year: filters.year ?? undefined,
      level: filters.level ?? undefined,
      expertise: filters.expertise ?? undefined,
      course: filters.course || undefined,
      minRating: filters.minRating ?? undefined,
      hasCapacity: filters.hasCapacity || undefined,
      availableWeekday: filters.availableWeekday ?? undefined,
      availableAfter: filters.availableAfter || undefined,
      availableBefore: filters.availableBefore || undefined,
      sort: filters.sort,
      page: filters.page,
      limit: PAGE_SIZE,
    })
    items.value = page.data
    meta.value = page.meta
  } catch (error) {
    failed.value = true
    items.value = []
    meta.value = null
    failureMessage.value =
      error instanceof ApiError && error.status === 0
        ? error.message
        : error instanceof ApiError && error.status === 429
          ? 'Too many requests. Wait a moment and try again.'
          : error instanceof ApiError && error.status === 400
            ? 'One of these filters is not valid. Reset them and try again.'
            : 'The mentor list could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

async function loadSuggested() {
  if (!auth.isAuthenticated) {
    suggested.value = []
    return
  }
  suggestedFailed.value = false
  try {
    suggested.value = await mentoringApi.recommended(SUGGESTED_LIMIT)
  } catch {
    suggestedFailed.value = true
    suggested.value = []
  }
}

function syncFromRoute() {
  const next = readQuery()
  const changed =
    next.search !== filters.search ||
    next.program !== filters.program ||
    next.year !== filters.year ||
    next.level !== filters.level ||
    next.expertise !== filters.expertise ||
    next.course !== filters.course ||
    next.minRating !== filters.minRating ||
    next.hasCapacity !== filters.hasCapacity ||
    next.availableWeekday !== filters.availableWeekday ||
    next.availableAfter !== filters.availableAfter ||
    next.availableBefore !== filters.availableBefore ||
    next.sort !== filters.sort ||
    next.page !== filters.page

  Object.assign(filters, next)
  if (qDraft.value !== next.search) qDraft.value = next.search
  if (changed || items.value.length === 0) void load()
}

watch(
  () => route.query,
  () => {
    if (route.name !== 'mentors') return
    syncFromRoute()
  },
)

watch(
  () => personalization.version,
  () => {
    if (route.name === 'mentors' && filters.sort === 'relevance') {
      void load()
      void loadSuggested()
    }
  },
)

/** Rows arrive once per new page of records; in-place changes never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => (item as { id?: string }).id ?? '').join('|'))
reveal.follow(() => items.value)

onMounted(() => {
  Object.assign(filters, readQuery())
  qDraft.value = filters.search
  void load()
  void loadSuggested()
})

onBeforeUnmount(() => {
  if (qTimer) clearTimeout(qTimer)
})

function onSearchInput() {
  if (qTimer) clearTimeout(qTimer)
  qTimer = setTimeout(() => {
    const next = qDraft.value.trim().slice(0, 200)
    if (next !== filters.search) writeQuery({ search: next })
  }, 320)
}

function setSort(sort: MentorSort) {
  if (sort === 'relevance' && !auth.isAuthenticated) return
  if (filters.hasCapacity) return
  if (sort === filters.sort) return
  writeQuery({ sort })
}

function patch(next: Partial<typeof filters>) {
  writeQuery(next)
}

function clearAll() {
  qDraft.value = ''
  const empty = emptyMentorQuery(auth.isAuthenticated)
  writeQuery({ ...empty, sort: filters.sort })
}

function goToPage(page: number) {
  writeQuery({ page }, false)
}

const emptyKind = computed<'cold' | 'personalized' | 'filtered'>(() => {
  if (hasFilters.value) return 'filtered'
  if (ranked.value) return 'personalized'
  return 'cold'
})

</script>

<template>
  <div class="w-full">
    <!-- Page header rides under the shell bar: the title and its action never leave -->
    <header
      class="sticky top-[3.25rem] z-20 -mx-5 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-5 py-3 backdrop-blur-md sm:-mx-7 sm:px-7 lg:-mt-11"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            Mentors
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Senior students who have sat the paper you are stuck on
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-3">
          <RouterLink
            v-if="auth.isAuthenticated"
            to="/mentoring/profile"
            class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-heart-handshake" class="size-4" />
            Become a mentor
          </RouterLink>
        </div>
      </div>
    </header>

    <div class="grid gap-x-6 gap-y-6 pt-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside class="lg:sticky lg:top-[9.75rem] lg:self-start">
        <details class="group lg:hidden" :open="hasFilters">
          <summary
            class="tone tcard flex h-[var(--control-h)] cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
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
            <UIcon
              name="i-lucide-chevron-down"
              class="size-4 text-[var(--ink-10)] transition-transform duration-[var(--dur-hover)] ease-[var(--ease-out)] group-open:rotate-180"
            />
          </summary>
          <div class="mt-3">
            <MentorFilters :state="filters" :authenticated="auth.isAuthenticated" @patch="patch" @clear-all="clearAll" />
          </div>
        </details>

        <MentorFilters
          class="hidden lg:block"
          :state="filters"
          :authenticated="auth.isAuthenticated"
          @patch="patch"
          @clear-all="clearAll"
        />
      </aside>

      <section class="min-w-0">
        <!-- Sticky the moment the page scrolls: search and order stay reachable -->
        <div class="sticky top-[9rem] z-10 -mx-1 bg-[var(--canvas)]/92 px-1 py-2 backdrop-blur-md">
          <div class="flex flex-wrap items-center gap-3">
            <div class="relative min-w-0 flex-1 basis-[12rem]">
              <UIcon
                name="i-lucide-search"
                class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--ink-10)]"
              />
              <input
                v-model="qDraft"
                type="search"
                maxlength="200"
                placeholder="Name, subject, or their usual hours"
                aria-label="Search mentors"
                class="h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] pl-9 pr-3 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] [&::-webkit-search-cancel-button]:appearance-none"
                @input="onSearchInput"
                @keydown.enter="onSearchInput"
              />
              <button
                v-if="qDraft"
                type="button"
                class="absolute right-1.5 top-1/2 grid size-[var(--control-h-icon)] -translate-y-1/2 touch-target place-items-center rounded-full text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.92]"
                aria-label="Clear search"
                @click="qDraft = ''; onSearchInput()"
              >
                <UIcon name="i-lucide-x" class="size-3.5" />
              </button>
            </div>

            <!-- Segmented order: one raised pill behind the chosen option -->
            <div
              class="relative flex shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1"
              role="group"
              aria-label="Order mentors"
            >
              <button
                v-for="option in sortOptions"
                :key="option.value"
                type="button"
                class="relative h-[var(--control-h-pill)] shrink-0 touch-target rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-40"
                :class="
                  filters.sort === option.value
                    ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                    : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
                "
                :disabled="option.disabled"
                :title="
                  filters.hasCapacity
                    ? 'A capacity search is always newest first'
                    : option.disabled
                      ? 'Sign in to see a ranked list'
                      : option.hint
                "
                :aria-pressed="filters.sort === option.value"
                @click="setSort(option.value)"
              >
                <span class="flex items-center gap-1.5">
                  <UIcon v-if="option.value === 'relevance'" name="i-lucide-sparkles" class="size-3.5" />
                  {{ option.label }}
                </span>
              </button>
            </div>
          </div>
        </div>

        <div
          v-if="ranked && meta"
          class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        >
          <span
            class="tone inline-flex h-[var(--badge-h)] items-center gap-1.5 rounded-full px-2 shadow-[var(--shadow-button)]"
            :class="personalized ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]' : 'bg-[var(--surface-top)] text-[var(--ink-11)]'"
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

        <p
          v-if="filters.hasCapacity"
          class="mt-2 flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        >
          <UIcon name="i-lucide-filter" class="size-3.5" />
          Showing only mentors with a free place, newest first.
        </p>

        <!-- Loading -->
        <div v-if="loading" class="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3" aria-busy="true" aria-live="polite">
          <SkeletonList :rows="6" variant="card" leading="circle" />
        </div>

        <ErrorState
          v-else-if="failed"
          class="mt-6"
          title="The mentor list could not be loaded"
          :message="failureMessage"
          @retry="load"
        />

        <div v-else-if="items.length === 0" class="mt-6">
          <EmptyState
            v-if="emptyKind === 'filtered'"
            icon="i-lucide-filter-x"
            title="No mentors match these filters"
            description="Loosen the level, the day, or the minimum rating. Clearing everything returns the whole list."
            action-label="Clear filters"
            @action="clearAll"
          />
          <EmptyState
            v-else-if="emptyKind === 'personalized'"
            icon="i-lucide-sparkles"
            title="No matches in your interest areas yet"
            description="Ranking is built from the expertise tags you follow. Add a few interests, or browse newest first."
            action-label="Edit interests"
            @action="router.push('/profile/edit')"
          />
          <EmptyState
            v-else
            icon="i-lucide-heart-handshake"
            title="No mentors listed yet"
            description="Nobody has published a mentoring profile on this campus. If you know a course well, you are probably the right first mentor."
            action-label="Become a mentor"
            @action="router.push('/mentoring/profile')"
          />
        </div>

        <div v-else class="mt-3 transition-opacity duration-200" :class="refreshing ? 'opacity-60' : ''">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            <MentorCardView
              v-for="mentor in items"
              :key="mentor.id"
              :ref="reveal.row"
              :mentor="mentor"
              :weighted="ranked && personalized"
            />
          </div>

          <PaginationBar
            class="mt-6"
            :meta="meta"
            :ranked="ranked"
            :model-value="filters.page"
            label="Mentor pages"
            @update:model-value="goToPage"
          />
        </div>

        <!-- Suggestions are a separate signal, so they live apart from the list -->
        <section v-if="showSuggested" class="mt-9 border-t border-[color:var(--line)] pt-6" aria-labelledby="suggested-mentors">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="suggested-mentors" class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">
              Suggested for you
            </h2>
            <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              From your interests and recent activity. A different signal from the list above.
            </p>
          </div>
          <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
            <MentorCardView v-for="mentor in suggested" :key="`suggested-${mentor.id}`" :mentor="mentor" weighted />
          </div>
        </section>
      </section>
    </div>
  </div>
</template>










