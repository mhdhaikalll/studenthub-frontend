<script setup lang="ts">
import SkeletonList from '@/components/common/SkeletonList.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useItemReveal } from '@/composables/useMotion'
import DiscussionCard from '@/components/discussions/DiscussionCard.vue'
import DiscussionFilters from '@/components/discussions/DiscussionFilters.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import { ApiError } from '@/lib/http'
import {
  DISCUSSION_SORTS,
  discussionsApi,
  type Discussion,
  type DiscussionSort,
  type RankedMeta,
} from '@/lib/discussions-api'
import { buildFeedQuery, readFeedQuery } from '@/lib/discussion-query'
import { useAuthStore } from '@/stores/auth'
import { useDiscussionVotes } from '@/stores/discussions'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const votes = useDiscussionVotes()

const PAGE_SIZE = 20
const DEFAULT_SORT: DiscussionSort = auth.isAuthenticated ? 'relevance' : 'recent'

const items = ref<Discussion[]>([])
/** Rows arrive once per new page of records; in-place changes never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => (item as { id?: string }).id ?? '').join('|'))
reveal.follow(() => items.value)
const meta = ref<RankedMeta | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')

const qDraft = ref('')
let qTimer: ReturnType<typeof setTimeout> | null = null

/** Query state is read from the URL only - back, forward and deep links all work. */
const filters = reactive({
  q: '',
  category: '',
  courseCode: '',
  tag: null as string | null,
  author: '' as string,
  sort: DEFAULT_SORT as DiscussionSort,
  page: 1,
})

const sortOptions = computed<{ value: DiscussionSort; label: string; disabled: boolean }[]>(() =>
  DISCUSSION_SORTS.map((option) => ({
    value: option.value,
    label: option.label,
    disabled: option.value === 'relevance' && !auth.isAuthenticated,
  })),
)

const hasFilters = computed(
  () => Boolean(filters.q || filters.category || filters.courseCode || filters.tag || filters.author),
)

const filterCount = computed(
  () => [filters.q, filters.category, filters.courseCode, filters.tag, filters.author].filter(Boolean).length,
)

/** Tags the current page of threads actually carries, in weight order. */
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
    : `Ranked across ${size} matching ${size === 1 ? 'thread' : 'threads'}.`
})

const showFeedNotice = computed(() => ranked.value && meta.value !== null)
const signedOutVoting = computed(() => !auth.isAuthenticated)

function readQuery() {
  return readFeedQuery(route.query as Record<string, string | string[] | null | undefined>, auth.isAuthenticated)
}

function writeQuery(patch: Partial<typeof filters>, resetPage = true) {
  const next = { ...filters, ...patch }
  if (resetPage) next.page = 1
  const query = buildFeedQuery(next)
  void router.replace({ path: '/discussions', query })
}

