<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import MentoringChat from '@/components/mentoring/MentoringChat.vue'
import StatusChip from '@/components/mentoring/StatusChip.vue'
import { ApiError } from '@/lib/http'
import {
  MENTORING_LIMITS,
  MENTORING_REPORT_REASONS,
  mentoringApi,
  type MentoringGoal,
  type MentoringReportReason,
  type MentoringSession,
  type MentoringSpace,
  type SpaceReview,
} from '@/lib/mentoring-api'
import { SPACE_STATUS, SESSION_MODE_LABEL, SESSION_STATUS, counterpart } from '@/lib/mentoring-status'
import { formatCampusInstant, formatCampusDay, formatDuration } from '@/lib/mentoring-time'
import { formatFileSize } from '@/lib/resource-format'
import { resourcesApi } from '@/lib/resources-api'
import { useMeStore } from '@/stores/me'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const me = useMeStore()

type Tab = 'overview' | 'goals' | 'sessions' | 'resources' | 'chat' | 'reviews'
const TABS: { value: Tab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'goals', label: 'Goals' },
  { value: 'sessions', label: 'Sessions' },
  { value: 'resources', label: 'Resources' },
  { value: 'chat', label: 'Chat' },
  { value: 'reviews', label: 'Reviews' },
]

const space = ref<MentoringSpace | null>(null)
const loading = ref(true)
const notFound = ref(false)
const failed = ref(false)
const tab = ref<Tab>('overview')

const spaceId = computed(() => String(route.params.id ?? ''))
const myId = computed(() => me.profile?.id ?? null)
const isActive = computed(() => space.value?.status === 'ACTIVE')
const other = computed(() => (space.value ? counterpart(space.value) : null))
const iAmMentor = computed(() => space.value?.role === 'MENTOR')

async function load(silent = false) {
  if (!silent) loading.value = true
  notFound.value = false
  failed.value = false
  if (!/^[0-9a-fA-F-]{36}$/.test(spaceId.value)) {
    notFound.value = true
    loading.value = false
    return
  }
  try {
    space.value = await mentoringApi.space(spaceId.value)
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else failed.value = true
    loading.value = false
    return
  }
  loading.value = false
}

watch(
  () => route.query.tab,
  (value) => {
    const next = typeof value === 'string' && TABS.some((entry) => entry.value === value) ? (value as Tab) : 'overview'
    tab.value = next
  },
  { immediate: true },
)

function setTab(next: Tab) {
  void router.replace({ path: route.path, query: next === 'overview' ? {} : { tab: next } })
}

onMounted(() => {
  void load()
  if (!me.profile) void me.load().catch(() => undefined)
})

// ── Goals ─────────────────────────────────────────────────────────────────
const goalDraft = reactive({ title: '', target: 5, description: '' })
const goalOpen = ref(false)
const goalBusy = ref(false)
const goalError = ref('')

function resetGoalDraft() {
  goalDraft.title = ''
  goalDraft.target = 5
  goalDraft.description = ''
  goalError.value = ''
}

async function addGoal() {
  if (!space.value || goalBusy.value) return
  const title = goalDraft.title.trim()
  if (title.length < MENTORING_LIMITS.goalTitleMin) {
    goalError.value = `Give the goal at least ${MENTORING_LIMITS.goalTitleMin} characters.`
    return
  }
  goalBusy.value = true
  goalError.value = ''
  try {
    const created = await mentoringApi.addGoal(space.value.id, {
      title,
      target: goalDraft.target,
      ...(goalDraft.description.trim() ? { description: goalDraft.description.trim() } : {}),
    })
    space.value.goals = [...space.value.goals, created]
    goalOpen.value = false
    resetGoalDraft()
    await load(true)
  } catch (error) {
    goalError.value = error instanceof ApiError ? error.message : 'The goal was not saved. Try again.'
  } finally {
    goalBusy.value = false
  }
}

/**
 * Progress is clamped server-side and reaching the target sets `isAchieved`.
 * The client sends the number and adopts what comes back; it never decides.
 */
