<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useAdminCounts } from '@/composables/useAdminCounts'
import { useItemReveal } from '@/composables/useMotion'
import { useRoute, useRouter } from 'vue-router'
import AdminHeader from '@/components/admin/AdminHeader.vue'
import AdminPager from '@/components/admin/AdminPager.vue'
import AdminStatusChip from '@/components/admin/AdminStatusChip.vue'
import AdminTable from '@/components/admin/AdminTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { adminActionMessage, adminApi, type AdminReport, type PageMeta, type ReportStatus } from '@/lib/admin-api'
import { ApiError } from '@/lib/http'
import { reasonLabel, targetLabel } from '@/lib/admin-format'

/**
 * 13-admin.md §Page 6 — two sources feed one queue and are rendered as tabs, not
 * a merged list, because their bodies differ. General reports can suspend an
 * account (ACTIONED + suspendDays); mentoring reports cannot. The decision form
 * always shows the exact consequence of the chosen status before confirming,
 * and requires a note for DISMISSED and ACTIONED (convention, not enforced by
 * the API).
 */
const route = useRoute()
const router = useRouter()

const PAGE = 20
type Tab = 'general' | 'mentoring'

const tab = computed<Tab>(() => (route.query.tab === 'mentoring' ? 'mentoring' : 'general'))

const items = ref<AdminReport[]>([])

/** Ledger rows settle in once per page; the desk badges never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => item.id).join('|'))
reveal.follow(() => items.value)
const meta = ref<PageMeta | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')

const filters = reactive<{ status: ReportStatus | ''; page: number }>({ status: '', page: 1 })

const statusOptions: { value: ReportStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'REVIEWED', label: 'Reviewed' },
  { value: 'ACTIONED', label: 'Actioned' },
  { value: 'DISMISSED', label: 'Dismissed' },
]

const pendingCount = ref(0)

async function load() {
  if (!items.value.length) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    const query = { status: filters.status || undefined, page: filters.page, limit: PAGE }
    const page = tab.value === 'mentoring' ? await adminApi.mentoringReports(query) : await adminApi.reports(query)
    items.value = page.data
    meta.value = page.meta
    if (filters.status === '' && !filters.page) pendingCount.value = page.meta.total
  } catch (error) {
    failed.value = true
    items.value = []
    meta.value = null
    failureMessage.value =
      error instanceof ApiError && error.status === 429
        ? 'Too many requests. Wait a moment and try again.'
        : error instanceof ApiError && error.status === 0
          ? error.message
          : 'The report queue could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

async function loadPendingTotal() {
  try {
    const page =
      tab.value === 'mentoring'
        ? await adminApi.mentoringReports({ status: 'PENDING', limit: 1 })
        : await adminApi.reports({ status: 'PENDING', limit: 1 })
    pendingCount.value = page.meta.total
  } catch {
    pendingCount.value = 0
  }
}

function setTab(next: Tab) {
  if (next === tab.value) return
  void router.replace({ path: '/admin/reports', query: next === 'mentoring' ? { tab: 'mentoring' } : {} })
}

function setStatus(status: ReportStatus | '') {
  filters.status = status
  filters.page = 1
  void load()
}

function goToPage(page: number) {
  filters.page = page
  void load()
}

watch(
  () => route.query.tab,
  () => {
    filters.status = ''
    filters.page = 1
    items.value = []
    void load()
    void loadPendingTotal()
  },
)

// ── Decision drawer ────────────────────────────────────────────────────────
const drawer = ref<AdminReport | null>(null)
const decision = reactive<{ status: 'REVIEWED' | 'DISMISSED' | 'ACTIONED'; note: string; suspend: boolean; days: number }>({
  status: 'REVIEWED',
  note: '',
  suspend: false,
  days: 7,
})

const decisionPending = ref(false)
const decisionError = ref('')

function openDrawer(report: AdminReport) {
  drawer.value = report
  decision.status = report.status === 'PENDING' ? 'REVIEWED' : report.status
  decision.note = report.adminNote ?? ''
  decision.suspend = false
  decision.days = 7
  decisionError.value = ''
}

function closeDrawer() {
  drawer.value = null
  decisionError.value = ''
}

const noteRequired = computed(() => decision.status === 'DISMISSED' || decision.status === 'ACTIONED')
const noteLength = computed(() => decision.note.trim().length)
const noteTooShort = computed(() => noteRequired.value && noteLength.value < 3)
const noteTooLong = computed(() => decision.note.trim().length > 1000)

/** The exact effect of the chosen status, computed from the report and its type. */
const consequence = computed(() => {
  const report = drawer.value
  if (!report) return []
  const lines: string[] = []
  if (decision.status === 'REVIEWED') {
    lines.push('The report is marked reviewed. Nothing is hidden, locked or suspended; the reporter is told it was looked at.')
  }
  if (decision.status === 'DISMISSED') {
    lines.push('The report is closed without any action. The reporter is told it was dismissed.')
  }
  if (decision.status === 'ACTIONED') {
    if (tab.value === 'mentoring' || report.targetType === 'MENTORING') {
      lines.push("The reported mentor's profile is deactivated: it leaves discovery and takes no new requests. If they are not a mentor, only the account action applies.")
    } else if (report.targetType === 'DISCUSSION') {
      lines.push('The discussion is hidden from every feed. Its history is kept for review.')
    } else if (report.targetType === 'RESOURCE') {
      lines.push('The resource is hidden from the library. Its file stays on record.')
    } else if (report.targetType === 'WORKSPACE') {
      lines.push('The group is locked: members read history but cannot post.')
    }
    if (decision.suspend && tab.value === 'general') {
      lines.push(`The reported account cannot sign in for ${decision.days} ${decision.days === 1 ? 'day' : 'days'}. An admin account cannot be suspended.`)
    }
  }
  return lines
})

