<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAdminCounts } from '@/composables/useAdminCounts'
import AdminHeader from '@/components/admin/AdminHeader.vue'
import AdminKpi from '@/components/admin/AdminKpi.vue'
import AdminProbeList from '@/components/admin/AdminProbeList.vue'
import AdminPulse from '@/components/admin/AdminPulse.vue'
import AdminQueuePanel from '@/components/admin/AdminQueuePanel.vue'
import AdminSparkline from '@/components/admin/AdminSparkline.vue'
import AdminStatusChip from '@/components/admin/AdminStatusChip.vue'
import AdminTable from '@/components/admin/AdminTable.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { useSystemPulse } from '@/composables/useSystemPulse'
import { adminApi, type AdminDiscussion, type AdminReport, type AdminUser } from '@/lib/admin-api'
import { levelView } from '@/lib/system-format'
import { eventLoopTone, memory, millis, percent, queueAttention, reasonLabel, targetLabel, uptime, uptimeParts } from '@/lib/admin-format'

/**
 * 13-admin.md §Page 1 — the console overview. It answers "is the platform well,
 * and what needs me today" from the two admin endpoints plus three newest-first
 * lists the server already exposes. Every figure is rendered, never derived.
 */
const pulse = useSystemPulse()

const health = pulse.health
const metrics = pulse.metrics
const loading = pulse.loading

const recentReports = ref<AdminReport[]>([])
const pendingReports = ref(0)
const recentUsers = ref<AdminUser[]>([])
const hiddenDiscussions = ref<AdminDiscussion[]>([])
const listLoading = ref(true)
const listsFailed = ref(false)

useAdminCounts('/admin/reports', () => pendingReports.value)

const level = computed(() => levelView(health.value?.level))
/** The first probe that is down or slow, named on the status tile. */
const firstProblem = computed(() => health.value?.probes.find((p) => p.status === 'down' || p.status === 'slow') ?? null)
const statusNote = computed(() => {
  const problem = firstProblem.value
  if (!health.value) return 'Not read yet.'
  if (!problem) return 'Every dependency answered within its limit. Host and containers are on System.'
  return problem.status === 'down'
    ? `${problem.label} is not responding. Open System for details.`
    : `${problem.label} is answering slowly. Open System for details.`
})

const uptimeSplit = computed(() => (health.value ? uptimeParts(health.value.uptimeSeconds) : null))
const uptimeText = computed(() => (health.value ? uptime(health.value.uptimeSeconds) : '—'))

const loopTone = computed(() => eventLoopTone(metrics.value?.eventLoopLagMs ?? 0))
const loopChip = computed(() => {
  const tone = loopTone.value
  if (tone === 'bad') return { tone: 'danger' as const, label: 'Saturated', icon: 'i-lucide-activity' }
  if (tone === 'warn') return { tone: 'waiting' as const, label: 'Busy', icon: 'i-lucide-activity' }
  return { tone: 'success' as const, label: 'Responsive', icon: 'i-lucide-activity' }
})

const memoryNote = computed(() => {
  const m = health.value?.memory
  if (!m) return 'Not read yet.'
  return `${memory(m.heapUsedMb)} heap in use of ${memory(m.rssMb)} resident.`
})

const queueBroken = computed(() => queueAttention(metrics.value?.queue ?? null))


const card =
  'tone tcard rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]'
const headCell =
  'sticky top-0 z-10 bg-[var(--surface-top)] px-4 py-2.5 text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] text-[var(--ink-10)]'

async function loadLists() {
  listLoading.value = true
  listsFailed.value = false
  try {
    const [pending, recent, users, hidden] = await Promise.all([
      adminApi.reports({ status: 'PENDING', limit: 5 }),
      adminApi.reports({ limit: 5 }),
      adminApi.users({ limit: 5 }),
      adminApi.discussions({ isHidden: true, limit: 4 }),
    ])
    pendingReports.value = pending.meta.total
    recentReports.value = recent.data
    recentUsers.value = users.data
    hiddenDiscussions.value = hidden.data
  } catch {
    listsFailed.value = true
  } finally {
    listLoading.value = false
  }
}

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})
const lastSample = computed(() =>
  pulse.lastUpdated.value ? clock.format(new Date(pulse.lastUpdated.value)) : null,
)

