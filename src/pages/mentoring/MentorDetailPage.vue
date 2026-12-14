<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import TagList from '@/components/common/TagList.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import AvailabilityGrid from '@/components/mentoring/AvailabilityGrid.vue'
import TrustRow from '@/components/mentoring/TrustRow.vue'
import { ApiError } from '@/lib/http'
import {
  MENTORING_LIMITS,
  mentoringApi,
  type AvailabilityResponse,
  type MentorDetail,
} from '@/lib/mentoring-api'
import {
  addDaysToKey,
  daysBetweenKeys,
  formatDayKey,
  formatWindow,
  todayDayKey,
} from '@/lib/mentoring-time'
import { LEVEL_LABEL, TRUST_TOOLTIPS } from '@/lib/mentoring-status'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()
const toast = useToast()

const mentor = ref<MentorDetail | null>(null)
const loading = ref(true)
const notFound = ref(false)
const failed = ref(false)

// ── Bookable windows ──────────────────────────────────────────────────────
const RANGE_MAX = MENTORING_LIMITS.availabilityRangeDays
const range = reactive({
  from: todayDayKey(),
  to: addDaysToKey(todayDayKey(), MENTORING_LIMITS.availabilityDefaultDays - 1),
})
const availability = ref<AvailabilityResponse | null>(null)
const windowsLoading = ref(false)
const windowsFailed = ref(false)
const windowsMessage = ref('')

const rangeTooLong = computed(() => daysBetweenKeys(range.from, range.to) + 1 > RANGE_MAX)
const rangeReversed = computed(() => range.to < range.from)

// ── Request form ──────────────────────────────────────────────────────────
const formOpen = ref(false)
const draft = reactive({
  message: '',
  topic: '',
  courseCode: '',
})
const sending = ref(false)
const conflict = ref<'' | 'capacity' | 'cooldown' | 'pending' | 'active' | 'exists' | 'inactive' | 'gone' | 'other'>('')
const conflictText = ref('')

const messageLength = computed(() => draft.message.trim().length)
const canSend = computed(
  () =>
    messageLength.value >= MENTORING_LIMITS.requestMessageMin &&
    messageLength.value <= MENTORING_LIMITS.requestMessageMax &&
    !sending.value,
)

const mentorUserId = computed(() => String(route.params.userId ?? ''))
const isSelf = computed(() => Boolean(me.profile && mentor.value && me.profile.id === mentor.value.userId))

function resetRange() {
  range.from = todayDayKey()
  range.to = addDaysToKey(range.from, MENTORING_LIMITS.availabilityDefaultDays - 1)
}

async function load() {
  loading.value = true
  notFound.value = false
  failed.value = false
  mentor.value = null

  if (!/^[0-9a-fA-F-]{36}$/.test(mentorUserId.value)) {
    notFound.value = true
    loading.value = false
    return
  }

  try {
    mentor.value = await mentoringApi.detail(mentorUserId.value)
    draft.courseCode = mentor.value.courseCodes[0] ?? ''
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else failed.value = true
    loading.value = false
    return
  }

  loading.value = false
  if (auth.isAuthenticated) void loadWindows()
}

async function loadWindows() {
  if (!auth.isAuthenticated) return
  if (rangeReversed.value || rangeTooLong.value) return
  windowsLoading.value = true
  windowsFailed.value = false
  windowsMessage.value = ''
  try {
    availability.value = await mentoringApi.availability(mentorUserId.value, range.from, range.to)
  } catch (error) {
    windowsFailed.value = true
    availability.value = null
    if (error instanceof ApiError && error.status === 400) {
      windowsMessage.value = 'That range is not valid. Pick a window of 31 days or less.'
    } else if (error instanceof ApiError && error.status === 404) {
      windowsMessage.value = 'This mentor is no longer listed.'
    } else {
      windowsMessage.value = 'Free windows could not be loaded. Try again.'
    }
  } finally {
    windowsLoading.value = false
  }
}

/** Grouped by day key: a reader scans days, not a flat list of intervals. */
const windowsByDay = computed(() => {
  const rows = availability.value?.windows ?? []
  const grouped = new Map<string, { date: string; weekday: number; ranges: { startTime: string; endTime: string }[] }>()
  for (const row of rows) {
    const day = grouped.get(row.date) ?? { date: row.date, weekday: row.weekday, ranges: [] }
    day.ranges.push({ startTime: row.startTime, endTime: row.endTime })
    grouped.set(row.date, day)
  }
  return [...grouped.values()]
})