const canSubmit = computed(() => {
  if (!drawer.value) return false
  if (noteTooShort.value || noteTooLong.value) return false
  if (decision.suspend && (decision.days < 1 || decision.days > 3650)) return false
  return true
})

async function submitDecision() {
  const report = drawer.value
  if (!report || decisionPending.value) return
  if (noteTooShort.value) {
    decisionError.value = 'A note is required when dismissing or acting on a report.'
    return
  }
  if (noteTooLong.value) {
    decisionError.value = 'The note must be 1000 characters or fewer.'
    return
  }
  decisionPending.value = true
  decisionError.value = ''
  try {
    const note = decision.note.trim()
    if (tab.value === 'mentoring') {
      await adminApi.decideMentoringReport(report.id, { status: decision.status, adminNote: note || undefined })
    } else {
      const payload: { status: typeof decision.status; adminNote?: string; suspendDays?: number } = {
        status: decision.status,
        adminNote: note || undefined,
      }
      if (decision.status === 'ACTIONED' && decision.suspend) payload.suspendDays = decision.days
      await adminApi.decideReport(report.id, payload)
    }
    closeDrawer()
    await load()
    await loadPendingTotal()
  } catch (error) {
    decisionError.value = adminActionMessage(error, 'The decision could not be saved.')
  } finally {
    decisionPending.value = false
  }
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && drawer.value && !decisionPending.value) closeDrawer()
}
onMounted(() => {
  void load()
  void loadPendingTotal()
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))


useAdminCounts('/admin/reports', () => pendingCount.value)

const headCell =
  'sticky top-0 z-10 whitespace-nowrap bg-[var(--surface-top)] px-3 py-2.5 text-left text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] text-[var(--ink-10)] first:pl-4 last:pr-4'
const cell = 'px-3 py-3 align-middle text-[length:var(--text-body)] leading-[var(--leading-body)] first:pl-4 last:pr-4'
const quietButton =
  'inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)] active:scale-[0.97]'

const statusChip: Record<ReportStatus, { tone: 'waiting' | 'success' | 'neutral' | 'danger'; icon: string }> = {
  PENDING: { tone: 'waiting', icon: 'i-lucide-hourglass' },
  REVIEWED: { tone: 'success', icon: 'i-lucide-eye' },
  DISMISSED: { tone: 'neutral', icon: 'i-lucide-ban' },
  ACTIONED: { tone: 'danger', icon: 'i-lucide-gavel' },
}
const statusLabel: Record<ReportStatus, string> = {
  PENDING: 'Pending',
  REVIEWED: 'Reviewed',
  DISMISSED: 'Dismissed',
  ACTIONED: 'Actioned',
}