onMounted(() => {
  void loadLists()
})
</script>

<template>
  <div class="w-full">
    <AdminHeader
      title="Overview"
      summary="System health, process metrics and the queues that need an administrator."
    >
      <template #actions>
        <button
          type="button"
          class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] border border-[color:var(--line)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97] disabled:opacity-60"
          :disabled="loading"
          @click="pulse.refresh()"
        >
          <UIcon name="i-lucide-refresh-cw" class="size-4" :class="loading ? 'animate-spin' : ''" />
          Refresh
        </button>
        <RouterLink
          to="/admin/reports"
          class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
        >
          <UIcon name="i-lucide-inbox" class="size-4" />
          Open the review queue
          <span
            v-if="pendingReports"
            class="tnum grid h-5 min-w-5 place-items-center rounded-full bg-[var(--signal-wash)] px-1.5 text-[var(--text-meta)] leading-none text-[var(--signal)]"
          >
            {{ pendingReports }}
          </span>
        </RouterLink>
      </template>
    </AdminHeader>

    <div class="space-y-6 pt-5">
      <ErrorState
        v-if="pulse.failed.value && !health"
        title="System health could not be read"
        :message="pulse.failureMessage.value"
        @retry="pulse.refresh()"
      />

      <template v-else>
        <!-- KPI grid: the reading leads, its history sits under it -->
        <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <AdminKpi
            label="System status"
            :value="loading && !health ? '—' : level.label"
            :note="statusNote"
          />

          <AdminKpi
            label="Process uptime"
            :value="uptimeSplit?.value ?? '—'"
            :unit="uptimeSplit?.unit ?? ''"
            :note="`Since the last restart. ${uptimeText} in total.`"
          >
            <template #status>
              <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ uptimeText }}</span>
            </template>
          </AdminKpi>

          <AdminKpi
            label="Memory"
            :value="health ? String(health.memory.rssMb >= 1024 ? (health.memory.rssMb / 1024).toFixed(1) : health.memory.rssMb) : '—'"
            :unit="health && health.memory.rssMb >= 1024 ? 'GB resident' : 'MB resident'"
            :note="memoryNote"
          />

          <AdminKpi
            label="Event loop lag"
            :value="metrics ? millis(metrics.eventLoopLagMs).replace(/ ?ms$/, '') : '—'"
            unit="ms"
            :note="'Delay between scheduling and running work. Above 100 ms the loop is saturated.'"
          >
            <template #status>
              <AdminStatusChip v-if="metrics" :tone="loopChip.tone" :label="loopChip.label" dot />
            </template>
            <AdminSparkline
              :values="pulse.lagHistory.value"
              :max="100"
              :tone="loopTone === 'ok' ? 'accent' : loopTone === 'warn' ? 'warn' : 'signal'"
              label="Event loop lag, recent samples"
            />
          </AdminKpi>
        </div>

        <!-- Second row: CPU history, dependencies, queue -->
        <div class="grid gap-3 lg:grid-cols-3">
          <section :class="[card, 'flex flex-col p-4']">
            <div class="flex items-start justify-between gap-3">
              <div>
                <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">CPU, since last sample</h2>
                <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  Across all cores, sampled every {{ Math.round(pulse.intervalMs / 1000) }} s
                </p>
              </div>
              <span class="tnum text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">
                {{ metrics ? percent(metrics.cpuPercent) : '—' }}
              </span>
            </div>
            <div class="mt-4 flex-1">
              <AdminSparkline :values="pulse.cpuHistory.value" :max="100" tone="accent" label="CPU percent, recent samples" />
            </div>
            <p class="mt-3 flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              <UIcon name="i-lucide-clock" class="size-3" />
              <span v-if="lastSample" class="tnum">Last sample {{ lastSample }} (Asia/Kuala Lumpur)</span>
              <span v-else>Waiting for the first sample</span>
            </p>
          </section>

          <section :class="[card, 'p-4']">
            <div class="flex items-start justify-between gap-3">
              <div>
                <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Dependencies</h2>
                <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  Probed on every refresh
                </p>
              </div>
              <RouterLink
                to="/admin/system"
                class="shrink-0 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] transition-colors hover:decoration-[var(--accent-ink)]"
              >
                Open System
              </RouterLink>
            </div>
            <div class="mt-3">
              <div v-if="loading && !health" class="space-y-3" aria-hidden="true">
                <div v-for="n in 5" :key="n" class="sk h-7 rounded-[var(--radius-control)]" />
              </div>
              <AdminProbeList v-else-if="health" :probes="health.probes" compact />
            </div>
          </section>

          <section :class="[card, 'flex flex-col p-4']">
            <div class="flex items-start justify-between gap-3">
              <div>
                <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Mentoring queue</h2>
                <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  Scheduled work for sessions and reminders
                </p>
              </div>
              <AdminStatusChip
                v-if="metrics?.queue"
                :tone="queueBroken ? 'danger' : 'success'"
                :label="queueBroken ? 'Attention' : 'Healthy'"
                dot
              />
            </div>
            <div class="mt-3 flex-1">
              <AdminQueuePanel :queue="metrics?.queue ?? null" />
            </div>
          </section>
        </div>

        <!-- What needs an administrator: pending reports and the newest additions -->
        <div class="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <section :class="[card, 'flex flex-col overflow-hidden']">
            <div class="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
              <div>
                <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                  Reports awaiting review
                  <span v-if="pendingReports" class="tnum text-[var(--signal)]">{{ pendingReports }}</span>
                </h2>
                <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  Newest filed first
                </p>
              </div>
              <RouterLink
                to="/admin/reports"
                class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] transition-colors hover:decoration-[var(--accent-ink)]"
              >
                Open queue
              </RouterLink>
            </div>

            <AdminTable label="Reports awaiting review" :loading="listLoading && !recentReports.length" :empty="!listLoading && !recentReports.length">
              <template #head>
                <thead>
                  <tr>
                    <th :class="headCell">Target</th>
                    <th :class="headCell">Reason</th>
                    <th :class="[headCell, 'text-right']">Filed</th>
                  </tr>
                </thead>
              </template>
              <tr
                v-for="report in recentReports.slice(0, 4)"
                :key="report.id"
                class="border-t border-[color:var(--line)] align-top"
              >
                <td class="px-4 py-2.5">
                  <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
                    {{ targetLabel(report.targetType) }}
                  </p>
                  <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    {{ report.reporter.fullName }} → {{ report.targetUser.fullName }}
                  </p>
                </td>
                <td class="px-4 py-2.5">
                  <AdminStatusChip :tone="report.status === 'PENDING' ? 'waiting' : 'neutral'" :label="reasonLabel(report.reason)" />
                </td>
                <td class="px-4 py-2.5 text-right">
                  <RelativeTime :value="report.createdAt" mode="relative" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]" />
                </td>
              </tr>
              <template #empty>
                <div class="py-8 text-center">
                  <span class="mx-auto grid size-9 place-items-center rounded-full bg-[var(--ink-3)]">
                    <UIcon name="i-lucide-check-check" class="size-4 text-[var(--ink-11)]" />
                  </span>
                  <p class="mt-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Queue clear</p>
                  <p class="mx-auto mt-1 max-w-[36ch] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    No reports have been filed. Students can report a thread, a file or a group from its page.
                  </p>
                </div>
              </template>
            </AdminTable>
          </section>

          <div class="flex min-w-0 flex-col gap-3">
            <section :class="[card, 'overflow-hidden']">
              <div class="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
                <div>
                  <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Newest accounts</h2>
                  <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    Last five registrations
                  </p>
                </div>
                <RouterLink
                  to="/admin/users"
                  class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] transition-colors hover:decoration-[var(--accent-ink)]"
                >
                  All users
                </RouterLink>
              </div>
              <AdminTable label="Newest accounts" :loading="listLoading && !recentUsers.length" :empty="!listLoading && !recentUsers.length">
                <template #head>
                  <thead>
                    <tr>
                      <th :class="headCell">Student</th>
                      <th :class="headCell">Role</th>
                      <th :class="[headCell, 'text-right']">Joined</th>
                    </tr>
                  </thead>
                </template>
                <tr v-for="user in recentUsers.slice(0, 3)" :key="user.id" class="border-t border-[color:var(--line)]">
                  <td class="px-4 py-2.5">
                    <div class="flex min-w-0 items-center gap-2.5">
                      <UserAvatar :name="user.fullName" :size="24" tone="ink" />
                      <div class="min-w-0">
                        <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ user.fullName }}</p>
                        <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ user.email }}</p>
                      </div>
                    </div>
                  </td>
                  <td class="px-4 py-2.5">
                    <AdminStatusChip :tone="user.role === 'ADMIN' ? 'accent' : 'neutral'" :label="user.role === 'ADMIN' ? 'Admin' : 'Student'" />
                  </td>
                  <td class="px-4 py-2.5 text-right">
                    <RelativeTime :value="user.createdAt" mode="relative" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]" />
                  </td>
                </tr>
                <template #empty>
                  <p class="py-8 text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    No accounts yet.
                  </p>
                </template>
              </AdminTable>
            </section>

            <section :class="[card, 'overflow-hidden']">
              <div class="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
                <div>
                  <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Hidden discussions</h2>
                  <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    Removed from every feed, retained for review
                  </p>
                </div>
                <RouterLink
                  to="/admin/discussions"
                  class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] transition-colors hover:decoration-[var(--accent-ink)]"
                >
                  Moderate
                </RouterLink>
              </div>
              <AdminTable label="Hidden discussions" :loading="listLoading && !hiddenDiscussions.length" :empty="!listLoading && !hiddenDiscussions.length">
                <template #head>
                  <thead>
                    <tr>
                      <th :class="headCell">Thread</th>
                      <th :class="[headCell, 'text-right']">Hidden</th>
                    </tr>
                  </thead>
                </template>
                <tr v-for="discussion in hiddenDiscussions.slice(0, 3)" :key="discussion.id" class="border-t border-[color:var(--line)]">
                  <td class="max-w-[16rem] px-4 py-2.5">
                    <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ discussion.title }}</p>
                    <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                      {{ discussion.courseCode || discussion.category }} · {{ discussion.author.fullName }}
                    </p>
                  </td>
                  <td class="px-4 py-2.5 text-right">
                    <AdminStatusChip tone="neutral" label="Hidden" icon="i-lucide-eye-off" />
                  </td>
                </tr>
                <template #empty>
                  <p class="py-8 text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    Nothing is hidden. Every thread is visible.
                  </p>
                </template>
              </AdminTable>
            </section>
          </div>
        </div>

        <p
          v-if="listsFailed"
          class="flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3.5 py-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]"
        >
          <UIcon name="i-lucide-wifi-off" class="size-4 text-[var(--ink-10)]" />
          The summary lists could not be loaded. Health above is still live.
          <button type="button" class="ml-auto font-medium text-[var(--accent-ink)] underline underline-offset-2" @click="loadLists">
            Retry
          </button>
        </p>

        <AdminPulse :last-updated="pulse.lastUpdated.value" :interval-ms="pulse.intervalMs" />
      </template>
    </div>
  </div>
</template>
