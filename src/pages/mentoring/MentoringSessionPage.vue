<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import StatusChip from '@/components/mentoring/StatusChip.vue'
import { ApiError } from '@/lib/http'
import {
  MENTORING_LIMITS,
  mentoringApi,
  type SessionDetail,
  type SessionEvent,
  type SessionMode,
} from '@/lib/mentoring-api'
import { SESSION_MODE_LABEL, SESSION_STATUS } from '@/lib/mentoring-status'
import {
  CAMPUS_ZONE,
  formatCampusInstant,
  formatDuration,
  instantToWallClock,
  wallClockToInstant,
} from '@/lib/mentoring-time'

const route = useRoute()
const router = useRouter()
const toast = useToast()

const spaceId = computed(() => String(route.params.id ?? ''))
const sessionId = computed(() => String(route.params.sessionId ?? ''))

const session = ref<SessionDetail | null>(null)
const loading = ref(true)
const notFound = ref(false)
const failed = ref(false)
const busy = ref(false)
const actionError = ref('')

async function load() {
  loading.value = true
  notFound.value = false
  failed.value = false
  session.value = null
  if (!/^[0-9a-fA-F-]{36}$/.test(sessionId.value)) {
    notFound.value = true
    loading.value = false
    return
  }
  try {
    session.value = await mentoringApi.session(spaceId.value, sessionId.value)
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch([spaceId, sessionId], () => void load())

// ── Derived state: displayed, never re-derived into a rule ────────────────
const isCompleted = computed(() => session.value?.status === 'COMPLETED')
const isProposed = computed(() => session.value?.status === 'PROPOSED')
const isScheduled = computed(() => session.value?.status === 'SCHEDULED')
const hasPendingTime = computed(() => Boolean(session.value?.pendingScheduledAt))
const isClosed = computed(() => {
  const status = session.value?.status
  return status === 'CANCELLED' || status === 'EXPIRED' || status === 'DECLINED'
})

const canEdit = computed(() => Boolean(session.value) && !isCompleted.value && !isClosed.value)
const canCancel = computed(() => isProposed.value || isScheduled.value)
const canRemindComplete = computed(() => isScheduled.value)
const canReschedule = computed(() => isScheduled.value)
const canRate = computed(() => isCompleted.value)

// ── Respond (confirm / decline) ──────────────────────────────────────────
const declineReason = ref('')
const declineOpen = ref(false)

async function respond(action: 'CONFIRM' | 'DECLINE') {
  if (!session.value || busy.value) return
  if (action === 'DECLINE' && declineReason.value.trim().length === 0) {
    actionError.value = 'Say why you cannot make it. It goes to them with the decline.'
    return
  }
  busy.value = true
  actionError.value = ''
  try {
    await mentoringApi.respondSession(spaceId.value, sessionId.value, action, action === 'DECLINE' ? declineReason.value.trim() : undefined)
    declineOpen.value = false
    declineReason.value = ''
    toast.add({
      title: action === 'CONFIRM' ? 'Session confirmed' : 'Session declined',
      color: 'primary',
      icon: action === 'CONFIRM' ? 'i-lucide-check' : 'i-lucide-x',
    })
    await load()
  } catch (error) {
    actionError.value = error instanceof ApiError ? error.message : 'That did not go through. Try again.'
  } finally {
    busy.value = false
  }
}

async function complete() {
  if (!session.value || busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    await mentoringApi.completeSession(spaceId.value, sessionId.value)
    toast.add({ title: 'Session marked held', color: 'primary', icon: 'i-lucide-check-check' })
    await load()
  } catch (error) {
    actionError.value = error instanceof ApiError ? error.message : 'That did not go through.'
  } finally {
    busy.value = false
  }
}

async function withdraw() {
  if (!session.value || busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    await mentoringApi.removeSession(spaceId.value, sessionId.value)
    toast.add({ title: 'Proposal withdrawn', color: 'primary', icon: 'i-lucide-undo-2' })
    void router.push(`/mentoring/spaces/${spaceId.value}?tab=sessions`)
  } catch (error) {
    actionError.value = error instanceof ApiError ? error.message : 'That did not go through.'
    busy.value = false
  }
}

// ── Cancel (reason required) ─────────────────────────────────────────────
const cancelOpen = ref(false)
const cancelReason = ref('')

async function cancel() {
  if (!session.value || busy.value) return
  const reason = cancelReason.value.trim()
  if (reason.length < 3) {
    actionError.value = 'Give a short reason, at least three characters.'
    return
  }
  busy.value = true
  actionError.value = ''
  try {
    await mentoringApi.cancelSession(spaceId.value, sessionId.value, reason)
    cancelOpen.value = false
    cancelReason.value = ''
    toast.add({ title: 'Session cancelled', color: 'primary', icon: 'i-lucide-ban' })
    await load()
  } catch (error) {
    actionError.value = error instanceof ApiError ? error.message : 'That did not go through.'
  } finally {
    busy.value = false
  }
}

// ── Reschedule: a proposal the other side confirms ───────────────────────
const rescheduleOpen = ref(false)
const reschedule = reactive({ when: '', reason: '' })

function openReschedule() {
  if (!session.value) return
  reschedule.when = instantToWallClock(session.value.scheduledAt)
  reschedule.reason = ''
  actionError.value = ''
  rescheduleOpen.value = true
}

async function submitReschedule() {
  if (!session.value || busy.value) return
  const scheduledAt = wallClockToInstant(reschedule.when)
  if (!scheduledAt) {
    actionError.value = 'Choose a date and time.'
    return
  }
  busy.value = true
  actionError.value = ''
  try {
    await mentoringApi.rescheduleSession(spaceId.value, sessionId.value, {
      scheduledAt,
      ...(reschedule.reason.trim() ? { reason: reschedule.reason.trim() } : {}),
    })
    rescheduleOpen.value = false
    toast.add({
      title: 'New time proposed',
      description: 'The other side has to confirm it before it becomes the session time.',
      color: 'primary',
      icon: 'i-lucide-calendar-clock',
    })
    await load()
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) actionError.value = `${error.message} Pick another time.`
    else actionError.value = error instanceof ApiError ? error.message : 'That did not go through.'
  } finally {
    busy.value = false
  }
}

// ── Edit content only (never the time) ───────────────────────────────────
const editOpen = ref(false)
const edit = reactive({ title: '', topic: '', mode: 'ONLINE' as SessionMode, location: '', notes: '' })

function openEdit() {
  if (!session.value) return
  edit.title = session.value.title
  edit.topic = session.value.topic ?? ''
  edit.mode = session.value.mode
  edit.location = session.value.location ?? ''
  edit.notes = session.value.notes ?? ''
  actionError.value = ''
  editOpen.value = true
}

async function saveEdit() {
  if (!session.value || busy.value) return
  if (edit.title.trim().length < MENTORING_LIMITS.sessionTitleMin) {
    actionError.value = `Keep the name at least ${MENTORING_LIMITS.sessionTitleMin} characters.`
    return
  }
  busy.value = true
  actionError.value = ''
  try {
    await mentoringApi.updateSession(spaceId.value, sessionId.value, {
      title: edit.title.trim(),
      topic: edit.topic.trim(),
      mode: edit.mode,
      location: edit.location.trim(),
      notes: edit.notes.trim(),
    })
    editOpen.value = false
    toast.add({ title: 'Session updated', color: 'primary', icon: 'i-lucide-pen-line' })
    await load()
  } catch (error) {
    actionError.value = error instanceof ApiError ? error.message : 'That did not go through.'
  } finally {
    busy.value = false
  }
}

// ── Session review (one per side, completed sessions only) ───────────────
const rating = ref(0)
const reviewComment = ref('')
const reviewSubmitted = ref(false)

async function submitReview() {
  if (!session.value || busy.value || rating.value < 1) return
  busy.value = true
  actionError.value = ''
  try {
    await mentoringApi.reviewSession(spaceId.value, sessionId.value, {
      rating: rating.value,
      ...(reviewComment.value.trim() ? { comment: reviewComment.value.trim() } : {}),
    })
    reviewSubmitted.value = true
    toast.add({ title: 'Review sent', color: 'primary', icon: 'i-lucide-star' })
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      reviewSubmitted.value = true
      actionError.value = 'You have already reviewed this session.'
    } else {
      actionError.value = error instanceof ApiError ? error.message : 'That did not go through.'
    }
  } finally {
    busy.value = false
  }
}

