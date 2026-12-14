<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonList from '@/components/common/SkeletonList.vue'
import ChannelRow from '@/components/workspaces/ChannelRow.vue'
import { useItemReveal } from '@/composables/useMotion'
import { ApiError } from '@/lib/http'
import { workspacesApi, type WorkspaceCard, type WorkspaceRole } from '@/lib/workspaces-api'
import { useAuthStore } from '@/stores/auth'
import { usePersonalizationStore } from '@/stores/personalization'

/**
 * Joined groups: every workspace the viewer belongs to, in one place. Built from
 * `GET /workspaces?scope=member`, read page by page up to a bound, then searched
 * and filtered by role on the client — the same shape as Saved.
 */
const router = useRouter()
const auth = useAuthStore()
const personalization = usePersonalizationStore()

type ViewMode = 'list' | 'card'
type RoleFilter = 'all' | WorkspaceRole

const VIEW_KEY = 'studenthub.joined.view'
const PAGE_SIZE = 20
const MAX_PAGES = 10

const items = ref<WorkspaceCard[]>([])
const truncated = ref(false)
const loaded = ref(false)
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

const filters = reactive({ q: '', role: 'all' as RoleFilter })
const qDraft = ref('')
let qTimer: ReturnType<typeof setTimeout> | null = null
let cancelled = false

const counts = computed(() => {
  const result = { all: items.value.length, OWNER: 0, ADMIN: 0, MEMBER: 0 }
  for (const item of items.value) if (item.viewerRole) result[item.viewerRole] += 1
  return result
})

const roleOptions = computed(() => [
  { value: 'all' as const, label: 'All', count: counts.value.all },
  { value: 'OWNER' as const, label: 'Owned', count: counts.value.OWNER },
  { value: 'ADMIN' as const, label: 'Admin', count: counts.value.ADMIN },
  { value: 'MEMBER' as const, label: 'Member', count: counts.value.MEMBER },
])

const query = computed(() => filters.q.trim().toLowerCase())

const filtered = computed(() =>
  items.value.filter((item) => {
    if (filters.role !== 'all' && item.viewerRole !== filters.role) return false
    if (!query.value) return true
    return (
      item.name.toLowerCase().includes(query.value) ||
      item.description.toLowerCase().includes(query.value) ||
      (item.courseCode ?? '').toLowerCase().includes(query.value) ||
      item.owner.fullName.toLowerCase().includes(query.value) ||
      item.tags.some((tag) => tag.toLowerCase().includes(query.value))
    )
  }),
)

const hasFilters = computed(() => Boolean(filters.q || filters.role !== 'all'))

const reveal = useItemReveal(() => filtered.value.map((item) => item.id).join('|'))
reveal.follow(() => filtered.value)

function roleLabel(role: WorkspaceRole | null): string {
  if (role === 'OWNER') return 'Owner'
  if (role === 'ADMIN') return 'Admin'
  if (role === 'MEMBER') return 'Member'
  return ''
}

