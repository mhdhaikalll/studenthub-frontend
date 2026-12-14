<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import SkeletonList from '@/components/common/SkeletonList.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { useItemReveal } from '@/composables/useMotion'
import StatusChip from '@/components/mentoring/StatusChip.vue'
import { ApiError } from '@/lib/http'
import {
  mentoringApi,
  type MentoringRequest,
  type RequestStatus,
} from '@/lib/mentoring-api'
import { REQUEST_STATUS, counterpart } from '@/lib/mentoring-status'
import { within24Hours } from '@/lib/mentoring-time'
import { useMentoringStore } from '@/stores/mentoring'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const mentoring = useMentoringStore()

const PAGE_SIZE = 20

type RoleTab = 'all' | 'mentor' | 'mentee'
const VALID_STATUS: RequestStatus[] = ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'EXPIRED']

const role = ref<RoleTab>('all')
const status = ref<RequestStatus | null>(null)
const page = ref(1)

const items = ref<MentoringRequest[]>([])

/** Rows arrive once per new page of records; in-place changes never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => (item as { id?: string }).id ?? '').join('|'))
reveal.follow(() => items.value)
const meta = ref<{ page: number; limit: number; total: number; totalPages: number } | null>(null)
const loading = ref(true)
const failed = ref(false)
const failureMessage = ref('')
const busyId = ref<string | null>(null)

const stats = computed(() => mentoring.stats)

const roleTabs: { value: RoleTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mentor', label: 'Incoming' },
  { value: 'mentee', label: 'Outgoing' },
]

const statusFilters: (RequestStatus | null)[] = [null, ...VALID_STATUS]

function readQuery() {
  const rawRole = typeof route.query.role === 'string' ? route.query.role : 'all'
  role.value = rawRole === 'mentor' || rawRole === 'mentee' ? rawRole : 'all'
  const rawStatus = typeof route.query.status === 'string' ? route.query.status.toUpperCase() : ''
  status.value = VALID_STATUS.includes(rawStatus as RequestStatus) ? (rawStatus as RequestStatus) : null
  page.value = Math.max(1, Number.parseInt(String(route.query.page ?? '1'), 10) || 1)
}

function writeQuery(patch: { role?: RoleTab; status?: RequestStatus | null; page?: number }) {
  const next = {
    role: patch.role ?? role.value,
    status: patch.status === undefined ? status.value : patch.status,
    page: patch.page ?? 1,
  }
  const query: Record<string, string> = {}
  if (next.role !== 'all') query.role = next.role
  if (next.status) query.status = next.status
  if (next.page > 1) query.page = String(next.page)
  void router.replace({ path: '/mentoring/requests', query })
}

async function load() {
  loading.value = items.value.length === 0
  failed.value = false
  failureMessage.value = ''
  try {
    const result = await mentoringApi.requests({
      role: role.value,
      status: status.value ?? undefined,
      page: page.value,
      limit: PAGE_SIZE,
    })
    items.value = result.data
    meta.value = result.meta
  } catch (error) {
    failed.value = true
    items.value = []
    meta.value = null
    failureMessage.value =
      error instanceof ApiError && error.status === 429
        ? 'Too many requests. Wait a moment and try again.'
        : 'Your requests could not be loaded. Try again.'
  } finally {
    loading.value = false
  }
}

async function decide(request: MentoringRequest, action: 'ACCEPT' | 'CANCEL') {
  if (busyId.value) return
  busyId.value = request.id
  try {
    const updated = await mentoringApi.decideRequest(request.id, { action })
    items.value = items.value.map((row) => (row.id === updated.id ? updated : row))
    await mentoring.loadStats()
    if (action === 'ACCEPT' && updated.workspace) {
      toast.add({
        title: 'Request accepted',
        description: 'The program and its private chat are ready.',
        color: 'primary',
        icon: 'i-lucide-check',
      })
      void router.push(`/mentoring/spaces/${updated.workspace.id}`)
      return
    }
    toast.add({ title: 'Request cancelled', color: 'primary', icon: 'i-lucide-ban' })
    void load()
  } catch (error) {
    // 409 means somebody already acted: refetch the authoritative list.
    if (error instanceof ApiError && error.status === 409) {
      toast.add({
        title: 'That request changed',
        description: error.message,
        color: 'error',
        icon: 'i-lucide-refresh-cw',
      })
      void load()
      void mentoring.loadStats()
    } else {
      toast.add({
        title: 'Action failed',
        description: error instanceof ApiError ? error.message : 'Try again in a moment.',
        color: 'error',
        icon: 'i-lucide-circle-alert',
      })
    }
  } finally {
    busyId.value = null
  }
}

onMounted(() => {
  readQuery()
  void load()
  void mentoring.loadStats()
})

watch(
  () => route.query,
  () => {
    if (route.name !== 'mentoring-requests') return
    const before = `${role.value}|${status.value}|${page.value}`
    readQuery()
    if (`${role.value}|${status.value}|${page.value}` !== before) void load()
  },
)
</script>

<template>
  <div class="w-full">
    <header
      class="sticky top-[3.25rem] z-20 -mx-5 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-5 py-3 backdrop-blur-md sm:-mx-7 sm:px-7 lg:-mt-11"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            Requests
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Every ask between you and a mentor, in both directions
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <RouterLink
            to="/mentoring/spaces"
            class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-sparkles" class="size-4" />
            Mentoring spaces
          </RouterLink>
        </div>
      </div>
    </header>

    <div class="pt-5">
      <!-- Stats: the four numbers the server keeps, fetched once per visit -->
      <dl class="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-container)] bg-[color:var(--line)] shadow-[var(--shadow-card)] sm:grid-cols-4">
        <div class="bg-[var(--surface-top)] px-4 py-3.5">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Waiting on you</dt>
          <dd class="tnum mt-1 text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">
            {{ stats?.pendingIncoming ?? '—' }}
          </dd>
        </div>
        <div class="bg-[var(--surface-top)] px-4 py-3.5">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Waiting on them</dt>
          <dd class="tnum mt-1 text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">
            {{ stats?.pendingOutgoing ?? '—' }}
          </dd>
        </div>
        <div class="bg-[var(--surface-top)] px-4 py-3.5">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Active programs</dt>
          <dd class="tnum mt-1 text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">
            {{ stats?.activeMentorships ?? '—' }}
          </dd>
        </div>
        <div class="bg-[var(--surface-top)] px-4 py-3.5">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Finished</dt>
          <dd class="tnum mt-1 text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">
            {{ stats?.completedMentorships ?? '—' }}
          </dd>
        </div>
      </dl>

      <!-- Tabs and status filters travel together: both are the same query -->
      <div class="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div class="relative flex items-center rounded-full bg-[var(--ink-3)] p-1" role="tablist" aria-label="Direction">
          <button
            v-for="tab in roleTabs"
            :key="tab.value"
            type="button"
            role="tab"
            class="h-[var(--control-h-pill)] rounded-full px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
            :class="role === tab.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
            :aria-selected="role === tab.value"
            @click="writeQuery({ role: tab.value })"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="option in statusFilters"
            :key="option ?? 'all'"
            type="button"
            class="inline-flex h-[var(--control-h-pill)] items-center rounded-full px-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] transition-[background-color,color,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
            :class="status === option ? 'bg-[var(--ink-4)] text-[var(--ink-12)]' : 'text-[var(--ink-11)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]'"
            :aria-pressed="status === option"
            @click="writeQuery({ status: option })"
          >
            {{ option ? REQUEST_STATUS[option].label : 'Any status' }}
          </button>
        </div>
      </div>

      <div v-if="loading" class="mt-4 space-y-2.5" aria-busy="true" aria-live="polite">
        <SkeletonList :rows="5" variant="card" leading="circle" />
      </div>

      <ErrorState
        v-else-if="failed"
        class="mt-6"
        title="Your requests could not be loaded"
        :message="failureMessage"
        @retry="load"
      />

      <div v-else-if="items.length === 0" class="mt-6">
        <EmptyState
          v-if="status || role !== 'all'"
          icon="i-lucide-inbox"
          title="Nothing with this filter"
          :description="role === 'mentor' ? 'No one has asked you under this status yet.' : role === 'mentee' ? 'You have not sent a request with this status.' : 'No request matches this status.'"
          action-label="Show all requests"
          @action="writeQuery({ role: 'all', status: null })"
        />
        <EmptyState
          v-else
          icon="i-lucide-hand-heart"
          title="No requests yet"
          description="Requests you send to a mentor and requests students send you both appear here, with the decision each one is waiting for."
          action-label="Find a mentor"
          @action="router.push('/mentors')"
        />
      </div>

      <ul v-else class="mt-4 space-y-2.5">
        <li
          v-for="request in items"
          :key="request.id"
          :ref="reveal.row"
          class="tone tcard rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]"
        >
          <div class="flex flex-wrap items-start gap-3.5">
            <UserAvatar :name="counterpart(request).fullName" :avatar-url="counterpart(request).avatarUrl" :size="38" tone="ink" />

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <RouterLink
                  :to="`/mentoring/requests/${request.id}`"
                  class="text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)] transition-colors hover:text-[var(--accent-ink)]"
                >
                  {{ request.topic || 'Mentoring request' }}
                </RouterLink>
                <StatusChip :label="REQUEST_STATUS[request.status].label" :tone="REQUEST_STATUS[request.status].tone" :icon="REQUEST_STATUS[request.status].icon" />
                <span
                  class="tone inline-flex h-[var(--badge-h)] items-center rounded-[var(--radius-chip)] bg-[var(--root-ink-3)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]"
                >
                  {{ request.role === 'MENTOR' ? 'You are the mentor' : 'You asked' }}
                </span>
                <span
                  v-if="request.status === 'PENDING' && within24Hours(request.expiresAt)"
                  class="tone inline-flex h-[var(--badge-h)] items-center gap-1 rounded-full bg-[var(--warn-wash)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--warn-ink)]"
                >
                  <UIcon name="i-lucide-alarm-clock" class="size-3" />
                  Expiring soon
                </span>
              </div>

              <p class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                {{ request.role === 'MENTOR' ? 'From' : 'To' }}
                <RouterLink :to="`/users/${counterpart(request).id}`" class="text-[var(--ink-12)] transition-colors hover:text-[var(--accent-ink)]">
                  {{ counterpart(request).fullName }}
                </RouterLink>
                <template v-if="request.courseCode">
                  <span class="tnum"> · {{ request.courseCode }}</span>
                </template>
                · Sent <RelativeTime :value="request.createdAt" mode="relative" />
              </p>
            </div>

            <!-- Actions come from canAct / canCancel only -->
            <div class="flex shrink-0 flex-wrap items-center gap-2">
              <template v-if="request.canAct">
                <button
                  type="button"
                  class="tone inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale] duration-[var(--dur-hover)] active:scale-[0.97] disabled:opacity-60"
                  :disabled="busyId === request.id"
                  @click="decide(request, 'ACCEPT')"
                >
                  <UIcon :name="busyId === request.id ? 'i-lucide-loader-circle' : 'i-lucide-check'" class="size-3.5" :class="busyId === request.id ? 'animate-spin' : ''" />
                  Accept
                </button>
                <RouterLink
                  :to="`/mentoring/requests/${request.id}`"
                  class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
                >
                  Decline…
                </RouterLink>
              </template>

              <button
                v-if="request.canCancel"
                type="button"
                class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97] disabled:opacity-60"
                :disabled="busyId === request.id"
                @click="decide(request, 'CANCEL')"
              >
                Cancel request
              </button>

              <RouterLink
                v-if="request.workspace && request.status === 'ACCEPTED'"
                :to="`/mentoring/spaces/${request.workspace.id}`"
                class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent-wash)] px-3 text-[length:var(--text-body)] text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-wash)]/70"
              >
                Open space
                <UIcon name="i-lucide-arrow-right" class="size-3.5" />
              </RouterLink>
            </div>
          </div>

          <p class="mt-3 line-clamp-2 border-t border-[color:var(--line)] pt-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            {{ request.message }}
          </p>
        </li>
      </ul>

      <PaginationBar
        v-if="meta"
        class="mt-6"
        :meta="meta"
        :model-value="page"
        label="Request pages"
        @update:model-value="(value) => writeQuery({ page: value })"
      />
    </div>
  </div>
</template>







