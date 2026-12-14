<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import SkeletonList from '@/components/common/SkeletonList.vue'
import ReportFilters from '@/components/moderation/ReportFilters.vue'
import ReportRow from '@/components/moderation/ReportRow.vue'
import { useItemReveal } from '@/composables/useMotion'
import {
  REPORT_PAGE_SIZE,
  readReportPage,
  reportsApi,
  type FiledReport,
  type ReportTargetType,
} from '@/lib/reports-api'
import {
  hasReportFilters,
  matchesView,
  readReportView,
  readTargetFilter,
  reportQuery,
  type ReportView,
} from '@/lib/reports-query'

/**
 * 12-reports.md §2 — the reports the caller filed in every module, newest first.
 *
 * This is a record, not a queue: nothing here can be decided, edited or
 * withdrawn, because no endpoint for any of those exists. The page is therefore
 * built for reading — the status leads every row, the reason and the target sit
 * on one line, and the full account opens in place.
 *
 * The view (`all`, `waiting`, `resolved`) and the target filter live in the URL
 * so back, reload and a pasted link all land on the same page. The endpoint
 * accepts one status at a time, so `waiting` is the `PENDING` query and
 * `resolved` is the unfiltered list read without its pending rows.
 *
 * This panel is the reports page's default tab, so it writes queries without a
 * `tab` key: dropping the key is how the page stays on this tab.
 */
const route = useRoute()
const router = useRouter()

const page = ref(1)
const rows = ref<FiledReport[]>([])
const meta = ref<{ page: number; limit: number; total: number; totalPages: number } | null>(null)
const loading = ref(true)
const failed = ref(false)
const expanded = ref<string | null>(null)

const view = computed<ReportView>(() => readReportView(route.query.view))
const targetType = computed<ReportTargetType | null>(() => readTargetFilter(route.query.target))
const filtered = computed(() => hasReportFilters({ view: view.value, targetType: targetType.value }))

/** How many are still waiting, from the unfiltered first page when we have it. */
const openCount = ref<number | null>(null)

/** Rows the current view shows; `all` and `waiting` are already exact. */
const visible = computed(() =>
  view.value === 'closed' ? rows.value.filter((row) => matchesView(row.status, view.value)) : rows.value,
)

const emptyCopy = computed(() => {
  if (filtered.value) {
    return {
      icon: 'i-lucide-filter-x',
      title: 'No reports match these filters',
      description:
        view.value === 'open' && !targetType.value
          ? 'Nothing is waiting. Every report you filed has been read.'
          : 'Try another view, or clear the filter to see everything you have filed.',
      action: 'Clear filters',
    }
  }
  return {
    icon: 'i-lucide-shield',
    title: 'You have not reported anything',
    description:
      'When you report a discussion, a file, a group or a mentoring space, it appears here with what the admins decided.',
    action: '',
  }
})

/** The first page of the unfiltered list carries the waiting count. */
async function loadOpenCount() {
  if (view.value === 'open' && targetType.value === null) {
    openCount.value = meta.value?.total ?? null
    return
  }
  try {
    const raw = await reportsApi.mine({ status: 'PENDING', page: 1, limit: 1 })
    openCount.value = readReportPage(raw)?.meta.total ?? null
  } catch {
    openCount.value = null
  }
}

let requestId = 0

async function load() {
  const id = ++requestId
  loading.value = true
  failed.value = false
  expanded.value = null
  try {
    const raw = await reportsApi.mine(
      reportQuery({ view: view.value, targetType: targetType.value, page: page.value, limit: REPORT_PAGE_SIZE }),
    )
    if (id !== requestId) return
    const next = readReportPage(raw)
    rows.value = next?.data ?? []
    meta.value = next?.meta ?? null
  } catch {
    if (id !== requestId) return
    failed.value = true
    rows.value = []
    meta.value = null
  } finally {
    if (id === requestId) loading.value = false
  }
  if (id !== requestId) return
  void loadOpenCount()
}

const reveal = useItemReveal(() => `${view.value}:${targetType.value ?? 'all'}:${page.value}:${visible.value.length}`)
reveal.follow(() => visible.value)

