<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import SkeletonList from '@/components/common/SkeletonList.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import { useItemReveal } from '@/composables/useMotion'
import ChannelRow from '@/components/workspaces/ChannelRow.vue'
import WorkspaceFilters from '@/components/workspaces/WorkspaceFilters.vue'
import { ApiError } from '@/lib/http'
import { usePersonalizationStore } from '@/stores/personalization'
import {
  buildWorkspaceQuery,
  readWorkspaceQuery,
  type WorkspaceQueryState,
} from '@/lib/workspace-query'
import { WORKSPACE_SCOPES, workspacesApi, type WorkspaceCard } from '@/lib/workspaces-api'
import type { RankedMeta } from '@/lib/discussions-api'

/**
 * 06-workspaces.md §Page 1 — the channel index. The URL is the only writer of
 * filter state, `scope` and `sort` are always sent explicitly, and on the ranked
 * sort `meta.total` is the scored window so it is never shown as a result count.
 */
const route = useRoute()
const router = useRouter()
const personalization = usePersonalizationStore()

const PAGE_SIZE = 20

const state = ref<WorkspaceQueryState>(readWorkspaceQuery({}))
const searchDraft = ref('')
const items = ref<WorkspaceCard[]>([])
/** Rows arrive once per new page of records; in-place changes never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => (item as { id?: string }).id ?? '').join('|'))
reveal.follow(() => items.value)
const meta = ref<RankedMeta | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')
const joiningId = ref<string | null>(null)
const joinError = ref('')

let searchTimer: ReturnType<typeof setTimeout> | null = null

const ranked = computed(() => state.value.sort === 'relevance')
const personalized = computed(() => meta.value?.personalized === true)
const truncated = computed(() => meta.value?.truncated === true)

/** On relevance the count is the window, so the rail says how many were ranked. */
const resultCount = computed(() => {
  if (!meta.value) return null
  if (!ranked.value) return meta.value.total
  return meta.value.candidateWindow ?? meta.value.total
})

const filtersActive = computed(
  () => Boolean(state.value.search || state.value.courseCode || state.value.tag || state.value.visibility),
)

function readRoute(): WorkspaceQueryState {
  return readWorkspaceQuery(route.query as Record<string, string | string[] | null | undefined>)
}

function write(patch: Partial<WorkspaceQueryState>, resetPage = true) {
  const next: WorkspaceQueryState = { ...state.value, ...patch }
  if (resetPage) next.page = 1
  if (patch.search !== undefined) searchDraft.value = patch.search
  void router.replace({ path: '/workspaces', query: buildWorkspaceQuery(next) })
}

async function load() {
  if (items.value.length === 0) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    // Always send scope and sort so the visible tab matches the order.
    const page = await workspacesApi.list({
      search: state.value.search || undefined,
      courseCode: state.value.courseCode || undefined,
      tag: state.value.tag ?? undefined,
      visibility: state.value.visibility ?? undefined,
      scope: state.value.scope,
      sort: state.value.sort,
      page: state.value.page,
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
          : 'The group index could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function syncFromRoute() {
  const next = readRoute()
  const changed = JSON.stringify(next) !== JSON.stringify(state.value)
  state.value = next
  if (searchDraft.value !== next.search) searchDraft.value = next.search
  if (changed || items.value.length === 0) void load()
}

watch(() => route.query, () => {
  if (route.name !== 'workspaces') return
  syncFromRoute()
})

function onSearchInput() {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    const next = searchDraft.value.trim().slice(0, 200)
    if (next !== state.value.search) write({ search: next })
  }, 320)
}

function clearAll() {
  searchDraft.value = ''
  write({ search: '', courseCode: '', tag: null, visibility: null, scope: state.value.scope })
}

function goToPage(page: number) {
  write({ page }, false)
}

async function join(workspace: WorkspaceCard) {
  if (joiningId.value) return
  joiningId.value = workspace.id
  joinError.value = ''
  try {
    await workspacesApi.join(workspace.id)
    // Joining adds tags to affinity: the ranked feed is no longer valid.
    personalization.invalidate()
    void router.push(`/workspaces/${workspace.id}`)
  } catch (error) {
    joinError.value =
      error instanceof ApiError
        ? error.status === 403
          ? 'This group is locked and cannot be joined right now.'
          : error.status === 400
            ? error.message
            : error.status === 404
              ? 'This group is no longer available to join.'
              : error.message
        : 'Could not join. Try again.'
  } finally {
    joiningId.value = null
  }
}