async function load() {
  const first = items.value.length === 0
  if (first) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''

  try {
    const page = await discussionsApi.list({
      q: filters.q || undefined,
      category: filters.category || undefined,
      courseCode: filters.courseCode || undefined,
      tag: filters.tag ?? undefined,
      author: filters.author || undefined,
      sort: filters.sort,
      page: filters.page,
      limit: PAGE_SIZE,
    })
    items.value = page.data
    meta.value = page.meta
    for (const item of page.data) votes.seed(item.id, item.score, item.viewerVote)
  } catch (error) {
    failed.value = true
    items.value = []
    meta.value = null
    failureMessage.value =
      error instanceof ApiError && error.status === 0
        ? error.message
        : error instanceof ApiError && error.status === 429
          ? 'Too many requests. Wait a moment and try again.'
          : 'The feed could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

/** Mirror URL to local state, then fetch. The URL is the only writer of state. */
function syncFromRoute() {
  const next = readQuery()
  const changed =
    next.q !== filters.q ||
    next.category !== filters.category ||
    next.courseCode !== filters.courseCode ||
    next.tag !== filters.tag ||
    next.author !== filters.author ||
    next.sort !== filters.sort ||
    next.page !== filters.page

  Object.assign(filters, next)
  if (qDraft.value !== next.q) qDraft.value = next.q
  if (changed || items.value.length === 0) void load()
}

watch(
  () => route.query,
  () => {
    if (route.name !== 'discussions') return
    syncFromRoute()
  },
)

onMounted(() => {
  Object.assign(filters, readQuery())
  qDraft.value = filters.q
  void load()
})

onBeforeUnmount(() => {
  if (qTimer) clearTimeout(qTimer)
})

/** Debounced by 320 ms, at least 300 ms per the module contract. */
function onSearchInput() {
  if (qTimer) clearTimeout(qTimer)
  qTimer = setTimeout(() => {
    const next = qDraft.value.trim().slice(0, 200)
    if (next !== filters.q) writeQuery({ q: next })
  }, 320)
}

function setSort(sort: DiscussionSort) {
  if (sort === 'relevance' && !auth.isAuthenticated) return
  if (sort === filters.sort) return
  writeQuery({ sort })
}

function setCategory(value: string) {
  writeQuery({ category: value })
}

function setCourseCode(value: string) {
  writeQuery({ courseCode: value.trim().slice(0, 20) })
}

function setTag(value: string | null) {
  writeQuery({ tag: value })
}

function clearAuthor() {
  writeQuery({ author: '' })
}

function clearAll() {
  qDraft.value = ''
  writeQuery({ q: '', category: '', courseCode: '', tag: null, author: '' })
}

function goToPage(page: number) {
  writeQuery({ page }, false)
}

function onVote(id: string, value: 1 | -1) {
  void votes.vote(id, value)
}

/** Keep the rendered order; only the score column changes. */
const voteModel = (id: string, fallbackScore: number, fallbackVote: number) => {
  const state = votes.stateOf(id)
  return {
    score: state?.score ?? fallbackScore,
    viewerVote: state?.viewerVote ?? fallbackVote,
    pending: state?.pending ?? false,
  }
}

const emptyKind = computed<'cold' | 'personalized' | 'filtered'>(() => {
  if (hasFilters.value) return 'filtered'
  if (ranked.value && personalized.value) return 'personalized'
  return 'cold'
})
</script>

<template>
  <div class="w-full">
    <!-- Page header rides under the shell bar: the title and the primary action never leave -->
    <header
      class="sticky top-[3.25rem] z-20 -mx-5 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-5 py-3 backdrop-blur-md sm:-mx-7 sm:px-7 lg:-mt-11"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            Discussions
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Course questions answered by the people sitting the same exams
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-3">
          <RouterLink
            v-if="auth.isAuthenticated"
            to="/discussions/new"
            class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-square-pen" class="size-4" />
            Ask a question
          </RouterLink>
          <RouterLink
            v-else
            to="/login"
            class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
          >
            Sign in to ask
          </RouterLink>
        </div>
      </div>
    </header>

    <div class="grid gap-x-6 gap-y-6 pt-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside class="lg:sticky lg:top-[9.75rem] lg:self-start">
        <details class="group lg:hidden" :open="hasFilters">
          <summary
            class="tcard flex h-[var(--control-h)] cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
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
            <DiscussionFilters
              :category="filters.category"
              :course-code="filters.courseCode"
              :tag="filters.tag"
          :tag-options="tagFacets"
              :author="filters.author"
              @update:category="setCategory"
              @update:course-code="setCourseCode"
              @update:tag="setTag"
              @clear-author="clearAuthor"
              @clear-all="clearAll"
            />
          </div>
        </details>

        <DiscussionFilters
          class="hidden lg:block"
          :category="filters.category"
          :course-code="filters.courseCode"
          :tag="filters.tag"
          :tag-options="tagFacets"
          :author="filters.author"
          @update:category="setCategory"
          @update:course-code="setCourseCode"
          @update:tag="setTag"
          @clear-author="clearAuthor"
          @clear-all="clearAll"
        />
      </aside>

      <section class="min-w-0">
        <!-- Sticky the moment the page scrolls: search and order stay reachable -->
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
                placeholder="Search titles and posts"
                aria-label="Search discussions"
                class="h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] pl-9 pr-3 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] [&::-webkit-search-cancel-button]:appearance-none"
                @input="onSearchInput"
                @keydown.enter="onSearchInput"
              />
              <button
                v-if="qDraft"
                type="button"
                class="absolute right-1.5 top-1/2 grid size-[var(--control-h-icon)] -translate-y-1/2 touch-target place-items-center rounded-full text-[var(--ink-10)] transition-[background-color,color,scale,transform] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.92]"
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
                :class="
                  filters.sort === option.value
                    ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                    : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
                "
                :disabled="option.disabled"
                :title="option.disabled ? 'Sign in to see a ranked feed' : undefined"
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

        <!-- Feed status: honest about what the order means -->
        <div
          v-if="showFeedNotice"
          class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        >
          <span
            class="inline-flex h-[var(--badge-h)] items-center gap-1.5 rounded-full px-2 text-[var(--ink-11)] shadow-[var(--shadow-button)]"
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

        <div v-if="loading" class="mt-3 flex flex-col gap-3" aria-busy="true" aria-live="polite">
          <SkeletonList :rows="4" variant="card" leading="none" />
        </div>

        <ErrorState
          v-else-if="failed"
          class="mt-6"
          title="The feed could not be loaded"
          :message="failureMessage"
          @retry="load"
        />

        <div v-else-if="items.length === 0" class="mt-6">
          <EmptyState
            v-if="emptyKind === 'filtered'"
            icon="i-lucide-filter-x"
            title="Nothing matches these filters"
            description="Loosen one filter, or clear them to see the whole board again."
            action-label="Clear filters"
            @action="clearAll"
          />
          <EmptyState
            v-else-if="emptyKind === 'personalized'"
            icon="i-lucide-sparkles"
            title="No matches in your interest areas yet"
            description="Ranking is built from the tags you follow and what you read. Add a few interests, or post the first thread."
            action-label="Edit interests"
            @action="router.push('/profile/edit')"
          />
          <EmptyState
            v-else
            icon="i-lucide-messages-square"
            title="No threads yet"
            description="The board is empty. A first question is the fastest way to find the people in your course."
            :action-label="auth.isAuthenticated ? 'Ask the first question' : undefined"
            @action="router.push('/discussions/new')"
          />
        </div>

        <!-- Populated: the thread list itself is unchanged -->
        <div v-else class="mt-3 transition-opacity duration-200" :class="refreshing ? 'opacity-60' : ''">
          <DiscussionCard
            v-for="item in items"
            :ref="reveal.row"
            :key="item.id"
            :discussion="item"
            v-bind="voteModel(item.id, item.score, item.viewerVote)"
            :voted-out="signedOutVoting"
            @vote="onVote"
          />

          <PaginationBar
            class="mt-6"
            :meta="meta"
            :ranked="ranked"
            :model-value="filters.page"
            label="Discussion pages"
            @update:model-value="goToPage"
          />
        </div>
      </section>
    </div>
  </div>
</template>