// ── Timeline: the audit trail, rendered chronologically and never collapsed ──
const EVENT_LABEL: Record<SessionEvent['type'], string> = {
  PROPOSED: 'Proposed',
  CONFIRMED: 'Confirmed',
  DECLINED: 'Declined',
  CANCELLED: 'Cancelled',
  COMPLETED: 'Marked held',
  RESCHEDULE_PROPOSED: 'New time proposed',
  RESCHEDULE_CONFIRMED: 'New time confirmed',
  RESCHEDULE_DECLINED: 'New time declined',
}

function eventTone(type: SessionEvent['type']): 'success' | 'waiting' | 'danger' | 'neutral' {
  if (type === 'CONFIRMED' || type === 'COMPLETED' || type === 'RESCHEDULE_CONFIRMED') return 'success'
  if (type === 'PROPOSED' || type === 'RESCHEDULE_PROPOSED') return 'waiting'
  if (type === 'DECLINED' || type === 'RESCHEDULE_DECLINED') return 'danger'
  return 'neutral'
}

const labelClass = 'text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]'
const well =
  'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]'
const fieldLabel = 'block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]'
</script>

<template>
  <div class="mx-auto w-full max-w-[60rem]">
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>

    <div v-else-if="notFound" class="py-13">
      <EmptyState
        icon="i-lucide-calendar-x"
        title="This session is not available"
        description="It may not exist, or you may not be one of the two people in this program."
        action-label="Back to the space"
        @action="router.push(`/mentoring/spaces/${spaceId}?tab=sessions`)"
      />
    </div>

    <ErrorState v-else-if="failed" title="This session could not be loaded" message="Try again in a moment." @retry="load" />

    <template v-else-if="session">
      <RouterLink
        :to="`/mentoring/spaces/${spaceId}?tab=sessions`"
        class="inline-flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] transition-colors hover:text-[var(--ink-12)]"
      >
        <UIcon name="i-lucide-arrow-left" class="size-3.5" />
        Back to the space
      </RouterLink>

      <header class="mt-4 border-b border-[color:var(--line)] pb-5">
        <div class="flex flex-wrap items-center gap-2">
          <StatusChip :label="SESSION_STATUS[session.status].label" :tone="SESSION_STATUS[session.status].tone" :icon="SESSION_STATUS[session.status].icon" size="md" />
          <span v-if="hasPendingTime" class="tone inline-flex h-[var(--badge-h)] items-center gap-1 rounded-full bg-[var(--warn-wash)] px-2 text-[length:var(--text-meta)] text-[var(--warn-ink)]">
            <UIcon name="i-lucide-clock" class="size-3" />
            New time proposed
          </span>
          <span v-if="session.outsideAvailability" class="tone inline-flex h-[var(--badge-h)] items-center gap-1 rounded-full bg-[var(--warn-wash)] px-2 text-[length:var(--text-meta)] text-[var(--warn-ink)]">
            <UIcon name="i-lucide-triangle-alert" class="size-3" />
            Outside published availability
          </span>
        </div>
        <h1 class="mt-2.5 text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
          {{ session.title }}
        </h1>
        <p v-if="session.topic" class="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">{{ session.topic }}</p>
      </header>

      <div class="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div class="min-w-0 space-y-5">
          <section class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="when-heading">
            <h2 id="when-heading" :class="labelClass">The time</h2>
            <p class="tnum mt-2 flex items-center gap-2 text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">
              <UIcon name="i-lucide-calendar" class="size-4 text-[var(--ink-10)]" />
              {{ formatCampusInstant(session.scheduledAt) }}
            </p>
            <p class="tnum mt-1 flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              <UIcon name="i-lucide-timer" class="size-4 text-[var(--ink-10)]" />
              {{ formatDuration(session.durationMinutes) }} · {{ SESSION_MODE_LABEL[session.mode] }}
              <template v-if="session.location"> · {{ session.location }}</template>
            </p>

            <!-- A pending change sits beside the live time, never instead of it -->
            <div v-if="session.pendingScheduledAt" class="mt-3 rounded-[var(--radius-control)] bg-[var(--warn-wash)] px-3.5 py-3">
              <p class="tnum flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--warn-ink)]">
                <UIcon name="i-lucide-calendar-clock" class="size-4" />
                Proposed: {{ formatCampusInstant(session.pendingScheduledAt) }}
              </p>
              <p v-if="session.pendingReason" class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--warn-ink)]">{{ session.pendingReason }}</p>
            </div>

            <p v-if="session.notes" class="mt-3 whitespace-pre-line border-t border-[color:var(--line)] pt-3 text-[length:var(--text-body)] leading-[1.65] text-[var(--ink-11)]">{{ session.notes }}</p>
            <p v-if="session.declineReason" class="mt-3 rounded-[var(--radius-control)] bg-[var(--root-ink-3)] px-3.5 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              {{ session.declineReason }}
            </p>
          </section>

          <!-- Actions -->
          <section v-if="!isClosed || canRate" class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="actions-heading">
            <h2 id="actions-heading" :class="labelClass">Actions</h2>

            <div v-if="actionError" class="mt-2 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3.5 py-2.5" role="alert">
              <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]">{{ actionError }}</p>
            </div>

            <div class="mt-3 flex flex-wrap items-center gap-2">
              <template v-if="session.canRespond">
                <button type="button" class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-4 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale] duration-[var(--dur-hover)] active:scale-[0.97] disabled:opacity-60" :disabled="busy" @click="respond('CONFIRM')">
                  <UIcon name="i-lucide-check" class="size-4" />
                  Confirm
                </button>
                <button type="button" class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--signal)] shadow-[var(--shadow-button)] transition-colors hover:bg-[var(--signal-wash)]" @click="declineOpen = true; actionError = ''">
                  <UIcon name="i-lucide-x" class="size-4" />
                  Can't make it
                </button>
              </template>

              <button v-if="canRemindComplete" type="button" class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97] disabled:opacity-60" :disabled="busy" @click="complete">
                <UIcon name="i-lucide-check-check" class="size-4" />
                Mark as held
              </button>

              <button v-if="canReschedule" type="button" class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" @click="openReschedule">
                <UIcon name="i-lucide-calendar-clock" class="size-4" />
                Reschedule
              </button>

              <button v-if="canEdit" type="button" class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" @click="openEdit">
                <UIcon name="i-lucide-pen-line" class="size-4" />
                Edit details
              </button>

              <button v-if="session.canWithdraw" type="button" class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] disabled:opacity-60" :disabled="busy" @click="withdraw">
                <UIcon name="i-lucide-undo-2" class="size-4" />
                Withdraw
              </button>

              <button v-if="canCancel" type="button" class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-colors hover:bg-[var(--signal-wash)] hover:text-[var(--signal)]" @click="cancelOpen = true; actionError = ''">
                <UIcon name="i-lucide-ban" class="size-4" />
                Cancel
              </button>
            </div>

            <p v-if="isCompleted" class="mt-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              This session is closed and read-only. A completed session cannot be edited, moved or cancelled.
            </p>
            <p v-else-if="!session.canRespond && isProposed" class="mt-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              You proposed this time. Only the other side can confirm it.
            </p>
            <p v-else-if="hasPendingTime && !session.canRespond" class="mt-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              You proposed the new time. The other side has to confirm it.
            </p>
          </section>

          <!-- Rate a completed session -->
          <section v-if="canRate" class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="rate-heading">
            <h2 id="rate-heading" :class="labelClass">Rate this session</h2>
            <template v-if="reviewSubmitted">
              <p class="mt-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
                Your rating is recorded. You can still see it under the program's reviews.
              </p>
            </template>
            <form v-else class="mt-3 space-y-3" @submit.prevent="submitReview">
              <div class="flex items-center gap-1" role="radiogroup" aria-label="Rating out of five">
                <button
                  v-for="n in 5"
                  :key="n"
                  type="button"
                  class="grid size-9 place-items-center rounded-[var(--radius-control)] transition-[background-color,color,scale] duration-[var(--dur-hover)] active:scale-[0.92]"
                  :class="n <= rating ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-8)] hover:text-[var(--ink-10)]'"
                  role="radio"
                  :aria-checked="rating === n"
                  :aria-label="`${n} of 5`"
                  @click="rating = n"
                >
                  <UIcon name="i-lucide-star" class="size-5" :class="n <= rating ? 'fill-current' : ''" />
                </button>
                <span class="tnum ml-1 text-[length:var(--text-meta)] text-[var(--ink-10)]">{{ rating }}/5</span>
              </div>
              <textarea
                v-model="reviewComment"
                rows="2"
                :maxlength="MENTORING_LIMITS.reviewCommentMax"
                placeholder="What worked, and what would help next time?"
                class="w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-2.5 text-[length:var(--text-field)] leading-[1.6] text-[var(--ink-12)] outline-none placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
              ></textarea>
              <button type="submit" class="tone inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] disabled:opacity-55" :disabled="rating < 1 || busy">
                Send review
              </button>
            </form>
          </section>

          <!-- Timeline -->
          <section aria-labelledby="timeline-heading">
            <h2 id="timeline-heading" :class="labelClass">History</h2>
            <ol class="mt-3 border-l border-[color:var(--line)] pl-4">
              <li v-for="event in session.events" :key="event.id" class="relative pb-4 last:pb-0">
                <span
                  class="absolute -left-[1.32rem] top-1.5 size-2 rounded-full ring-2 ring-[var(--canvas)]"
                  :class="
                    eventTone(event.type) === 'success'
                      ? 'bg-[var(--accent)]'
                      : eventTone(event.type) === 'waiting'
                        ? 'bg-[var(--warn)]'
                        : eventTone(event.type) === 'danger'
                          ? 'bg-[var(--signal)]'
                          : 'bg-[var(--ink-8)]'
                  "
                  aria-hidden="true"
                ></span>
                <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <StatusChip :label="EVENT_LABEL[event.type]" :tone="eventTone(event.type)" />
                  <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                    {{ formatCampusInstant(event.createdAt) }}
                  </span>
                </div>
                <p v-if="event.fromScheduledAt || event.toScheduledAt" class="tnum mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                  <template v-if="event.fromScheduledAt && event.toScheduledAt">
                    {{ formatCampusInstant(event.fromScheduledAt) }} → {{ formatCampusInstant(event.toScheduledAt) }}
                  </template>
                  <template v-else-if="event.toScheduledAt">{{ formatCampusInstant(event.toScheduledAt) }}</template>
                  <template v-else>{{ formatCampusInstant(event.fromScheduledAt!) }}</template>
                </p>
                <p v-if="event.reason" class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">“{{ event.reason }}”</p>
              </li>
            </ol>
          </section>
        </div>

        <aside class="min-w-0 space-y-3">
          <section class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]" aria-labelledby="people-heading">
            <h2 id="people-heading" :class="labelClass">People</h2>
            <p class="mt-2 flex items-center gap-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
              Proposed by the {{ session.proposedByRole.toLowerCase() }}
            </p>
            <p v-if="session.pendingProposedByRole" class="mt-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
              New time proposed by the {{ session.pendingProposedByRole.toLowerCase() }}
            </p>
            <p class="mt-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ CAMPUS_ZONE }} — every time here is campus time.</p>
          </section>

          <p v-if="isCompleted" class="rounded-[var(--radius-container)] bg-[var(--accent-wash)] px-4 py-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)]">
            <UIcon name="i-lucide-check-check" class="mr-1 size-3.5" />
            Held {{ session.completedAt ? formatCampusInstant(session.completedAt) : '' }}
          </p>
          <p v-else-if="session.isPast && isScheduled" class="rounded-[var(--radius-container)] bg-[var(--warn-wash)] px-4 py-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--warn-ink)]">
            This time has passed and the session is still scheduled. Mark it held, or cancel it with a reason.
          </p>
          <p class="flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            <RelativeTime :value="session.scheduledAt" mode="relative" />
            <UIcon name="i-lucide-arrow-up-right" class="size-3" />
          </p>
        </aside>
      </div>

      <!-- Inline panels -->
      <section v-if="declineOpen" class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
        <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Decline this time</h2>
        <p class="mt-1 text-[length:var(--text-body)] text-[var(--ink-11)]">A reason is required, and they read it.</p>
        <textarea v-model="declineReason" rows="2" :maxlength="MENTORING_LIMITS.decisionReasonMax" class="mt-3 w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-2.5 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]" placeholder="e.g. I have a lab session at that hour."></textarea>
        <div class="mt-3 flex gap-2.5">
          <button type="button" class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--signal)] px-3 text-[length:var(--text-body)] text-white disabled:opacity-55" :disabled="busy || !declineReason.trim()" @click="respond('DECLINE')">Decline time</button>
          <button type="button" class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]" @click="declineOpen = false">Back</button>
        </div>
      </section>

      <section v-if="cancelOpen" class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
        <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Cancel the session</h2>
        <p class="mt-1 text-[length:var(--text-body)] text-[var(--ink-11)]">Either side can cancel a live session, but a reason is required.</p>
        <textarea v-model="cancelReason" rows="2" :maxlength="MENTORING_LIMITS.decisionReasonMax" class="mt-3 w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-2.5 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]" placeholder="Why is this session off?"></textarea>
        <div class="mt-3 flex gap-2.5">
          <button type="button" class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--signal)] px-3 text-[length:var(--text-body)] text-white disabled:opacity-55" :disabled="busy || cancelReason.trim().length < 3" @click="cancel">Cancel session</button>
          <button type="button" class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]" @click="cancelOpen = false">Keep it</button>
        </div>
      </section>

      <section v-if="rescheduleOpen" class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
        <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Propose a new time</h2>
        <p class="mt-1 text-[length:var(--text-body)] text-[var(--ink-11)]">
          The session keeps its current time until the other side confirms. It must start at least 30 minutes from now, and must not overlap either of your sessions.
        </p>
        <p v-if="actionError" class="mt-2 text-[length:var(--text-meta)] text-[var(--signal)]" role="alert">{{ actionError }}</p>
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label for="reschedule-when" :class="fieldLabel">New start (Asia/Kuala Lumpur)</label>
            <UInput id="reschedule-when" v-model="reschedule.when" type="datetime-local" variant="none" class="mt-1 w-full" :ui="{ base: `${well} tnum` }" />
          </div>
          <div>
            <label for="reschedule-reason" :class="fieldLabel">Reason (optional)</label>
            <UInput id="reschedule-reason" v-model="reschedule.reason" type="text" :maxlength="MENTORING_LIMITS.decisionReasonMax" placeholder="e.g. I am running late from a lab" variant="none" class="mt-1 w-full" :ui="{ base: well }" />
          </div>
        </div>
        <div class="mt-3 flex gap-2.5">
          <button type="button" class="tone inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] disabled:opacity-55" :disabled="busy" @click="submitReschedule">Send the new time</button>
          <button type="button" class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]" @click="rescheduleOpen = false">Back</button>
        </div>
      </section>

      <section v-if="editOpen" class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
        <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Edit the details</h2>
        <p class="mt-1 text-[length:var(--text-body)] text-[var(--ink-11)]">Content only. Moving the time is a reschedule, so the other side has to agree.</p>
        <p v-if="actionError" class="mt-2 text-[length:var(--text-meta)] text-[var(--signal)]" role="alert">{{ actionError }}</p>
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <div class="sm:col-span-2">
            <label for="edit-title" :class="fieldLabel">Name</label>
            <UInput id="edit-title" v-model="edit.title" type="text" :maxlength="MENTORING_LIMITS.sessionTitleMax" variant="none" class="mt-1 w-full" :ui="{ base: well }" />
          </div>
          <div>
            <label for="edit-topic" :class="fieldLabel">Topic</label>
            <UInput id="edit-topic" v-model="edit.topic" type="text" :maxlength="MENTORING_LIMITS.sessionTopicMax" variant="none" class="mt-1 w-full" :ui="{ base: well }" />
          </div>
          <div>
            <label for="edit-mode" :class="fieldLabel">Where</label>
            <USelect id="edit-mode" :model-value="edit.mode" :items="[{ label: 'Online', value: 'ONLINE' }, { label: 'In person', value: 'IN_PERSON' }]" variant="none" class="mt-1 w-full" :ui="{ base: `${well} pr-8` }" @update:model-value="edit.mode = $event as SessionMode" />
          </div>
          <div class="sm:col-span-2">
            <label for="edit-location" :class="fieldLabel">Room or link</label>
            <UInput id="edit-location" v-model="edit.location" type="text" :maxlength="MENTORING_LIMITS.sessionLocationMax" variant="none" class="mt-1 w-full" :ui="{ base: well }" />
          </div>
          <div class="sm:col-span-2">
            <label for="edit-notes" :class="fieldLabel">Notes</label>
            <textarea id="edit-notes" v-model="edit.notes" rows="2" :maxlength="MENTORING_LIMITS.sessionNotesMax" class="mt-1 w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-2.5 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"></textarea>
          </div>
        </div>
        <div class="mt-3 flex gap-2.5">
          <button type="button" class="tone inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] disabled:opacity-55" :disabled="busy" @click="saveEdit">Save changes</button>
          <button type="button" class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]" @click="editOpen = false">Back</button>
        </div>
      </section>
    </template>
  </div>
</template>