async function load() {
  if (!auth.isAuthenticated) {
    loading.value = false
    return
  }

  if (!loaded.value) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  cancelled = false

  try {
    const collected: WorkspaceCard[] = []
    let page = 1
    let totalPages = 1
    do {
      const result = await workspacesApi.list({ scope: 'member', sort: 'recent', page, limit: PAGE_SIZE })
      if (cancelled) return
      // The member scope can still carry a row the viewer has since left; keep only real memberships.
      collected.push(...result.data.filter((item) => item.viewerIsMember))
      totalPages = result.meta?.totalPages ?? 1
      page += 1
    } while (page <= totalPages && page <= MAX_PAGES)

    items.value = collected
    truncated.value = totalPages > MAX_PAGES
    loaded.value = true
  } catch (error) {
    failed.value = true
    items.value = []
    failureMessage.value =
      error instanceof ApiError && error.status === 0
        ? error.message
        : error instanceof ApiError && error.status === 429
          ? 'Too many requests. Wait a moment and try again.'
          : 'Your groups could not be loaded. Try again.'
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

/** A join or leave anywhere else changes what belongs on this page. */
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
  filters.role = 'all'
}
</script>

<template>
  <div class="w-full">
    <header
      class="sticky top-[3.25rem] z-20 -mx-4 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-5 lg:-mt-11 lg:px-5"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            Joined groups
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Every group you belong to, in one place
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-3">
          <RouterLink
            to="/workspaces"
            class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-users" class="size-4" />
            Browse groups
          </RouterLink>
        </div>
      </div>
    </header>

    <div v-if="!auth.isAuthenticated" class="mt-6">
      <EmptyState
        icon="i-lucide-users"
        title="Sign in to see your groups"
        description="Joined groups collects every course group, study circle and project room you belong to."
        action-label="Sign in"
        @action="router.push('/login')"
      />
    </div>

    <div v-else class="pt-5">
      <!-- Toolbar: search, role, layout. Same shape as Saved. -->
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
              placeholder="Search your groups"
              aria-label="Search joined groups"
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

          <div class="relative flex shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1" role="group" aria-label="Your role">
            <button
              v-for="option in roleOptions"
              :key="option.value"
              type="button"
              class="relative flex h-[var(--control-h-pill)] shrink-0 touch-target items-center gap-1.5 rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                filters.role === option.value
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="filters.role === option.value"
              @click="filters.role = option.value"
            >
              {{ option.label }}
              <span class="tnum text-[var(--ink-10)]">{{ option.count }}</span>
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

      <div
        v-if="truncated"
        class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
      >
        <UIcon name="i-lucide-scan-search" class="size-3.5" />
        <span>Showing your {{ items.length }} most recent groups. Use Mine on the Groups page to see the rest.</span>
      </div>

      <div v-if="loading" class="mt-3" aria-busy="true" aria-live="polite">
        <SkeletonList :rows="5" variant="ruled" leading="index" />
      </div>

      <ErrorState
        v-else-if="failed"
        class="mt-6"
        title="Your groups could not be loaded"
        :message="failureMessage"
        @retry="load"
      />

      <div v-else-if="items.length === 0" class="mt-6">
        <EmptyState
          icon="i-lucide-users"
          title="You have not joined a group yet"
          description="Join a course group or study circle, or start your own, and it will appear here."
          action-label="Browse groups"
          @action="router.push('/workspaces')"
        />
      </div>

      <div v-else-if="filtered.length === 0" class="mt-6">
        <EmptyState
          icon="i-lucide-filter-x"
          title="Nothing matches here"
          description="Try another role, or clear what you typed."
          action-label="Clear filters"
          @action="clearFilters"
        />
      </div>

      <div v-else class="mt-3 transition-opacity duration-200" :class="refreshing ? 'opacity-60' : ''">
        <!-- Phones always get the compact list. -->
        <ul
          v-if="isPhone || view === 'list'"
          class="overflow-hidden rounded-[var(--radius-container)] border-[length:var(--hairline)] border-[color:var(--line)] bg-[var(--surface-top)]"
        >
          <ChannelRow
            v-for="(workspace, index) in filtered"
            :key="workspace.id"
            :ref="reveal.row"
            :workspace="workspace"
            :index="index"
          />
        </ul>

        <div v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <RouterLink
            v-for="workspace in filtered"
            :key="workspace.id"
            :ref="reveal.row"
            :to="`/workspaces/${workspace.id}`"
            class="tone tcard group flex flex-col gap-3 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.99]"
            :aria-label="`Open ${workspace.name}`"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <p class="truncate text-[length:var(--text-body)] font-semibold leading-[var(--leading-body)] text-[var(--ink-12)]">
                  {{ workspace.name }}
                </p>
                <p
                  v-if="workspace.courseCode"
                  class="mt-0.5 font-mono text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]"
                >
                  {{ workspace.courseCode }}
                </p>
              </div>
              <span
                v-if="workspace.viewerRole"
                class="shrink-0 rounded-full px-2 py-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)]"
                :class="
                  workspace.viewerRole === 'OWNER'
                    ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                    : workspace.viewerRole === 'ADMIN'
                      ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]'
                      : 'bg-[var(--ink-3)] text-[var(--ink-11)]'
                "
              >
                {{ roleLabel(workspace.viewerRole) }}
              </span>
            </div>

            <p
              v-if="workspace.description"
              class="line-clamp-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]"
            >
              {{ workspace.description }}
            </p>

            <div class="mt-auto flex items-center gap-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              <span class="tnum inline-flex items-center gap-1">
                <UIcon name="i-lucide-users" class="size-3.5" />
                {{ workspace._count.members }} {{ workspace._count.members === 1 ? 'member' : 'members' }}
              </span>
              <span class="tnum inline-flex items-center gap-1">
                <UIcon name="i-lucide-message-square" class="size-3.5" />
                {{ workspace._count.messages }}
              </span>
              <UIcon
                v-if="workspace.isLocked"
                name="i-lucide-lock"
                class="size-3.5 text-[var(--signal)]"
                aria-label="Locked"
              />
              <span class="ml-auto inline-flex items-center gap-1 text-[var(--ink-11)] group-hover:text-[var(--ink-12)]">
                Open
                <UIcon name="i-lucide-arrow-right" class="size-3.5" />
              </span>
            </div>
          </RouterLink>
        </div>
      </div>

      <p
        v-if="!loading && !failed && filtered.length > 0 && hasFilters"
        class="mt-6 text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
      >
        {{ filtered.length }} of {{ items.length }} shown ·
        <button
          type="button"
          class="text-[var(--ink-12)] underline decoration-[color:var(--line)] underline-offset-2 hover:decoration-current"
          @click="clearFilters"
        >
          Clear filters
        </button>
      </p>
    </div>
  </div>
</template>