onMounted(() => {
  void load()
  if (auth.isAuthenticated && !me.profile) void me.load().catch(() => undefined)
})

watch(mentorUserId, () => void load())

function openForm() {
  if (!auth.isAuthenticated) {
    void router.push({ path: '/login', query: { next: route.fullPath } })
    return
  }
  formOpen.value = true
  conflict.value = ''
  conflictText.value = ''
}

async function send() {
  if (!canSend.value || !mentor.value) return
  sending.value = true
  conflict.value = ''
  conflictText.value = ''
  try {
    const created = await mentoringApi.createRequest({
      mentorId: mentor.value.userId,
      message: draft.message.trim(),
      topic: draft.topic.trim() || undefined,
      courseCode: draft.courseCode.trim().toUpperCase() || undefined,
    })
    toast.add({
      title: 'Request sent',
      description: `${mentor.value.mentor.fullName} has been notified. You can follow it under requests.`,
      color: 'primary',
      icon: 'i-lucide-send',
    })
    formOpen.value = false
    void router.push(`/mentoring/requests/${created.id}`)
  } catch (error) {
    if (error instanceof ApiError) {
      // Each 409 is a different fact with a different next step.
      if (error.status === 409) {
        const text = error.message.toLowerCase()
        if (text.includes('capacity')) {
          conflict.value = 'capacity'
          conflictText.value = 'This mentor is full right now.'
        } else if (text.includes('declined recently')) {
          conflict.value = 'cooldown'
          conflictText.value = 'You can request this mentor again in a few days.'
        } else if (text.includes('pending requests')) {
          conflict.value = 'pending'
          conflictText.value = 'You have 5 open requests. Wait for a decision on one first.'
        } else if (text.includes('end your current')) {
          conflict.value = 'active'
          conflictText.value = 'You already have an active mentorship.'
        } else if (text.includes('open request already exists')) {
          conflict.value = 'exists'
          conflictText.value = 'You already have an open request with this mentor.'
        } else {
          conflict.value = 'other'
          conflictText.value = error.message
        }
      } else if (error.status === 404) {
        conflict.value = 'gone'
        conflictText.value = 'This mentor is no longer accepting requests.'
      } else if (error.status === 400) {
        conflict.value = 'other'
        conflictText.value = error.message
      } else if (error.status === 429) {
        conflict.value = 'other'
        conflictText.value = 'Too many requests. Wait a moment and try again.'
      } else {
        conflict.value = 'other'
        conflictText.value = error.message
      }
    } else {
      conflict.value = 'other'
      conflictText.value = 'The request was not sent. Try again.'
    }
  } finally {
    sending.value = false
  }
}

function goRequests() {
  void router.push('/mentoring/requests')
}
</script>