function writeQuery(next: { view?: ReportView; target?: ReportTargetType | null; page?: number }) {
  const query: Record<string, string> = {}
  const nextView = next.view ?? view.value
  const nextTarget = next.target !== undefined ? next.target : targetType.value
  const nextPage = next.page ?? 1
  if (nextView !== 'all') query.view = nextView
  if (nextTarget) query.target = nextTarget
  if (nextPage > 1) query.page = String(nextPage)
  void router.replace({ path: '/reports', query })
}

/**
 * No "already at this value" check before writing. `router.replace` returns a
 * promise, and Vue's reactive route has not observed the change while that
 * promise is still pending, so a comparison against `route.query` reads stale
 * and swallows the click. Re-writing the current state is a no-op anyway; the
 * watcher fires only when a value actually changed.
 */
function setView(value: ReportView) {
  writeQuery({ view: value, page: 1 })
}

function setTarget(value: ReportTargetType | null) {
  writeQuery({ target: value, page: 1 })
}

function clearFilters() {
  page.value = 1
  void router.replace({ path: '/reports', query: {} })
}

function goTo(next: number) {
  if (next !== page.value) {
    void router.replace({ path: '/reports', query: { ...route.query, ...(next > 1 ? { page: String(next) } : {}) } })
  }
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function toggle(id: string) {
  expanded.value = expanded.value === id ? null : id
}

/** A `?page=` in the first URL is honoured once; every later move writes it itself. */
onMounted(() => {
  const requested = Number(route.query.page)
  page.value = Number.isInteger(requested) && requested > 0 ? requested : 1
  void load()
})

/**
 * The URL is the only source of the view and the filter. `page` is state, not a
 * route param, so the watcher never reacts to its own write — a pager click
 * loads one page instead of two.
 */
watch(
  () => [route.query.view, route.query.target] as const,
  () => {
    page.value = 1
    void load()
  },
)
</script>

<template>
  <div>
    <ReportFilters
      :view="view"
      :target-type="targetType"
      :open-count="view === 'open' ? ((meta?.total ?? null) as number | null) : openCount"
      @update:view="setView"
      @update:target-type="setTarget"
    />

    <div v-if="loading" class="mt-4" aria-busy="true" aria-live="polite">
      <SkeletonList :rows="5" variant="ruled" leading="none" />
    </div>

    <ErrorState
      v-else-if="failed"
      class="py-10"
      title="Your reports could not be loaded"
      message="Nothing was changed. Try again in a moment."
      @retry="load"
    />

    <EmptyState
      v-else-if="!visible.length"
      class="mt-5"
      :icon="emptyCopy.icon"
      :title="emptyCopy.title"
      :description="emptyCopy.description"
      :action-label="emptyCopy.action || undefined"
      @action="clearFilters"
    />

    <template v-else>
      <ul
        class="tcard mt-4 divide-y divide-[color:var(--line)] overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-panel)]"
      >
        <ReportRow
          v-for="row in visible"
          :key="row.id"
          :ref="reveal.row"
          :report="row"
          :open="expanded === row.id"
          :link-target="view === 'closed' || (view === 'all' && row.status !== 'PENDING')"
          @toggle="toggle(row.id)"
        />
      </ul>

      <!--
        `resolved` is read from the unfiltered list, so a page of it can be all
        pending rows and the pager would claim a page it cannot fill. The pager
        is shown only where the envelope matches what is drawn.
      -->
      <PaginationBar
        v-if="view !== 'closed'"
        :model-value="page"
        :meta="meta"
        label="Your reports"
        class="mt-4"
        @update:model-value="goTo"
      />
      <p v-else-if="meta && meta.totalPages > 1" class="mt-4 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        Page <span class="tnum">{{ meta.page }}</span> of <span class="tnum">{{ meta.totalPages }}</span> ·
        resolved rows are shown only on the page they were filed on.
      </p>
    </template>

    <p class="mt-8 max-w-[64ch] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      Reports reach every campus admin and are never shown to the person you reported. There is no set time for a
      review: the admins read the queue in the order it arrives.
    </p>
  </div>
</template>