async function stepGoal(goal: MentoringGoal, delta: number) {
  if (!space.value || !isActive.value) return
  const next = Math.min(goal.target, Math.max(0, goal.progress + delta))
  if (next === goal.progress) return
  try {
    const updated = await mentoringApi.updateGoal(space.value.id, goal.id, { progress: next })
    space.value.goals = space.value.goals.map((row) => (row.id === updated.id ? updated : row))
    await load(true)
    if (updated.isAchieved && !goal.isAchieved) {
      toast.add({ title: 'Goal achieved', description: updated.title, color: 'primary', icon: 'i-lucide-flag' })
    }
  } catch (error) {
    toast.add({
      title: 'Progress not saved',
      description: error instanceof ApiError ? error.message : 'Try again.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  }
}

const removingGoalId = ref<string | null>(null)

async function removeGoal(goal: MentoringGoal) {
  if (!space.value) return
  removingGoalId.value = goal.id
  try {
    await mentoringApi.removeGoal(space.value.id, goal.id)
    space.value.goals = space.value.goals.filter((row) => row.id !== goal.id)
    await load(true)
  } catch (error) {
    toast.add({
      title: 'Goal not removed',
      description: error instanceof ApiError ? error.message : 'Try again.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  } finally {
    removingGoalId.value = null
  }
}

// ── Resources ─────────────────────────────────────────────────────────────
const resourcePickerOpen = ref(false)
const pickerQuery = ref('')
const pickerItems = ref<{ id: string; title: string; fileType: string; fileSize: number; courseCode: string | null }[]>([])
const pickerLoading = ref(false)
const pickerError = ref('')

async function openPicker() {
  resourcePickerOpen.value = true
  await searchResources()
}

async function searchResources() {
  pickerLoading.value = true
  pickerError.value = ''
  try {
    const page = await resourcesApi.list({
      q: pickerQuery.value.trim() || undefined,
      sort: 'recent',
      limit: 20,
    })
    pickerItems.value = page.data.map((row) => ({
      id: row.id,
      title: row.title,
      fileType: row.fileType,
      fileSize: row.fileSize,
      courseCode: row.courseCode,
    }))
  } catch (error) {
    pickerError.value = error instanceof ApiError ? error.message : 'The library could not be searched.'
    pickerItems.value = []
  } finally {
    pickerLoading.value = false
  }
}

async function shareResource(id: string) {
  if (!space.value) return
  try {
    space.value.resources = await mentoringApi.addResource(space.value.id, id)
    resourcePickerOpen.value = false
    toast.add({ title: 'Resource shared', color: 'primary', icon: 'i-lucide-share-2' })
  } catch (error) {
    pickerError.value = error instanceof ApiError ? error.message : 'That file could not be shared.'
  }
}

async function unshareResource(id: string) {
  if (!space.value) return
  try {
    space.value.resources = await mentoringApi.removeResource(space.value.id, id)
  } catch (error) {
    toast.add({
      title: 'Could not remove the shared file',
      description: error instanceof ApiError ? error.message : 'Try again.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  }
}

// ── End the program ───────────────────────────────────────────────────────
const endOpen = ref(false)
const endReason = ref('')
const ending = ref(false)
const endError = ref('')

const endReasonLength = computed(() => endReason.value.trim().length)

async function endProgram() {
  if (!space.value || ending.value) return
  if (endReasonLength.value < MENTORING_LIMITS.endReasonMin) {
    endError.value = `Say a little more: at least ${MENTORING_LIMITS.endReasonMin} characters.`
    return
  }
  ending.value = true
  endError.value = ''
  try {
    await mentoringApi.endSpace(space.value.id, endReason.value.trim())
    endOpen.value = false
    toast.add({
      title: 'Program ended',
      description: 'The summary is ready and both reviews are unlocked.',
      color: 'primary',
      icon: 'i-lucide-flag',
    })
    void router.push(`/mentoring/spaces/${space.value.id}/summary`)
  } catch (error) {
    endError.value = error instanceof ApiError ? error.message : 'The program could not be ended.'
  } finally {
    ending.value = false
  }
}

// ── Report (05-mentoring.md §Safety) ──────────────────────────────────────
/**
 * A mentoring report names the program, not the person: the server derives who
 * owns the report from the space, so the form asks for a reason and the facts.
 * If the mentor or the mentee broke a session agreement, a session can be named.
 */
const reportOpen = ref(false)
const reportBusy = ref(false)
const reportError = ref('')
const reportReasons = MENTORING_REPORT_REASONS
const reportDraft = reactive({
  reason: 'NO_SHOW' as MentoringReportReason,
  details: '',
  sessionId: '',
})

const reportDetailsLength = computed(() => reportDraft.details.trim().length)
const canReport = computed(
  () =>
    reportDetailsLength.value >= MENTORING_LIMITS.reportDetailsMin &&
    reportDetailsLength.value <= MENTORING_LIMITS.reportDetailsMax,
)

function openReport() {
  reportDraft.details = ''
  reportDraft.sessionId = ''
  reportDraft.reason = 'NO_SHOW'
  reportError.value = ''
  reportOpen.value = true
}

async function submitReport() {
  if (!space.value || reportBusy.value || !canReport.value) return
  reportBusy.value = true
  reportError.value = ''
  try {
    await mentoringApi.createReport({
      workspaceId: space.value.id,
      reason: reportDraft.reason,
      details: reportDraft.details.trim(),
      ...(reportDraft.sessionId ? { sessionId: reportDraft.sessionId } : {}),
    })
    reportOpen.value = false
    toast.add({
      title: 'Report sent to the admins',
      description: 'They will review it. The other student is not told.',
      color: 'primary',
      icon: 'i-lucide-shield-check',
    })
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      reportError.value = 'You already have an open report on this program.'
    } else if (error instanceof ApiError && error.status === 400) {
      reportError.value = error.message
    } else if (error instanceof ApiError && error.status === 404) {
      reportError.value = 'This program can no longer be reported.'
    } else {
      reportError.value = 'The report was not sent. Try again.'
    }
  } finally {
    reportBusy.value = false
  }
}

// ── Reviews (read-only here; the summary owns the form) ───────────────────
function reviewerName(review: SpaceReview): string {
  if (!space.value) return 'Someone'
  return review.authorId === space.value.mentorId ? space.value.mentor.fullName : space.value.mentee.fullName
}

const progress = computed(() => space.value?.progress ?? null)
const percent = computed(() => Math.min(100, Math.max(0, progress.value?.percent ?? 0)))

const allSessions = computed(() => {
  if (!space.value) return []
  return [
    ...(space.value.nextSession ? [space.value.nextSession] : []),
    ...space.value.pendingSessions,
    ...space.value.overdueSessions,
    ...space.value.pastSessions,
  ]
})

const labelClass = 'text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]'

function proposerLabel(session: MentoringSession): string {
  if (session.proposedByRole) return `proposed by the ${session.proposedByRole.toLowerCase()}`
  if (session.proposedById === space.value?.mentorId) return 'proposed by the mentor'
  if (session.proposedById === space.value?.menteeId) return 'proposed by the mentee'
  return 'awaiting confirmation'
}

function sessionLink(session: MentoringSession): string {
  return `/mentoring/spaces/${spaceId.value}/sessions/${session.id}`
}
</script>

<template>
  <div class="mx-auto w-full max-w-[80rem]">
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>


    <div v-else-if="notFound" class="py-13">
      <EmptyState
        icon="i-lucide-sparkles"
        title="This mentoring space is not available"
        description="It may not exist, or you may not be one of the two people in the program."
        action-label="Your mentoring spaces"
        @action="router.push('/mentoring/spaces')"
      />
    </div>

    <ErrorState
      v-else-if="failed"
      title="This space could not be loaded"
      message="Try again in a moment."
      @retry="load()"
    />

    <template v-else-if="space">
      <RouterLink
        to="/mentoring/spaces"
        class="inline-flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] transition-colors hover:text-[var(--ink-12)]"
      >
        <UIcon name="i-lucide-arrow-left" class="size-3.5" />
        All mentoring spaces
      </RouterLink>

      <header class="mt-4 flex flex-wrap items-start justify-between gap-4 border-b border-[color:var(--line)] pb-5">
        <div class="flex min-w-0 items-start gap-4">
          <UserAvatar
            v-if="other"
            :name="other.fullName"
            :avatar-url="other.avatarUrl"
            :size="48"
            :tone="iAmMentor ? 'ink' : 'accent'"
          />
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <StatusChip :label="SPACE_STATUS[space.status].label" :tone="SPACE_STATUS[space.status].tone" :icon="SPACE_STATUS[space.status].icon" />
              <span class="tone inline-flex h-[var(--badge-h)] items-center rounded-[var(--radius-chip)] bg-[var(--root-ink-3)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                You are the {{ iAmMentor ? 'mentor' : 'mentee' }}
              </span>
            </div>
            <h1 class="mt-1.5 text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
              {{ space.title }}
            </h1>
            <p class="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              With
              <RouterLink v-if="other" :to="`/users/${other.id}`" class="text-[var(--ink-12)] transition-colors hover:text-[var(--accent-ink)]">{{ other.fullName }}</RouterLink>
              · Started {{ formatCampusDay(space.startedAt) }}
            </p>
          </div>
        </div>

        <button
          v-if="isActive"
          type="button"
          class="inline-flex h-[var(--control-h)] shrink-0 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97]"
          @click="endOpen = true"
        >
          <UIcon name="i-lucide-flag" class="size-4" />
          End program
        </button>
        <RouterLink
          v-else
          :to="`/mentoring/spaces/${space.id}/summary`"
          class="inline-flex h-[var(--control-h)] shrink-0 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
        >
          <UIcon name="i-lucide-file-text" class="size-4" />
          Summary
        </RouterLink>
      </header>

      <nav class="mt-4 overflow-x-auto" aria-label="Space sections">
        <div class="flex w-max items-center rounded-full bg-[var(--ink-3)] p-1" role="tablist">
          <button
            v-for="entry in TABS"
            :key="entry.value"
            type="button"
            role="tab"
            class="h-[var(--control-h-pill)] rounded-full px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
            :class="tab === entry.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
            :aria-selected="tab === entry.value"
            @click="setTab(entry.value)"
          >
            {{ entry.label }}
          </button>
        </div>
      </nav>

      <!-- Overview -->
      <div v-if="tab === 'overview'" class="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div class="min-w-0 space-y-5">
          <!-- Progress: steps done over steps planned -->
          <section class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="progress-heading">
            <div class="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="progress-heading" :class="labelClass">Program progress</h2>
                <p class="mt-1 tnum text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
                  <template v-if="progress">
                    {{ progress.stepsDone }} / {{ progress.stepsTotal }} steps ·
                    {{ progress.goalsAchieved }} of {{ progress.goalsTotal }} goals reached
                  </template>
                  <template v-else>No goals yet</template>
                </p>
              </div>
              <span class="tnum text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">{{ percent }}%</span>
            </div>
            <div class="mt-3 h-2 overflow-hidden rounded-full bg-[var(--ink-3)]" role="img" :aria-label="`${percent} percent complete`">
              <div class="h-full rounded-full bg-[var(--accent)] transition-[width] duration-[var(--dur-swap)] ease-[var(--ease-out)]" :style="{ width: `${percent}%` }"></div>
            </div>
          </section>

          <!-- Next appointment -->
          <section v-if="space.nextSession" class="rounded-[var(--radius-container)] bg-[var(--accent-wash)] p-5" aria-labelledby="next-heading">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <h2 id="next-heading" :class="labelClass" class="!text-[var(--accent-ink)]">Next session</h2>
                <p class="mt-1 text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">{{ space.nextSession.title }}</p>
                <p class="tnum mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
                  {{ formatCampusInstant(space.nextSession.scheduledAt) }} · {{ formatDuration(space.nextSession.durationMinutes) }} ·
                  {{ SESSION_MODE_LABEL[space.nextSession.mode] }}
                  <template v-if="space.nextSession.location"> · {{ space.nextSession.location }}</template>
                </p>
              </div>
              <RouterLink
                :to="sessionLink(space.nextSession)"
                class="inline-flex h-[var(--control-h-compact)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
              >
                Open
                <UIcon name="i-lucide-arrow-right" class="size-3.5" />
              </RouterLink>
            </div>
          </section>

          <!-- Awaiting confirmation -->
          <section v-if="space.pendingSessions.length" aria-labelledby="pending-heading">
            <h2 id="pending-heading" :class="labelClass">Awaiting confirmation</h2>
            <ul class="mt-2.5 space-y-2">
              <li
                v-for="session in space.pendingSessions"
                :key="session.id"
                class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-3.5 shadow-[var(--shadow-card)]"
              >
                <div class="min-w-0">
                  <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ session.title }}</p>
                  <p class="tnum mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    {{ formatCampusInstant(session.scheduledAt) }} · {{ proposerLabel(session) }}
                  </p>
                </div>
                <div class="flex items-center gap-2">
                  <span
                    v-if="session.canRespond"
                    class="tone inline-flex h-[var(--badge-h)] items-center rounded-full bg-[var(--warn-wash)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--warn-ink)]"
                  >
                    Waiting on you
                  </span>
                  <RouterLink
                    :to="sessionLink(session)"
                    class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
                  >
                    {{ session.canRespond ? 'Respond' : 'View' }}
                  </RouterLink>
                </div>
              </li>
            </ul>
          </section>

          <!-- Needs follow-up -->
          <section v-if="space.overdueSessions.length" aria-labelledby="overdue-heading">
            <h2 id="overdue-heading" :class="labelClass">Needs follow-up</h2>
            <ul class="mt-2.5 space-y-2">
              <li
                v-for="session in space.overdueSessions"
                :key="session.id"
                class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-3.5 shadow-[var(--shadow-card)]"
              >
                <div class="min-w-0">
                  <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ session.title }}</p>
                  <p class="tnum mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    Scheduled {{ formatCampusInstant(session.scheduledAt) }} and not marked held.
                  </p>
                </div>
                <RouterLink
                  :to="sessionLink(session)"
                  class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
                >
                  Mark held
                </RouterLink>
              </li>
            </ul>
          </section>

          <!-- Goals summary -->
          <section aria-labelledby="goals-summary">
            <div class="flex items-center justify-between gap-3">
              <h2 id="goals-summary" :class="labelClass">Goals</h2>
              <button type="button" class="text-[length:var(--text-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 hover:decoration-current" @click="setTab('goals')">
                All goals
              </button>
            </div>
            <p v-if="!space.goals.length" class="mt-2.5 rounded-[var(--radius-container)] bg-[var(--surface-top)] px-4 py-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] shadow-[var(--shadow-card)]">
              No goals set yet. A program with steps is easier to finish than one with good intentions.
            </p>
            <ul v-else class="mt-2.5 space-y-2">
              <li v-for="goal in space.goals.slice(0, 3)" :key="goal.id" class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-3.5 shadow-[var(--shadow-card)]">
                <div class="flex items-center justify-between gap-3">
                  <p class="min-w-0 truncate text-[length:var(--text-body)] leading-[var(--leading-body)]" :class="goal.isAchieved ? 'text-[var(--ink-10)] line-through' : 'text-[var(--ink-12)]'">
                    {{ goal.title }}
                  </p>
                  <span class="tnum shrink-0 text-[length:var(--text-meta)] text-[var(--ink-10)]">{{ goal.progress }} / {{ goal.target }}</span>
                </div>
                <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--ink-3)]">
                  <div class="h-full rounded-full" :class="goal.isAchieved ? 'bg-[var(--accent)]' : 'bg-[var(--accent)]/55'" :style="{ width: `${Math.min(100, (goal.progress / goal.target) * 100)}%` }"></div>
                </div>
              </li>
            </ul>
          </section>
        </div>

        <aside class="min-w-0 space-y-4">
          <section class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]" aria-labelledby="people-heading">
            <h2 id="people-heading" :class="labelClass">In this program</h2>
            <ul class="mt-3 space-y-3">
              <li class="flex items-center gap-3">
                <UserAvatar :name="space.mentor.fullName" :avatar-url="space.mentor.avatarUrl" :size="32" />
                <div class="min-w-0">
                  <p class="truncate text-[length:var(--text-body)] text-[var(--ink-12)]">{{ space.mentor.fullName }}</p>
                  <p class="text-[length:var(--text-meta)] text-[var(--ink-10)]">Mentor</p>
                </div>
              </li>
              <li class="flex items-center gap-3">
                <UserAvatar :name="space.mentee.fullName" :avatar-url="space.mentee.avatarUrl" :size="32" tone="ink" />
                <div class="min-w-0">
                  <p class="truncate text-[length:var(--text-body)] text-[var(--ink-12)]">{{ space.mentee.fullName }}</p>
                  <p class="text-[length:var(--text-meta)] text-[var(--ink-10)]">Mentee</p>
                </div>
              </li>
            </ul>
              <RouterLink
                v-if="other"
                :to="`/mentors/${other.id}`"
                class="mt-3 inline-flex h-[var(--control-h-compact)] items-center gap-1.5 text-[length:var(--text-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 hover:decoration-current"
              >
                View their profile
                <UIcon name="i-lucide-arrow-up-right" class="size-3" />
              </RouterLink>

              <!-- Safety lives inside the program it protects; the owner is derived server-side -->
              <div class="mt-3 border-t border-[color:var(--line)] pt-3">
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] transition-colors hover:text-[var(--signal)]"
                  @click="openReport"
                >
                  <UIcon name="i-lucide-flag" class="size-3" />
                  Report a problem in this program
                </button>
                <!--
                  12-reports.md §Call sites — a mentoring report is the space's
                  stricter form, but its record is the same `GET /reports` list
                  every module writes to. The link opens it on the Mentoring
                  filter; the block list is one tab over on the same page.
                -->
                <RouterLink to="/reports?target=MENTORING" class="mt-1.5 flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] transition-colors hover:text-[var(--ink-12)]">
                  <UIcon name="i-lucide-shield-check" class="size-3" />
                  Reports and blocks
                </RouterLink>
              </div>
            </section>

          <section v-if="space.reviews.length" class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]" aria-labelledby="sidebar-reviews">
            <h2 id="sidebar-reviews" :class="labelClass">Reviews</h2>
            <ul class="mt-3 space-y-2.5">
              <li v-for="review in space.reviews.slice(0, 2)" :key="review.id" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)]">
                <p class="tnum flex items-center gap-1 text-[var(--accent-ink)]">
                  <UIcon name="i-lucide-star" class="size-3" />
                  {{ review.rating }}/5
                  <span class="ml-1 text-[var(--ink-11)]">by {{ reviewerName(review) }}</span>
                </p>
                <p v-if="review.comment" class="mt-0.5 line-clamp-2 text-[var(--ink-11)]">{{ review.comment }}</p>
              </li>
            </ul>
          </section>

          <section v-if="!isActive" class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
            <h2 :class="labelClass">Program closed</h2>
            <p v-if="space.endedAt" class="mt-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              Ended <RelativeTime :value="space.endedAt" mode="relative" />.
            </p>
            <p v-if="space.endReason" class="mt-1.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">{{ space.endReason }}</p>
          </section>
        </aside>
      </div>

      <!-- Goals -->
      <section v-else-if="tab === 'goals'" class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Goals</h2>
            <p class="mt-1 max-w-[56ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              Each goal counts steps. Moving the counter towards the target is the program's progress.
            </p>
          </div>
          <button
            v-if="isActive"
            type="button"
            class="inline-flex h-[var(--control-h-compact)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
            @click="goalOpen = !goalOpen; resetGoalDraft()"
          >
            <UIcon :name="goalOpen ? 'i-lucide-x' : 'i-lucide-plus'" class="size-3.5" />
            {{ goalOpen ? 'Cancel' : 'Add a goal' }}
          </button>
        </div>

        <form v-if="goalOpen" class="mt-4 space-y-3 rounded-[var(--radius-control)] bg-[var(--ink-3)] p-3.5" novalidate @submit.prevent="addGoal">
          <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <div>
              <label for="goal-title" class="block text-[length:var(--text-meta)] text-[var(--ink-11)]">Goal</label>
              <UInput
                id="goal-title"
                v-model="goalDraft.title"
                type="text"
                :maxlength="MENTORING_LIMITS.goalTitleMax"
                placeholder="e.g. Work ten recursion problems without hints"
                variant="none"
                class="mt-1 w-full"
                :ui="{ base: 'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--surface-top)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] focus:shadow-[0_0_0_2px_var(--focus-ring)]' }"
              />
            </div>
            <div>
              <label for="goal-target" class="block text-[length:var(--text-meta)] text-[var(--ink-11)]">Target steps</label>
              <UInput
                id="goal-target"
                v-model.number="goalDraft.target"
                type="number"
                :min="MENTORING_LIMITS.goalTargetMin"
                :max="MENTORING_LIMITS.goalTargetMax"
                variant="none"
                class="mt-1 w-full"
                :ui="{ base: 'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--surface-top)] px-3 tnum text-[length:var(--text-field)] text-[var(--ink-12)] focus:shadow-[0_0_0_2px_var(--focus-ring)]' }"
              />
            </div>
          </div>
          <div>
            <label for="goal-description" class="block text-[length:var(--text-meta)] text-[var(--ink-11)]">Notes (optional)</label>
            <UInput
              id="goal-description"
              v-model="goalDraft.description"
              type="text"
              :maxlength="MENTORING_LIMITS.goalDescriptionMax"
              placeholder="How will you know it is done?"
              variant="none"
              class="mt-1 w-full"
              :ui="{ base: 'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--surface-top)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] focus:shadow-[0_0_0_2px_var(--focus-ring)]' }"
            />
          </div>
          <p v-if="goalError" class="text-[length:var(--text-meta)] text-[var(--signal)]" role="alert">{{ goalError }}</p>
          <button
            type="submit"
            class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] disabled:opacity-60"
            :disabled="goalBusy"
          >
            <UIcon v-if="goalBusy" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            Save goal
          </button>
        </form>

        <p v-if="!space.goals.length" class="mt-4 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-4 py-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          No goals yet.
          <template v-if="isActive">Add the first one so the program has a finish line.</template>
        </p>

        <ul v-else class="mt-4 divide-y divide-[color:var(--line)] border-y border-[color:var(--line)]">
          <li v-for="goal in space.goals" :key="goal.id" class="py-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <p class="flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)]" :class="goal.isAchieved ? 'text-[var(--ink-10)]' : 'text-[var(--ink-12)]'">
                  <UIcon :name="goal.isAchieved ? 'i-lucide-check-circle-2' : 'i-lucide-circle'" class="size-4 shrink-0" :class="goal.isAchieved ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-8)]'" />
                  <span :class="goal.isAchieved ? 'line-through' : ''">{{ goal.title }}</span>
                </p>
                <p v-if="goal.description" class="mt-1 pl-6 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ goal.description }}</p>
                <div class="mt-2 flex items-center gap-3 pl-6">
                  <div class="h-1.5 w-full max-w-[16rem] overflow-hidden rounded-full bg-[var(--ink-3)]">
                    <div class="h-full rounded-full bg-[var(--accent)]" :style="{ width: `${Math.min(100, (goal.progress / goal.target) * 100)}%` }"></div>
                  </div>
                  <span class="tnum shrink-0 text-[length:var(--text-meta)] text-[var(--ink-10)]">{{ goal.progress }} / {{ goal.target }} steps</span>
                </div>
              </div>

              <div v-if="isActive" class="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  class="grid size-[var(--control-h-compact)] place-items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97] disabled:opacity-40"
                  :disabled="goal.progress <= 0 || goal.isAchieved"
                  :aria-label="`One step back on ${goal.title}`"
                  @click="stepGoal(goal, -1)"
                >
                  <UIcon name="i-lucide-minus" class="size-3.5" />
                </button>
                <button
                  type="button"
                  class="grid size-[var(--control-h-compact)] place-items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97] disabled:opacity-40"
                  :disabled="goal.isAchieved"
                  :aria-label="`One step forward on ${goal.title}`"
                  @click="stepGoal(goal, 1)"
                >
                  <UIcon name="i-lucide-plus" class="size-3.5" />
                </button>
                <button
                  type="button"
                  class="grid size-[var(--control-h-compact)] place-items-center rounded-[var(--radius-control)] text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--signal-wash)] hover:text-[var(--signal)] active:scale-[0.97] disabled:opacity-40"
                  :disabled="removingGoalId === goal.id"
                  :aria-label="`Remove ${goal.title}`"
                  @click="removeGoal(goal)"
                >
                  <UIcon name="i-lucide-trash-2" class="size-3.5" />
                </button>
              </div>
              <StatusChip v-else-if="goal.isAchieved" label="Achieved" tone="success" icon="i-lucide-flag" />
            </div>
          </li>
        </ul>
      </section>

      <!-- Sessions -->
      <section v-else-if="tab === 'sessions'" class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Sessions</h2>
            <p class="mt-1 max-w-[56ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              Proposals, confirmed times and history, in campus time.
            </p>
          </div>
          <RouterLink
            v-if="isActive"
            :to="`/mentoring/spaces/${space.id}/sessions`"
            class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-calendar-plus" class="size-3.5" />
            Propose a session
          </RouterLink>
        </div>

        <p
          v-if="!space.nextSession && !space.pendingSessions.length && !space.pastSessions.length && !space.overdueSessions.length"
          class="mt-4 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-4 py-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]"
        >
          No sessions yet. A first meeting is often the difference between a good intention and a program.
        </p>

        <ul v-else class="mt-4 divide-y divide-[color:var(--line)] border-y border-[color:var(--line)]">
          <li
            v-for="session in [space.nextSession, ...space.pendingSessions, ...space.overdueSessions, ...space.pastSessions].filter(Boolean) as MentoringSession[]"
            :key="`${session.id}-${session.status}-${session.scheduledAt}`"
          >
            <RouterLink
              :to="sessionLink(session)"
              class="flex flex-wrap items-center justify-between gap-3 py-3.5 transition-colors hover:bg-[var(--ink-1)]"
            >
              <div class="min-w-0">
                <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ session.title }}</p>
                <p class="tnum mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  {{ formatCampusInstant(session.scheduledAt) }} · {{ formatDuration(session.durationMinutes) }} · {{ SESSION_MODE_LABEL[session.mode] }}
                </p>
              </div>
              <div class="flex shrink-0 items-center gap-2">
                <span
                  v-if="session.pendingScheduledAt"
                  class="tone inline-flex h-[var(--badge-h)] items-center gap-1 rounded-full bg-[var(--warn-wash)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--warn-ink)]"
                >
                  <UIcon name="i-lucide-clock" class="size-3" />
                  New time proposed
                </span>
                <StatusChip :label="SESSION_STATUS[session.status].label" :tone="SESSION_STATUS[session.status].tone" :icon="SESSION_STATUS[session.status].icon" />
                <UIcon name="i-lucide-arrow-right" class="size-3.5 text-[var(--ink-8)]" />
              </div>
            </RouterLink>
          </li>
        </ul>
      </section>

      <!-- Resources -->
      <section v-else-if="tab === 'resources'" class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Shared resources</h2>
            <p class="mt-1 max-w-[56ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              Files from the library, shown here for both of you. Downloads still go through the library, so the point rules have not changed.
            </p>
          </div>
          <button
            v-if="isActive"
            type="button"
            class="inline-flex h-[var(--control-h-compact)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
            @click="openPicker"
          >
            <UIcon name="i-lucide-share-2" class="size-3.5" />
            Share a file
          </button>
        </div>

        <form v-if="resourcePickerOpen" class="mt-4 rounded-[var(--radius-control)] bg-[var(--ink-3)] p-3.5" @submit.prevent="searchResources">
          <div class="flex gap-2">
            <UInput
              v-model="pickerQuery"
              type="search"
              maxlength="200"
              placeholder="Search the library by title"
              variant="none"
              class="flex-1"
              aria-label="Search the library"
              :ui="{ base: 'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--surface-top)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] focus:shadow-[0_0_0_2px_var(--focus-ring)]' }"
            />
            <button type="submit" class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)]">
              Search
            </button>
            <button type="button" class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]" @click="resourcePickerOpen = false">
              Close
            </button>
          </div>
          <p v-if="pickerError" class="mt-2 text-[length:var(--text-meta)] text-[var(--signal)]">{{ pickerError }}</p>
          <div class="mt-2 max-h-60 overflow-y-auto">
            <p v-if="pickerLoading" class="px-2 py-2 text-[length:var(--text-meta)] text-[var(--ink-10)]">Searching…</p>
            <p v-else-if="!pickerItems.length" class="px-2 py-2 text-[length:var(--text-meta)] text-[var(--ink-10)]">Nothing in the library matches.</p>
            <button
              v-for="item in pickerItems"
              :key="item.id"
              type="button"
              class="flex w-full items-center justify-between gap-3 rounded-[var(--radius-control)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--ink-4)]"
              @click="shareResource(item.id)"
            >
              <span class="min-w-0">
                <span class="block truncate text-[length:var(--text-body)] text-[var(--ink-12)]">{{ item.title }}</span>
                <span class="tnum block text-[length:var(--text-meta)] text-[var(--ink-10)]">
                  {{ formatFileSize(item.fileSize) }} · {{ item.fileType.toUpperCase() }}<template v-if="item.courseCode"> · {{ item.courseCode }}</template>
                </span>
              </span>
              <UIcon name="i-lucide-plus" class="size-3.5 shrink-0 text-[var(--accent-ink)]" />
            </button>
          </div>
        </form>

        <p v-if="!space.resources.length" class="mt-4 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-4 py-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          No shared files yet. Sharing only stores a link; it never copies the file.
        </p>

        <ul v-else class="mt-4 divide-y divide-[color:var(--line)] border-y border-[color:var(--line)]">
          <li v-for="resource in space.resources" :key="resource.id" class="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div class="min-w-0">
              <RouterLink :to="`/resources/${resource.id}`" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] transition-colors hover:text-[var(--accent-ink)]">
                {{ resource.title }}
              </RouterLink>
              <p class="tnum mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                {{ formatFileSize(resource.fileSize) }} · {{ resource.fileType.toUpperCase() }} · shared by {{ resource.uploader.fullName === space.mentor.fullName ? 'the mentor' : 'the mentee' }}
              </p>
            </div>
            <button
              v-if="isActive && resource.addedById === myId"
              type="button"
              class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] px-2.5 text-[length:var(--text-meta)] text-[var(--ink-10)] transition-colors hover:bg-[var(--signal-wash)] hover:text-[var(--signal)]"
              @click="unshareResource(resource.id)"
            >
              Remove
            </button>
          </li>
        </ul>
      </section>

      <!-- Chat: the workspace module's chat over `chatWorkspaceId` -->
      <div v-else-if="tab === 'chat'" class="mt-5">
        <MentoringChat
          v-if="space.chatWorkspaceId"
          :chat-workspace-id="space.chatWorkspaceId"
          :can-send="isActive"
          :counterpart-name="other?.fullName ?? 'your mentor'"
        />
        <div v-else class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
          <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            The private chat is still being set up for this program. Reload this page in a moment; nothing you did is lost.
          </p>
        </div>
      </div>

      <!-- Reviews -->
      <section v-else-if="tab === 'reviews'" class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
        <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Reviews</h2>
        <p class="mt-1 max-w-[56ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          Both sides review once the program is closed. Each review names who rated whom.
        </p>

        <p v-if="!space.reviews.length" class="mt-4 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-4 py-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          <template v-if="isActive">Reviews unlock when the program is closed.</template>
          <template v-else>No reviews left yet. The closing summary is where you write yours.</template>
        </p>

        <ul v-else class="mt-4 space-y-3">
          <li v-for="review in space.reviews" :key="review.id" class="rounded-[var(--radius-control)] border border-[color:var(--line)] p-4">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span class="tnum inline-flex items-center gap-1 text-[length:var(--text-body)] text-[var(--accent-ink)]">
                <UIcon name="i-lucide-star" class="size-3.5" />
                {{ review.rating }}/5
              </span>
              <span class="text-[length:var(--text-meta)] text-[var(--ink-11)]">
                {{ reviewerName(review) }} {{ review.kind === 'COMPLETION' ? 'on the program' : 'on a session' }}
              </span>
              <RelativeTime :value="review.createdAt" mode="relative" class="ml-auto text-[length:var(--text-meta)] text-[var(--ink-10)]" />
            </div>
            <p v-if="review.comment" class="mt-2 text-[length:var(--text-body)] leading-[1.65] text-[var(--ink-11)]">{{ review.comment }}</p>
          </li>
        </ul>
      </section>

      <!-- Report: a reason, the facts, and optionally the session that went wrong -->
      <div
        v-if="reportOpen"
        class="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[var(--rail)]/45 px-5 py-9 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        @click.self="reportOpen = false"
        @keydown.esc="reportOpen = false"
      >
        <div class="tone surface-overlay w-full max-w-[32rem] rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-modal)]">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2 id="report-title" class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">
                Report a problem in this program
              </h2>
              <p class="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
                The admins see this. Your partner is not told, and the report is filed against the program you share.
              </p>
            </div>
            <button type="button" class="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-10)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" aria-label="Close" @click="reportOpen = false">
              <UIcon name="i-lucide-x" class="size-4" />
            </button>
          </div>

          <form class="mt-4 space-y-3.5" novalidate @submit.prevent="submitReport">
            <fieldset>
              <legend class="mb-2 text-[length:var(--text-meta)] text-[var(--ink-11)]">What happened?</legend>
              <div class="grid gap-2 sm:grid-cols-2">
                <label
                  v-for="option in reportReasons"
                  :key="option.value"
                  class="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] border px-3 py-2 text-[length:var(--text-body)] transition-colors"
                  :class="
                    reportDraft.reason === option.value
                      ? 'border-[var(--accent-ink)] bg-[var(--accent-wash)] text-[var(--accent-ink)]'
                      : 'border-[color:var(--line)] text-[var(--ink-11)] hover:border-[var(--ink-8)] hover:text-[var(--ink-12)]'
                  "
                >
                  <input v-model="reportDraft.reason" type="radio" :value="option.value" class="sr-only" />
                  <span
                    class="grid size-3.5 shrink-0 place-items-center rounded-full border"
                    :class="reportDraft.reason === option.value ? 'border-[var(--accent-ink)]' : 'border-[var(--ink-8)]'"
                    aria-hidden="true"
                  >
                    <span v-if="reportDraft.reason === option.value" class="size-1.5 rounded-full bg-[var(--accent-ink)]"></span>
                  </span>
                  {{ option.label }}
                </label>
              </div>
            </fieldset>

            <div v-if="allSessions.length">
              <label for="report-session" class="block text-[length:var(--text-meta)] text-[var(--ink-11)]">Which session? (optional)</label>
              <USelect
                id="report-session"
                :model-value="reportDraft.sessionId || 'none'"
                :items="[{ label: 'Not about one session', value: 'none' }, ...allSessions.map((s) => ({ label: `${formatCampusInstant(s.scheduledAt)} — ${s.title}`, value: s.id }))]"
                variant="none"
                class="mt-1 w-full"
                :ui="{ base: 'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] pr-8 focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]' }"
                @update:model-value="reportDraft.sessionId = $event === 'none' ? '' : String($event ?? '')"
              />
            </div>

            <div>
              <label for="report-details" class="block text-[length:var(--text-meta)] text-[var(--ink-11)]">What should the admins know?</label>
              <textarea
                id="report-details"
                v-model="reportDraft.details"
                rows="4"
                :maxlength="MENTORING_LIMITS.reportDetailsMax"
                placeholder="Point at what happened and when. A sentence or two is enough."
                class="mt-1 w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-3 text-[length:var(--text-field)] leading-[1.6] text-[var(--ink-12)] outline-none placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
              ></textarea>
              <div class="mt-1.5 flex items-center justify-between text-[length:var(--text-meta)] text-[var(--ink-10)]">
                <span>{{ MENTORING_LIMITS.reportDetailsMin }} characters minimum</span>
                <span class="tnum">{{ reportDetailsLength }}/{{ MENTORING_LIMITS.reportDetailsMax }}</span>
              </div>
            </div>

            <p v-if="reportError" class="text-[length:var(--text-meta)] text-[var(--signal)]" role="alert">{{ reportError }}</p>

            <div class="flex items-center justify-end gap-3 border-t border-[color:var(--line)] pt-4">
              <button type="button" class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" @click="reportOpen = false">
                Cancel
              </button>
              <button
                type="submit"
                class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--signal)] px-4 text-[length:var(--text-body)] text-white transition-opacity hover:opacity-90 disabled:opacity-55"
                :disabled="!canReport || reportBusy"
              >
                <UIcon v-if="reportBusy" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
                Send report
              </button>
            </div>
          </form>
        </div>
      </div>

      <!-- End program: reason required; chat is kept; reviews unlock -->
      <div
        v-if="endOpen"
        class="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[var(--rail)]/45 px-5 py-9 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="end-title"
        @click.self="endOpen = false"
      >
        <div class="tone surface-overlay w-full max-w-[28rem] rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-modal)]">
          <h2 id="end-title" class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">End this program?</h2>
          <p class="mt-1.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            It ends for both of you. Chat history is kept, the closing summary is generated, and both of you can leave a review.
          </p>
          <div class="mt-3">
            <label for="end-reason" class="block text-[length:var(--text-meta)] text-[var(--ink-11)]">Why is it ending?</label>
            <textarea
              id="end-reason"
              v-model="endReason"
              rows="3"
              :maxlength="MENTORING_LIMITS.endReasonMax"
              placeholder="e.g. I finished the paper I needed help with and passed it."
              class="mt-1.5 w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-3 text-[length:var(--text-field)] leading-[1.6] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
            ></textarea>
            <p class="mt-1.5 text-[length:var(--text-meta)] text-[var(--ink-10)]">
              {{ endReasonLength < MENTORING_LIMITS.endReasonMin ? `At least ${MENTORING_LIMITS.endReasonMin} characters.` : 'Goes to them with the closure.' }}
            </p>
          </div>
          <p v-if="endError" class="mt-2 text-[length:var(--text-meta)] text-[var(--signal)]" role="alert">{{ endError }}</p>
          <div class="mt-4 flex items-center justify-end gap-3 border-t border-[color:var(--line)] pt-4">
            <button type="button" class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" @click="endOpen = false">
              Keep it running
            </button>
            <button
              type="button"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--warn-wash)] px-4 text-[length:var(--text-body)] text-[var(--warn-ink)] transition-opacity hover:opacity-90 disabled:opacity-55"
              :disabled="ending || endReasonLength < MENTORING_LIMITS.endReasonMin"
              @click="endProgram"
            >
              <UIcon v-if="ending" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
              End program
            </button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>