<template>
  <div class="mx-auto w-full max-w-[76rem]">
    <!-- Loading -->
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>

    <!-- 404 by design: missing, inactive, or a blocked pair — never "forbidden" -->
    <div v-else-if="notFound" class="py-13">
      <EmptyState
        icon="i-lucide-user-x"
        title="This mentor is not available"
        description="The profile may be closed, the link may be wrong, or you may not be able to reach each other."
        action-label="Browse mentors"
        @action="router.push('/mentors')"
      />
    </div>

    <ErrorState
      v-else-if="failed"
      title="This profile could not be loaded"
      message="Try again in a moment."
      @retry="load"
    />

    <template v-else-if="mentor">
      <RouterLink
        to="/mentors"
        class="inline-flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] transition-colors duration-[var(--dur-hover)] hover:text-[var(--ink-12)]"
      >
        <UIcon name="i-lucide-arrow-left" class="size-3.5" />
        All mentors
      </RouterLink>

      <!-- Header: identity, ranking, and the one action -->
      <header class="mt-4 flex flex-wrap items-start justify-between gap-5 border-b border-[color:var(--line)] pb-6">
        <div class="flex min-w-0 items-start gap-4">
          <UserAvatar :name="mentor.mentor.fullName" :avatar-url="mentor.mentor.avatarUrl" :size="56" />
          <div class="min-w-0">
            <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
              {{ mentor.mentor.fullName }}
            </h1>
            <p class="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              {{ mentor.mentor.program }} · Year {{ mentor.mentor.yearOfStudy }}
            </p>
            <div class="mt-2.5 flex flex-wrap items-center gap-2">
              <span
                class="tone inline-flex h-[var(--badge-h)] items-center rounded-[var(--radius-chip)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)]"
                :class="mentor.level === 'ADVANCED' ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]' : 'bg-[var(--root-ink-3)] text-[var(--ink-11)]'"
              >
                {{ LEVEL_LABEL[mentor.level] }}
              </span>
              <span
                v-if="mentor.ratingCount > 0"
                class="tone tnum inline-flex h-[var(--badge-h)] items-center gap-1.5 rounded-full bg-[var(--surface-top)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] shadow-[var(--shadow-button)]"
              >
                <UIcon name="i-lucide-star" class="size-3 text-[var(--accent-ink)]" />
                {{ mentor.ratingAvg.toFixed(1) }} ({{ mentor.ratingCount }})
              </span>
              <span
                class="tone inline-flex h-[var(--badge-h)] items-center gap-1.5 rounded-full bg-[var(--surface-top)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] shadow-[var(--shadow-button)]"
              >
                <UIcon name="i-lucide-timer" class="size-3" />
                {{ mentor.responseHours === null ? 'Replies in —' : `Replies in ~${mentor.responseHours} h` }}
              </span>
            </div>
          </div>
        </div>

        <div class="flex shrink-0 flex-col items-end gap-2">
          <button
            v-if="!isSelf"
            type="button"
            class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-4 text-[length:var(--text-body)] leading-[var(--leading-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
            @click="openForm"
          >
            <UIcon name="i-lucide-hand-heart" class="size-4" />
            Request mentoring
          </button>
          <RouterLink
            v-else
            to="/mentoring/requests"
            class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
          >
            Your requests
            <UIcon name="i-lucide-arrow-right" class="size-3.5" />
          </RouterLink>
          <p class="max-w-[22ch] text-right text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            Up to {{ mentor.maxMentees }} {{ mentor.maxMentees === 1 ? 'mentee' : 'mentees' }} at a time
          </p>
        </div>
      </header>

      <div class="grid gap-x-8 gap-y-8 pt-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div class="min-w-0 space-y-8">
          <!-- Trust row: each number says how it is derived -->
          <section aria-labelledby="trust-heading">
            <h2 id="trust-heading" class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">
              Track record
            </h2>
            <div class="mt-3 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
              <TrustRow :mentor="mentor" layout="cells" />

              <!-- Definitions are a courtesy, not content: folded away by default -->
              <details class="group mt-3 border-t border-[color:var(--line)] pt-3">
                <summary
                  class="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-[var(--radius-control)] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] transition-colors hover:text-[var(--ink-12)] [&::-webkit-details-marker]:hidden"
                >
                  What these mean
                  <UIcon
                    name="i-lucide-chevron-down"
                    class="size-3.5 transition-transform duration-[var(--dur-hover)] ease-[var(--ease-out)] group-open:rotate-180"
                  />
                </summary>
                <dl class="mt-2.5 space-y-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  <div class="flex gap-2">
                    <dt class="w-[5.5rem] shrink-0 text-[var(--ink-11)]">Rating</dt>
                    <dd>{{ TRUST_TOOLTIPS.rating }}</dd>
                  </div>
                  <div class="flex gap-2">
                    <dt class="w-[5.5rem] shrink-0 text-[var(--ink-11)]">Sessions</dt>
                    <dd>{{ TRUST_TOOLTIPS.sessionsHeld }}</dd>
                  </div>
                  <div class="flex gap-2">
                    <dt class="w-[5.5rem] shrink-0 text-[var(--ink-11)]">Programmes</dt>
                    <dd>{{ TRUST_TOOLTIPS.completedMentorships }}</dd>
                  </div>
                  <div class="flex gap-2">
                    <dt class="w-[5.5rem] shrink-0 text-[var(--ink-11)]">Replies</dt>
                    <dd>{{ TRUST_TOOLTIPS.responseHours }}</dd>
                  </div>
                </dl>
              </details>
            </div>
          </section>

          <section aria-labelledby="about-heading">
            <h2 id="about-heading" class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">
              About
            </h2>
            <p class="mt-3 max-w-[68ch] whitespace-pre-line text-[length:var(--text-body)] leading-[1.7] text-[var(--ink-12)]">
              {{ mentor.description }}
            </p>
            <div v-if="mentor.expertise.length" class="mt-4">
              <TagList :tags="mentor.expertise" prefix="#" size="md" />
            </div>
            <p v-if="mentor.courseCodes.length" class="tnum mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              <UIcon name="i-lucide-book-open" class="size-3.5" />
              <span v-for="code in mentor.courseCodes" :key="code" class="rounded-[var(--radius-xs)] bg-[var(--root-ink-3)] px-1.5 py-0.5">
                {{ code }}
              </span>
            </p>
          </section>

          <section aria-labelledby="week-heading">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="week-heading" class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">
                Weekly availability
              </h2>
              <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                {{ mentor.availability || 'No free-text note' }}
              </p>
            </div>
            <div class="mt-3">
              <AvailabilityGrid :slots="mentor.slots" />
            </div>
          </section>

          <!-- Recent reviews -->
          <section v-if="mentor.recentReviews.length" aria-labelledby="reviews-heading">
            <h2 id="reviews-heading" class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">
              Recent reviews
            </h2>
            <ul class="mt-3 divide-y divide-[color:var(--line)] border-y border-[color:var(--line)]">
              <li v-for="review in mentor.recentReviews" :key="review.id" class="py-4">
                <div class="flex items-center gap-3">
                  <UserAvatar :name="review.author.fullName" :avatar-url="review.author.avatarUrl" :size="24" tone="ink" />
                  <RouterLink :to="`/users/${review.author.id}`" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] transition-colors hover:text-[var(--accent-ink)]">
                    {{ review.author.fullName }}
                  </RouterLink>
                  <span class="tnum inline-flex items-center gap-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)]" :aria-label="`${review.rating} out of 5`">
                    <UIcon name="i-lucide-star" class="size-3" />
                    {{ review.rating }}/5
                  </span>
                  <RelativeTime :value="review.createdAt" mode="relative" class="ml-auto text-[length:var(--text-meta)] text-[var(--ink-10)]" />
                </div>
                <p v-if="review.comment" class="mt-2 max-w-[68ch] text-[length:var(--text-body)] leading-[1.65] text-[var(--ink-11)]">
                  {{ review.comment }}
                </p>
              </li>
            </ul>
          </section>
        </div>

        <!-- Booking rail: real free intervals, not "free right now" -->
        <aside class="min-w-0">
          <div class="tone tcard space-y-4 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)] lg:sticky lg:top-[9.75rem]">
            <div>
              <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Free windows</h2>
              <p class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                Real gaps in their schedule between two requests, not a promise of being online now.
              </p>
            </div>

            <!-- Signed out: the grid stays, the bookable times are behind a sign-in -->
            <div v-if="!auth.isAuthenticated" class="rounded-[var(--radius-control)] bg-[var(--ink-3)] p-3.5">
              <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Sign in to see bookable times</p>
              <RouterLink
                :to="{ path: '/login', query: { next: route.fullPath } }"
                class="mt-2 inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
              >
                Sign in
                <UIcon name="i-lucide-arrow-right" class="size-3.5" />
              </RouterLink>
            </div>

            <template v-else>
              <div class="grid grid-cols-2 gap-2">
                <div class="space-y-1">
                  <label for="range-from" class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">From</label>
                  <UInput
                    id="range-from"
                    v-model="range.from"
                    type="date"
                    variant="none"
                    class="w-full"
                    :ui="{ base: 'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-2.5 tnum text-[length:var(--text-field)] text-[var(--ink-12)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]' }"
                    @blur="loadWindows"
                  />
                </div>
                <div class="space-y-1">
                  <label for="range-to" class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">To</label>
                  <UInput
                    id="range-to"
                    v-model="range.to"
                    type="date"
                    variant="none"
                    class="w-full"
                    :ui="{ base: 'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-2.5 tnum text-[length:var(--text-field)] text-[var(--ink-12)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]' }"
                    @blur="loadWindows"
                  />
                </div>
              </div>

              <p v-if="rangeReversed" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
                The end date must be after the start date.
              </p>
              <p v-else-if="rangeTooLong" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
                Choose a range of {{ RANGE_MAX }} days or less.
              </p>

              <button
                type="button"
                class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 transition-colors hover:decoration-current"
                @click="resetRange(); loadWindows()"
              >
                <UIcon name="lucide:rotate-ccw" class="size-3" />
                Next two weeks
              </button>

              <div v-if="windowsLoading" class="space-y-2" aria-busy="true">
                <div v-for="n in 3" :key="n" class="sk h-9 rounded-[var(--radius-control)]"></div>
              </div>

              <p v-else-if="windowsFailed" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                {{ windowsMessage }}
                <button type="button" class="ml-1 text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 hover:decoration-current" @click="loadWindows">
                  Try again
                </button>
              </p>

              <p v-else-if="windowsByDay.length === 0" class="rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3 py-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                No free windows in this range.
              </p>

              <ul v-else class="max-h-[22rem] space-y-1.5 overflow-y-auto pr-1">
                <li
                  v-for="day in windowsByDay"
                  :key="day.date"
                  class="flex items-baseline justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3 py-2"
                >
                  <span class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ formatDayKey(day.date) }}</span>
                  <span class="tnum flex flex-wrap justify-end gap-x-2 gap-y-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                    <span v-for="(entry, index) in day.ranges" :key="index">{{ formatWindow(entry.startTime, entry.endTime) }}</span>
                  </span>
                </li>
              </ul>
            </template>
          </div>
        </aside>
      </div>

      <!-- Request form: an inline panel, because it is a decision, not an interruption -->
      <section
        v-if="formOpen && mentor"
        class="mt-8 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]"
        aria-labelledby="request-heading"
      >
        <div class="flex items-start justify-between gap-4">
          <div>
            <h2 id="request-heading" class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">
              Ask {{ mentor.mentor.fullName.split(' ')[0] }} for mentoring
            </h2>
            <p class="mt-1 max-w-[60ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              They read this before deciding. Say what you are stuck on and what you have already tried.
            </p>
          </div>
          <button
            type="button"
            class="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-10)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
            aria-label="Close the request form"
            @click="formOpen = false"
          >
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </div>

        <form class="mt-4 space-y-4" novalidate @submit.prevent="send">
          <div>
            <label for="request-message" class="mb-1.5 block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
              Your message
            </label>
            <textarea
              id="request-message"
              v-model="draft.message"
              rows="5"
              :maxlength="MENTORING_LIMITS.requestMessageMax"
              placeholder="Where are you stuck, which course, and what have you tried so far?"
              class="w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-3 text-[length:var(--text-field)] leading-[1.6] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] duration-[var(--dur-hover)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
            ></textarea>
            <div class="mt-1.5 flex items-center justify-between gap-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)]">
              <span class="text-[var(--ink-10)]">{{ MENTORING_LIMITS.requestMessageMin }}–{{ MENTORING_LIMITS.requestMessageMax }} characters</span>
              <span class="tnum text-[var(--ink-10)]">{{ messageLength }}/{{ MENTORING_LIMITS.requestMessageMax }}</span>
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label for="request-topic" class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">Topic (optional)</label>
              <UInput
                id="request-topic"
                v-model="draft.topic"
                type="text"
                :maxlength="MENTORING_LIMITS.requestTopicMax"
                placeholder="e.g. Recursion and backtracking"
                variant="none"
                class="w-full"
                :ui="{ base: 'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]' }"
              />
            </div>
            <div class="space-y-1.5">
              <label for="request-course" class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">Course (optional)</label>
              <UInput
                id="request-course"
                v-model="draft.courseCode"
                type="text"
                :maxlength="MENTORING_LIMITS.courseCodeMax"
                placeholder="e.g. CSC248"
                variant="none"
                class="w-full"
                :ui="{ base: 'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 tnum text-[length:var(--text-field)] text-[var(--ink-12)] uppercase placeholder:normal-case placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]' }"
              />
            </div>
          </div>

          <!-- 409s and 404s carry different meanings; each gets its own next step -->
          <div
            v-if="conflict"
            class="rounded-[var(--radius-control)] px-3.5 py-3"
            :class="conflict === 'gone' ? 'bg-[var(--root-ink-3)]' : 'bg-[var(--signal-wash)]'"
            role="alert"
          >
            <p class="text-[length:var(--text-body)] leading-[var(--leading-body)]" :class="conflict === 'gone' ? 'text-[var(--ink-12)]' : 'text-[var(--signal)]'">
              {{ conflictText }}
            </p>
            <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)]">
              <button v-if="conflict === 'capacity'" type="button" class="text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 hover:decoration-current" @click="router.push('/mentors')">
                Find another mentor
              </button>
              <button v-if="conflict === 'exists' || conflict === 'active' || conflict === 'pending'" type="button" class="text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 hover:decoration-current" @click="goRequests">
                Open your requests
              </button>
              <button v-if="conflict === 'gone'" type="button" class="text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 hover:decoration-current" @click="router.push('/mentors')">
                Browse mentors
              </button>
            </div>
          </div>

          <div class="flex items-center justify-end gap-3 border-t border-[color:var(--line)] pt-4">
            <button
              type="button"
              class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
              @click="formOpen = false"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-4 text-[length:var(--text-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,opacity] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] disabled:opacity-60 disabled:active:scale-100"
              :disabled="!canSend"
            >
              <UIcon v-if="sending" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
              {{ sending ? 'Sending…' : 'Send request' }}
            </button>
          </div>
        </form>
      </section>
    </template>
  </div>
</template>