const statusRadio = [
  { value: 'REVIEWED', label: 'Mark reviewed', hint: 'Looked at, no action' },
  { value: 'DISMISSED', label: 'Dismiss', hint: 'No action needed' },
  { value: 'ACTIONED', label: 'Take action', hint: 'Apply the content action' },
] as const

const notePlaceholder = computed(() =>
  noteRequired.value
    ? 'What you found, and why this decision. The note is shown beside the resolved report.'
    : 'Optional. A short record of what you checked.',
)
</script>

<template>
  <div class="w-full">
    <AdminHeader
      title="Reports"
      summary="One queue, two sources: content reports and mentoring reports, newest first."
    >
      <template #actions>
        <AdminStatusChip v-if="pendingCount" tone="waiting" :label="`${pendingCount} pending`" icon="i-lucide-hourglass" />
        <AdminStatusChip v-else tone="success" label="Queue clear" icon="i-lucide-check-check" />
      </template>
    </AdminHeader>

    <div class="space-y-4 pt-4">
      <!-- Two sources, two tabs: the bodies differ so the lists are not merged -->
      <div class="sticky top-[6.5rem] z-10 -mx-1 space-y-3 overflow-x-auto bg-[var(--canvas)]/92 px-1 py-2 backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div class="flex w-max items-center gap-3 sm:w-auto sm:flex-wrap">
          <div role="tablist" aria-label="Report sources" class="flex items-center rounded-full bg-[var(--ink-3)] p-1">
            <button
              type="button"
              role="tab"
              :aria-selected="tab === 'general'"
              class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="tab === 'general' ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
              @click="setTab('general')"
            >
              Content reports
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="tab === 'mentoring'"
              class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="tab === 'mentoring' ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
              @click="setTab('mentoring')"
            >
              Mentoring reports
            </button>
          </div>

          <div role="group" aria-label="Filter by status" class="flex flex-wrap items-center rounded-full bg-[var(--ink-3)] p-1">
            <button
              v-for="option in statusOptions"
              :key="option.value"
              type="button"
              class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="filters.status === option.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
              :aria-pressed="filters.status === option.value"
              @click="setStatus(option.value)"
            >
              {{ option.label }}
            </button>
          </div>
        </div>
      </div>

      <ErrorState v-if="failed" title="The report queue could not be loaded" :message="failureMessage" @retry="load" />

      <template v-else>
        <div :class="refreshing ? 'opacity-60' : ''" class="transition-opacity duration-200">
          <AdminTable :label="tab === 'mentoring' ? 'Mentoring reports' : 'Content reports'" :loading="loading" :empty="!loading && !items.length">
            <template #head>
              <thead class="border-b border-[color:var(--line)]">
                <tr>
                  <th :class="headCell">Report</th>
                  <th :class="headCell">Target</th>
                  <th :class="headCell">Reporter</th>
                  <th :class="headCell">Status</th>
                  <th :class="headCell">Filed</th>
                  <th :class="[headCell, 'text-right']"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
            </template>

            <tr
              v-for="report in items"
              :key="report.id"
              :ref="reveal.row"
              class="border-t border-[color:var(--line)] align-top transition-colors duration-[var(--dur-hover)] hover:bg-[var(--ink-2)]"
            >
              <td :class="[cell, 'max-w-[24rem]']">
                <div class="flex flex-wrap items-center gap-1.5">
                  <AdminStatusChip tone="neutral" :label="reasonLabel(report.reason)" />
                  <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    {{ targetLabel(report.targetType) }}
                  </span>
                </div>
                <p class="mt-1.5 line-clamp-2 text-[var(--ink-11)]">{{ report.details }}</p>
                <p v-if="report.actionTaken" class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  Action: {{ report.actionTaken }}
                </p>
              </td>
              <td :class="cell">
                <p class="text-[var(--ink-12)]">{{ report.targetUser.fullName }}</p>
                <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ report.targetUser.email }}</p>
              </td>
              <td :class="cell">
                <div class="flex min-w-0 items-center gap-2">
                  <UserAvatar :name="report.reporter.fullName" :size="22" tone="ink" />
                  <span class="truncate text-[var(--ink-11)]">{{ report.reporter.fullName }}</span>
                </div>
              </td>
              <td :class="cell">
                <AdminStatusChip
                  :tone="statusChip[report.status].tone"
                  :label="statusLabel[report.status]"
                  :icon="statusChip[report.status].icon"
                />
              </td>
              <td :class="cell">
                <RelativeTime :value="report.createdAt" mode="relative" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]" />
              </td>
              <td :class="[cell, 'text-right']">
                <button type="button" :class="quietButton" @click="openDrawer(report)">
                  <UIcon name="i-lucide-panel-right-open" class="size-3.5" />
                  {{ report.status === 'PENDING' ? 'Review' : 'Open' }}
                </button>
              </td>
            </tr>

            <template #empty>
              <div class="py-10">
                <div v-if="filters.status">
                  <EmptyState
                    icon="i-lucide-filter-x"
                    title="No reports in this state"
                    description="Every report of this source is in another state."
                    action-label="Show all"
                    @action="setStatus('')"
                  />
                </div>
                <EmptyState
                  v-else-if="tab === 'mentoring'"
                  icon="i-lucide-heart-handshake"
                  title="No mentoring reports"
                  description="Nobody has reported a mentoring session or the person on the other side of it."
                />
                <EmptyState
                  v-else
                  icon="i-lucide-inbox"
                  title="No content reports"
                  description="Students can report a thread, a file or a group from its own page. Nothing has been reported."
                />
              </div>
            </template>

            <template #footer>
              <div v-if="meta" class="border-t border-[color:var(--line)]">
                <AdminPager :meta="meta" noun="reports" :busy="refreshing" @change="goToPage" />
              </div>
            </template>
          </AdminTable>
        </div>
      </template>
    </div>

    <!-- Details + decision drawer -->
    <Teleport to="body">
      <div v-if="drawer" class="fixed inset-0 z-50 flex justify-end">
        <div class="absolute inset-0 bg-[var(--rail)]/45 backdrop-blur-[2px]" @click="closeDrawer"></div>
        <aside
          class="relative flex h-full w-full max-w-[38rem] flex-col border-l border-[color:var(--line)] bg-[var(--surface-top)] shadow-[var(--shadow-modal)]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-drawer-title"
        >
          <header class="shrink-0 border-b border-[color:var(--line)] px-5 py-4">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <AdminStatusChip
                    :tone="statusChip[drawer.status].tone"
                    :label="statusLabel[drawer.status]"
                    :icon="statusChip[drawer.status].icon"
                  />
                  <AdminStatusChip tone="neutral" :label="reasonLabel(drawer.reason)" />
                  <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ targetLabel(drawer.targetType) }}</span>
                </div>
                <h2 id="report-drawer-title" class="mt-2 text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">
                  {{ drawer.targetUser.fullName }} — reported by {{ drawer.reporter.fullName }}
                </h2>
                <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  <span>Filed <RelativeTime :value="drawer.createdAt" /></span>
                  <template v-if="drawer.reviewedAt">
                    <span aria-hidden="true">·</span>
                    <span>Reviewed <RelativeTime :value="drawer.reviewedAt" /></span>
                  </template>
                </p>
              </div>
              <button
                type="button"
                class="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)]"
                aria-label="Close report"
                @click="closeDrawer"
              >
                <UIcon name="i-lucide-x" class="size-4" />
              </button>
            </div>
          </header>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <section>
              <h3 class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">The report</h3>
              <p class="mt-1.5 whitespace-pre-line break-words text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                {{ drawer.details }}
              </p>
            </section>

            <section class="mt-5 grid gap-3 rounded-[var(--radius-container)] bg-[var(--ink-2)] p-3.5 sm:grid-cols-2">
              <div class="min-w-0">
                <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Reported person</p>
                <p class="truncate text-[var(--ink-12)]">{{ drawer.targetUser.fullName }}</p>
                <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ drawer.targetUser.email }}</p>
              </div>
              <div class="min-w-0">
                <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Reported item</p>
                <p class="truncate text-[var(--ink-12)]">{{ targetLabel(drawer.targetType) }}</p>
                <p class="tnum truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ drawer.targetId }}</p>
              </div>
            </section>

            <section v-if="drawer.actionTaken || drawer.adminNote" class="mt-5">
              <h3 class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">What was recorded</h3>
              <p v-if="drawer.actionTaken" class="mt-1.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                {{ drawer.actionTaken }}
              </p>
              <p v-if="drawer.adminNote" class="mt-1.5 whitespace-pre-line text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
                {{ drawer.adminNote }}
              </p>
            </section>

            <hr class="my-5 border-[color:var(--line)]" />

            <section aria-labelledby="decision-heading">
              <h3 id="decision-heading" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                {{ drawer.status === 'PENDING' ? 'Decide this report' : 'Revisit the decision' }}
              </h3>

              <div role="radiogroup" aria-label="Decision" class="mt-3 grid gap-2">
                <label
                  v-for="option in statusRadio"
                  :key="option.value"
                  class="flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border px-3.5 py-3 transition-colors"
                  :class="decision.status === option.value ? 'border-[var(--primary-bg)] bg-[var(--ink-2)]' : 'border-[color:var(--line)] hover:border-[var(--ink-8)]'"
                >
                  <input
                    v-model="decision.status"
                    type="radio"
                    name="report-decision"
                    :value="option.value"
                    class="mt-0.5 size-4 shrink-0 accent-[var(--accent-ink)]"
                  />
                  <span class="min-w-0">
                    <span class="block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ option.label }}</span>
                    <span class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ option.hint }}</span>
                  </span>
                </label>
              </div>

              <div class="mt-3 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3.5 py-3">
                <ul class="space-y-1.5">
                  <li
                    v-for="(line, index) in consequence"
                    :key="index"
                    class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]"
                  >
                    {{ line }}
                  </li>
                </ul>
              </div>

              <div v-if="decision.status === 'ACTIONED' && tab === 'general'" class="mt-3 rounded-[var(--radius-control)] border border-[color:var(--line)] p-3.5">
                <label class="flex cursor-pointer items-start gap-3">
                  <input v-model="decision.suspend" type="checkbox" class="mt-0.5 size-4 shrink-0 accent-[var(--accent-ink)]" />
                  <span class="min-w-0">
                    <span class="block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Also suspend the account</span>
                    <span class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                      Sign-in is refused until the window ends. An admin account cannot be suspended.
                    </span>
                  </span>
                </label>
                <div v-if="decision.suspend" class="mt-3 flex items-center gap-3">
                  <label for="suspend-days" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                    Days
                  </label>
                  <input
                    id="suspend-days"
                    v-model.number="decision.days"
                    type="number"
                    min="1"
                    max="3650"
                    class="tnum h-9 w-24 rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
                  />
                  <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">1–3650</span>
                </div>
              </div>

              <div class="mt-4">
                <div class="flex items-baseline justify-between gap-3">
                  <label for="admin-note" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                    Admin note
                    <span v-if="noteRequired" class="text-[var(--ink-10)]">(required for dismiss and action)</span>
                  </label>
                  <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)]" :class="noteTooLong ? 'text-[var(--signal)]' : 'text-[var(--ink-10)]'">
                    {{ noteLength }}/1000
                  </span>
                </div>
                <textarea
                  id="admin-note"
                  v-model="decision.note"
                  rows="4"
                  maxlength="1000"
                  :placeholder="notePlaceholder"
                  class="mt-1.5 w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 py-2.5 text-[length:var(--text-field)] leading-[var(--leading-body)] text-[var(--ink-12)] outline-none placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
                ></textarea>
              </div>

              <p v-if="decisionError" role="alert" class="mt-3 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]">
                {{ decisionError }}
              </p>
            </section>
          </div>

          <footer class="flex shrink-0 items-center justify-between gap-3 border-t border-[color:var(--line)] px-5 py-3">
            <p class="hidden text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] sm:block">
              The reporter is notified when this is saved.
            </p>
            <div class="ml-auto flex items-center gap-2">
              <button
                type="button"
                class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97] disabled:opacity-50"
                :disabled="decisionPending"
                @click="closeDrawer"
              >
                Cancel
              </button>
              <button
                type="button"
                class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] disabled:opacity-60"
                :disabled="decisionPending || !canSubmit"
                @click="submitDecision"
              >
                <UIcon v-if="decisionPending" name="i-lucide-loader-circle" class="size-4 animate-spin" />
                {{ decisionPending ? 'Saving…' : 'Save decision' }}
              </button>
            </div>
          </footer>
        </aside>
      </div>
    </Teleport>
  </div>
</template>