const emptyKind = computed<'filtered' | 'personalized' | 'cold'>(() => {
  if (filtersActive.value) return 'filtered'
  if (state.value.scope !== 'all') return 'filtered'
  if (ranked.value && personalized.value) return 'personalized'
  return 'cold'
})

// A signal change (join, leave, interest edit anywhere) makes the ranked page stale.
watch(
  () => personalization.version,
  () => {
    if (ranked.value && items.value.length) void load()
  },
)

onMounted(() => {
  state.value = readRoute()
  searchDraft.value = state.value.search
  void load()
})

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

const totalPages = computed(() => meta.value?.totalPages ?? 0)
</script>

<template>
  <div class="w-full">
    <header
      class="sticky top-[3.25rem] z-20 -mx-5 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-5 py-3 backdrop-blur-md sm:-mx-7 sm:px-7 lg:-mt-11"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            Groups
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Course groups, study circles and project rooms — each with a live chat
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-3">
          <RouterLink
            to="/workspaces/new"
            class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-plus" class="size-4" />
            Create group
          </RouterLink>
        </div>
      </div>
    </header>

    <div class="grid gap-x-6 gap-y-4 pt-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside class="space-y-3 lg:sticky lg:top-[9.5rem] lg:self-start">
        <!-- Phones: the rail is a disclosure under the scope tabs -->
        <details class="group lg:hidden">
          <summary
            class="tcard flex h-[var(--control-h)] cursor-pointer list-none items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] active:scale-[0.99]"
          >
            <span class="flex items-center gap-2">
              <UIcon name="i-lucide-sliders-horizontal" class="size-4 text-[var(--ink-10)]" />
              Filter
              <span
                v-if="filtersActive"
                class="h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                aria-label="Filters active"
              ></span>
            </span>
            <UIcon name="i-lucide-chevron-down" class="size-4 text-[var(--ink-10)] transition-transform duration-150 group-open:rotate-180" />
          </summary>
          <div class="mt-3">
            <WorkspaceFilters
              :scope="state.scope"
              :search="state.search"
              :course-code="state.courseCode"
              :tag="state.tag"
              :visibility="state.visibility"
              :sort="state.sort"
              :result-count="resultCount"
              :personalized="personalized"
              @update:scope="(value) => write({ scope: value })"
              @update:course-code="(value) => write({ courseCode: value.trim() })"
              @update:tag="(value) => write({ tag: value })"
              @update:visibility="(value) => write({ visibility: value })"
              @update:sort="(value) => write({ sort: value })"
              @clear-all="clearAll"
            />
          </div>
        </details>

        <WorkspaceFilters
          class="hidden lg:flex"
          :scope="state.scope"
          :search="state.search"
          :course-code="state.courseCode"
          :tag="state.tag"
          :visibility="state.visibility"
          :sort="state.sort"
          :result-count="resultCount"
          :personalized="personalized"
          @update:scope="(value) => write({ scope: value })"
          @update:course-code="(value) => write({ courseCode: value.trim() })"
          @update:tag="(value) => write({ tag: value })"
          @update:visibility="(value) => write({ visibility: value })"
          @update:sort="(value) => write({ sort: value })"
          @clear-all="clearAll"
        />
      </aside>

      <section class="min-w-0">
        <!-- Scope is a first-class control on every width: the server's answer depends on it -->
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div class="flex rounded-full bg-[var(--ink-3)] p-1" role="group" aria-label="Group scope">
            <button
              v-for="option in WORKSPACE_SCOPES"
              :key="option.value"
              type="button"
              class="h-[var(--control-h-pill)] rounded-full px-3.5 text-[length:var(--text-body)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
              :class="state.scope === option.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
              :aria-pressed="state.scope === option.value"
              @click="write({ scope: option.value })"
            >
              {{ option.label }}
            </button>
          </div>

          <div class="relative min-w-[12rem] flex-1 sm:max-w-[22rem]">
            <UIcon
              name="i-lucide-search"
              class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--ink-10)]"
            />
            <input
              v-model="searchDraft"
              type="search"
              maxlength="200"
              placeholder="Search groups"
              aria-label="Search groups"
              class="h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] pl-9 pr-3 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] duration-[var(--dur-hover)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] [&::-webkit-search-cancel-button]:appearance-none"
              @input="onSearchInput"
            />
          </div>

          <span class="ml-auto hidden items-center gap-1.5 text-[length:var(--text-meta)] text-[var(--ink-10)] sm:flex">
            <UIcon :name="ranked && personalized ? 'i-lucide-sparkles' : 'i-lucide-list-ordered'" class="size-3.5" />
            {{ state.sort === 'relevance' ? (personalized ? 'For you' : 'For you · add interests') : state.sort === 'active' ? 'Most active' : 'Newest' }}
          </span>
        </div>

        <div
          v-if="ranked && meta"
          class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        >
          <span v-if="resultCount"><span v-if="truncated">Ranked from the first {{ resultCount }} matching groups.</span>
          <span v-else>Ranked across {{ resultCount }} matching {{ resultCount === 1 ? 'group' : 'groups' }}.</span></span>
          <RouterLink
            v-if="!personalized"
            to="/profile/edit"
            class="text-[var(--ink-12)] underline decoration-[color:var(--line)] underline-offset-2 hover:decoration-current"
          >
            Add interests to improve this
          </RouterLink>
        </div>

        <p v-if="joinError" class="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]" role="alert">
          <UIcon name="i-lucide-circle-alert" class="mt-0.5 size-4 shrink-0" />
          {{ joinError }}
        </p>

        <!-- Loading -->
        <div v-if="loading" class="mt-3" aria-busy="true" aria-live="polite">
          <SkeletonList :rows="6" variant="ruled" leading="index" />
        </div>

        <ErrorState
          v-else-if="failed"
          class="mt-6"
          title="The group index could not be loaded"
          :message="failureMessage"
          @retry="load"
        />

        <div v-else-if="items.length === 0" class="mt-4">
          <EmptyState
            v-if="emptyKind === 'filtered'"
            icon="i-lucide-filter-x"
            title="Nothing matches this scope and filter"
            description="Try Mine or All, or clear the filters to see every group you can reach."
            action-label="Clear filters"
            @action="clearAll"
          />
          <EmptyState
            v-else-if="emptyKind === 'personalized'"
            icon="i-lucide-sparkles"
            title="No groups in your interest areas yet"
            description="Ranking uses the tags you follow. Add interests, or start the group your course is missing."
            action-label="Edit interests"
            @action="router.push('/profile/edit')"
          />
          <EmptyState
            v-else
            icon="i-lucide-users"
            title="No groups yet"
            description="A group is where a course question becomes a working room. Start one for your project or study circle."
            action-label="Create a group"
            @action="router.push('/workspaces/new')"
          />
        </div>

        <!-- Populated: a ruled index, no cards inside cards -->
        <template v-else>
          <div class="mt-3 transition-opacity duration-200" :class="refreshing ? 'opacity-60' : ''">
            <div class="flex items-center justify-between gap-3 rounded-t-[var(--radius-container)] border-[length:var(--hairline)] border-b border-[color:var(--line)] bg-[var(--surface-top)] px-4 py-2">
              <span class="text-[13px] uppercase tracking-[0.12em] text-[var(--ink-10)]">
                Index · {{ items.length }} shown
              </span>
            </div>
            <ul class="overflow-hidden rounded-b-[var(--radius-container)] border-[length:var(--hairline)] border-t-0 border-[color:var(--line)] bg-[var(--surface-top)]">
              <ChannelRow
                v-for="(workspace, index) in items"
                :ref="reveal.row"
                :key="workspace.id"
                :workspace="workspace"
                :index="(state.page - 1) * PAGE_SIZE + index"
                :joining="joiningId === workspace.id"
                @join="join"
              />
            </ul>
          </div>

          <PaginationBar
            v-if="totalPages > 1"
            class="mt-5"
            :meta="meta"
            :ranked="ranked"
            :model-value="state.page"
            label="Group index pages"
            @update:model-value="goToPage"
          />
        </template>
      </section>
    </div>
  </div>
</template>






