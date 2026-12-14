<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonList from '@/components/common/SkeletonList.vue'
import CompanionDigestCard from '@/components/home/CompanionDigestCard.vue'
import InterestLedger from '@/components/home/InterestLedger.vue'
import { stripHash } from '@/composables/useTags'
import PickRow from '@/components/home/PickRow.vue'
import StatusPill from '@/components/planner/StatusPill.vue'
import { campusLongDate, campusTime } from '@/composables/useCampusClock'
import { animateItems } from '@/composables/useMotion'
import { briefHeadline, reasonFor, windowNote } from '@/lib/home-brief'
import { homeApi } from '@/lib/home-api'
import type { MentorCard } from '@/lib/mentoring-api'
import type { PlannerTask } from '@/lib/planner-api'
import { addDays, dayLabel, klDayKey } from '@/lib/planner-date'
import type { Resource } from '@/lib/resources-api'
import type { Discussion } from '@/lib/discussions-api'
import { useAuthStore } from '@/stores/auth'
import { useCompanionStore } from '@/stores/companion'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

/**
 * The daily brief. Every number here is the server's: the agenda is asked for a
 * day-key range, the ranked lists are asked for `sort=relevance` explicitly, and
 * the request counters come from `/mentoring/requests/stats`. The page groups,
 * orders by the server's own order, and writes one sentence. It never ranks.
 */
const auth = useAuthStore()
const me = useMeStore()
const personalization = usePersonalizationStore()
/** The chatbot service's daily digest (15-companion.md): optional, read once per session. */
const companion = useCompanionStore()

interface ViewState {
  loading: boolean
  failed: boolean
  message: string
}

const ranked = ref<ViewState>({ loading: true, failed: false, message: '' })
/** One of the three lists is missing but the others landed: say so, quietly. */
const partiallyFailed = ref(false)
const agenda = ref<ViewState>({ loading: true, failed: false, message: '' })
const stats = ref<{ pendingIncoming: number; pendingOutgoing: number; activeMentorships: number } | null>(null)

const tasks = ref<PlannerTask[]>([])
const agendaTruncated = ref(false)
const discussions = ref<Discussion[]>([])
const discussionMeta = ref<{ personalized?: boolean; candidateWindow?: number; total?: number; truncated?: boolean } | null>(null)
const resources = ref<Resource[]>([])
const resourceMeta = ref<{ personalized?: boolean; candidateWindow?: number; total?: number; truncated?: boolean } | null>(null)
const mentors = ref<MentorCard[]>([])
const mentorMeta = ref<{ personalized?: boolean; candidateWindow?: number; total?: number; truncated?: boolean } | null>(null)

const today = klDayKey()
const weekAhead = addDays(today, 7)

const profile = computed(() => me.profile)
const firstName = computed(() => profile.value?.fullName?.split(/\s+/)[0] ?? null)

const interests = computed(() => profile.value?.interest ?? [])
const hasInterests = computed(() => interests.value.length > 0)

const lastCheck = ref(new Date())

/** Tasks only: sessions are planner rows too, but they carry their own status. */
const openTasks = computed(() => tasks.value.filter((row) => row.sourceType === 'TASK' && row.status !== 'COMPLETED'))
const overdueTasks = computed(() => openTasks.value.filter((row) => row.isOverdue))

/**
 * The agenda arrives ordered by the server (soonest first, undated last). The
 * brief lists the first few open rows plus anything overdue, which is already
 * the server's order — no client sort.
 */
const briefRows = computed(() => {
  const open = tasks.value.filter((row) => row.status !== 'COMPLETED')
  const window = open.filter((row) => row.dueDate !== null).slice(0, 4)
  const undated = open.filter((row) => row.dueDate === null).slice(0, 2)
  return [...window, ...undated].slice(0, 6)
})

const nextTask = computed(() => openTasks.value.find((row) => row.dueDate !== null) ?? null)

const headline = computed(() =>
  briefHeadline({
    openTasks: openTasks.value.length,
    overdueTasks: overdueTasks.value.length,
    nextTask: nextTask.value,
    pendingIncoming: stats.value?.pendingIncoming ?? 0,
  }),
)

const waitCount = computed(() => stats.value?.pendingIncoming ?? 0)

/** One primary action per view: the thing that is actually waiting, else the plan. */
const primary = computed(() =>
  waitCount.value > 0
    ? { to: '/mentoring/requests', label: 'Answer requests', icon: 'i-lucide-message-square-reply' }
    : { to: '/planner', label: 'Open planner', icon: 'i-lucide-calendar-check' },
)

const points = computed(() => me.points)

const picks = computed(() => {
  const list: {
    id: string
    to: string
    kind: string
    title: string
    meta: string
    tags: string[]
    reason: string | null
    action: string
  }[] = []

  const personalizedDiscussions = discussionMeta.value?.personalized === true
  const personalizedResources = resourceMeta.value?.personalized === true
  const personalizedMentors = mentorMeta.value?.personalized === true

  // Interleaved one per column so the first viewport shows each kind of help once.
  const depth = Math.max(discussions.value.length, resources.value.length, mentors.value.length)

  // A reason repeated verbatim in the next card reads as a stutter; the page
  // breaks the run, never the ranking.
  let said: string | null = null
  const say = (tags: string[], personalized: boolean) => {
    const line = reasonFor(tags, interests.value, personalized, said)
    said = line
    return line
  }

  for (let index = 0; index < depth; index += 1) {
    const discussion = discussions.value[index]
    if (discussion) {
      list.push({
        id: `d-${discussion.id}`,
        to: `/discussions/${discussion.id}`,
        kind: `Question${discussion.courseCode ? ` · ${discussion.courseCode}` : ''}`,
        title: discussion.title,
        meta: `${discussion.score} ${discussion.score === 1 ? 'vote' : 'votes'} · ${discussion.commentCount} ${
          discussion.commentCount === 1 ? 'reply' : 'replies'
        }`,
        tags: discussion.tags,
        reason: say(discussion.tags, personalizedDiscussions),
        action: 'Open thread',
      })
    }

    const resource = resources.value[index]
    if (resource) {
      list.push({
        id: `r-${resource.id}`,
        to: `/resources/${resource.id}`,
        kind: `File · ${resource.fileType.toUpperCase()}`,
        title: resource.title,
        meta: `${resource._count.downloads} ${resource._count.downloads === 1 ? 'download' : 'downloads'} · ${
          resource._count.bookmarks
        } saved`,
        tags: resource.tags,
        reason: say(resource.tags, personalizedResources),
        action: resource.viewerHasAccess ? 'Open' : 'View',
      })
    }

    const mentor = mentors.value[index]
    if (mentor) {
      list.push({
        id: `m-${mentor.id}`,
        to: `/mentors/${mentor.userId}`,
        kind: 'Mentor',
        title: mentor.mentor.fullName,
        meta: `${mentor.ratingAvg.toFixed(1)} rating · ${mentor.sessionsHeld} ${
          mentor.sessionsHeld === 1 ? 'session' : 'sessions'
        }`,
        tags: mentor.expertise,
        reason: say(mentor.expertise, personalizedMentors),
        action: 'View profile',
      })
    }
  }

  return list.slice(0, 6)
})

const personalizedAny = computed(
  () =>
    discussionMeta.value?.personalized === true ||
    resourceMeta.value?.personalized === true ||
    mentorMeta.value?.personalized === true,
)

const feedNote = computed(() => {
  const notes = [windowNote(discussionMeta.value ?? {}), windowNote(resourceMeta.value ?? {}), windowNote(mentorMeta.value ?? {})]
    .filter(Boolean)
  return notes[0] ?? ''
})

const feedLabel = computed(() => (personalizedAny.value ? 'Picked for you' : 'Latest on campus'))

const feedEmpty = computed(() => !ranked.value.loading && !ranked.value.failed && picks.value.length === 0)

const agendaEmpty = computed(() => !agenda.value.loading && !agenda.value.failed && briefRows.value.length === 0)

const clock = ref(campusTime())

function describeFailure(error: unknown): string {
  const status = error instanceof Error && 'status' in error ? Number((error as { status: number }).status) : 0
  if (status === 429) return 'Too many requests. Wait a moment and try again.'
  if (status === 0) return 'You appear to be offline. Reconnect to refresh.'
  return 'This part of your brief could not be loaded.'
}

async function loadAgenda() {
  agenda.value = { loading: true, failed: false, message: '' }
  try {
    const slice = await homeApi.agenda(today, weekAhead)
    tasks.value = slice.rows
    agendaTruncated.value = slice.truncated
    lastCheck.value = new Date()
  } catch (error) {
    agenda.value = { loading: false, failed: true, message: describeFailure(error) }
  } finally {
    agenda.value.loading = false
  }
}

async function loadCounters() {
  try {
    const next = await homeApi.requestStats()
    stats.value = {
      pendingIncoming: next.pendingIncoming,
      pendingOutgoing: next.pendingOutgoing,
      activeMentorships: next.activeMentorships,
    }
  } catch {
    // Counters are additive context; the brief still works without them.
    stats.value = null
  }
}

async function loadRanked() {
  ranked.value = { loading: true, failed: false, message: '' }
  const results = await Promise.allSettled([
    homeApi.discussions('relevance'),
    homeApi.resources('relevance'),
    homeApi.mentors('relevance'),
  ])

  const [discussionResult, resourceResult, mentorResult] = results

  if (discussionResult?.status === 'fulfilled') {
    discussions.value = discussionResult.value.items
    discussionMeta.value = discussionResult.value.meta
  }
  if (resourceResult?.status === 'fulfilled') {
    resources.value = resourceResult.value.items
    resourceMeta.value = resourceResult.value.meta
  }
  if (mentorResult?.status === 'fulfilled') {
    mentors.value = mentorResult.value.items
    mentorMeta.value = mentorResult.value.meta
  }

  const firstFailure = results.find((result) => result.status === 'rejected')
  const landed = results.some((result) => result.status === 'fulfilled')

  partiallyFailed.value = Boolean(firstFailure) && landed

  if (firstFailure && !landed) {
    ranked.value = {
      loading: false,
      failed: true,
      message: describeFailure(firstFailure.status === 'rejected' ? firstFailure.reason : null),
    }
    return
  }

  ranked.value.loading = false
  lastCheck.value = new Date()

  // Records arrive once; the reveal fires for the batch, not for a later tick.
  requestAnimationFrame(() => {
    const nodes = document.querySelectorAll('[data-reveal="pick"]')
    if (nodes.length) animateItems(nodes)
  })
}

async function loadAll() {
  await Promise.all([
    me.load().catch(() => undefined),
    loadAgenda(),
    loadCounters(),
    loadRanked(),
  ])
}

onMounted(() => {
  void loadAll()
  // Not awaited and not part of loadAll: the digest is optional and never holds the page.
  void companion.loadDigest()
})

/**
 * A ranked feed is only valid for the signals that produced it
 * (10-personalization.md §6): an interest edit, a vote, a bookmark or a download
 * bumps the counter and the brief refetches its feed. The counter is a ref, so
 * reading it in the watcher is what registers the dependency.
 */
watch(
  () => personalization.version,
  () => {
    if (auth.isAuthenticated) void loadRanked()
  },
)

/** Returning to the tab after a while re-reads the counters; an idle page must not lie about "today". */
function onVisible() {
  if (document.visibilityState !== 'visible') return
  if (Date.now() - lastCheck.value.getTime() < 120_000) return
  void loadAgenda()
  void loadCounters()
}

onMounted(() => document.addEventListener('visibilitychange', onVisible))

/**
 * The page's own geometry. The brief is two columns (the sentence, then the
 * readings); below the brief the day column and the field split at `lg`. Above
 * `xl` the field is a 2-wide grid with the ledger spanning both, so the grid
 * never leaves a ragged half row — at `lg` it is one column beside the day.
 */
const stacked = ref(true)
const wide = ref(false)
let briefQuery: MediaQueryList | null = null
let fieldQuery: MediaQueryList | null = null

function syncLayout() {
  stacked.value = !(briefQuery?.matches ?? false)
  wide.value = fieldQuery?.matches ?? false
}

const frame = computed<Record<string, string>>(() => ({
  width: '100%',
  maxWidth: '78rem',
  marginInline: 'auto',
}))

const briefGrid = computed<Record<string, string>>((): Record<string, string> =>
  stacked.value
    ? { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', rowGap: '24px' }
    : { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 22rem', columnGap: '32px', rowGap: '24px', alignItems: 'start' },
)
const bodyGrid = computed<Record<string, string>>(() => ({
  display: 'grid',
  marginTop: '32px',
  gridTemplateColumns: stacked.value ? 'minmax(0, 1fr)' : '20rem minmax(0, 1fr)',
  columnGap: '32px',
  rowGap: '32px',
  alignItems: 'start',
}))

/**
 * On a phone the ranked field comes first: the personalisation is the reason
 * the page exists for this visitor, and the day's detail is one flick below it.
 * The DOM order keeps the agenda first for a wide screen, where both are visible
 * anyway; only the narrow layout is reordered.
 */
const dayColumn = computed<Record<string, string>>(() => ({
  display: 'flex',
  flexDirection: 'column',
  gap: '16px',
  minWidth: '0',
  order: stacked.value ? '2' : '0',
}))

const feedColumn = computed<Record<string, string>>(() => ({
  order: stacked.value ? '1' : '0',
}))

const readingRow = computed<Record<string, string>>(() => ({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: '1px',
  overflow: 'hidden',
  borderRadius: 'var(--radius-container)',
  background: 'var(--line)',
  boxShadow: 'var(--shadow-card)',
}))

const pickGrid = computed<Record<string, string>>(() => ({
  display: 'grid',
  marginTop: '12px',
  gridTemplateColumns: wide.value ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
  gap: '1px',
  overflow: 'hidden',
  borderRadius: 'var(--radius-container)',
  background: 'var(--line)',
  boxShadow: 'var(--shadow-card)',
}))

onMounted(() => {
  briefQuery = window.matchMedia('(min-width: 64rem)')
  fieldQuery = window.matchMedia('(min-width: 80rem)')
  syncLayout()
  briefQuery.addEventListener?.('change', syncLayout)
  fieldQuery.addEventListener?.('change', syncLayout)
})

onBeforeUnmount(() => {
  briefQuery?.removeEventListener?.('change', syncLayout)
  fieldQuery?.removeEventListener?.('change', syncLayout)
})
</script>

<template>
  <div :style="frame">
    <!-- ── The brief ─────────────────────────────────────────────────────── -->
    <section aria-labelledby="brief-headline" :style="briefGrid">
      <div class="min-w-0">
        <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-10)]">
          <time :datetime="today">{{ campusLongDate(new Date()) }}</time>
          <span aria-hidden="true"> · </span>
          <span class="tnum">{{ clock }}</span> campus time
        </p>

        <h1
          id="brief-headline"
          class="mt-2 max-w-[30ch] text-[length:var(--text-display)] leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-balance text-[var(--ink-12)]"
        >
          <template v-if="firstName">{{ firstName }}, </template>{{ headline }}
        </h1>

        <!-- The levers, stated on arrival: position is the weight, so the order shows. -->
        <div class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            {{ hasInterests ? 'Your field, in order' : 'No interests set' }}
          </span>
          <!-- Server order: never sorted. -->
          <ol v-if="hasInterests" class="flex flex-wrap items-center gap-1.5">
            <li
              v-for="(tag, index) in interests.slice(0, 4)"
              :key="tag"
              class="inline-flex h-[var(--key-chip)] items-center gap-1 rounded-[var(--radius-xs)] px-1.5 text-[length:var(--text-meta)] leading-none"
              :class="index === 0 ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]' : 'bg-[var(--ink-3)] text-[var(--ink-11)]'"
            >
              <span class="tnum opacity-70">{{ index + 1 }}</span>
              #{{ stripHash(tag) }}
            </li>
            <li
              v-if="interests.length > 4"
              class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
            >
              +{{ interests.length - 4 }}
            </li>
          </ol>
          <RouterLink
            to="/profile/edit"
            class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            {{ hasInterests ? 'Tune' : 'Choose interests' }}
          </RouterLink>
        </div>

        <div class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <RouterLink
            :to="primary.to"
            class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <UIcon :name="primary.icon" class="size-4" aria-hidden="true" />
            {{ primary.label }}
          </RouterLink>
          <RouterLink
            to="/discussions/new"
            class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <UIcon name="i-lucide-plus" class="size-4" aria-hidden="true" />
            Ask a question
          </RouterLink>
        </div>
      </div>

      <!-- Three readings: each figure with one line saying what it means. -->
      <dl :style="readingRow">
        <div class="bg-[var(--surface-top)] px-3.5 py-3">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Open tasks</dt>
          <dd class="mt-1 flex items-baseline gap-1">
            <span class="tnum text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">{{ openTasks.length }}</span>
            <span class="tnum text-[length:var(--text-meta)] text-[var(--ink-10)]">/ {{ tasks.filter((row) => row.sourceType === 'TASK').length }}</span>
          </dd>
          <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)]" :class="overdueTasks.length ? 'text-[var(--signal)]' : 'text-[var(--ink-10)]'">
            {{ agenda.failed ? 'Could not check' : overdueTasks.length ? `${overdueTasks.length} overdue` : 'Nothing overdue' }}
          </p>
        </div>

        <div class="bg-[var(--surface-top)] px-3.5 py-3">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Mentoring</dt>
          <dd class="tnum mt-1 text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">
            {{ stats ? waitCount : '—' }}
          </dd>
          <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)]" :class="waitCount ? 'text-[var(--warn-ink)]' : 'text-[var(--ink-10)]'">
            {{ waitCount ? 'waiting on you' : 'Nothing waiting' }}
          </p>
        </div>

        <div class="bg-[var(--surface-top)] px-3.5 py-3">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Points</dt>
          <dd class="tnum mt-1 text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">
            {{ points ?? '—' }}
          </dd>
          <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            {{ points && points > 0 ? `Covers ${points} ${points === 1 ? 'download' : 'downloads'}` : 'Upload to earn' }}
          </p>
        </div>
      </dl>
    </section>

    <!-- ── Today, and the field ──────────────────────────────────────────── -->
    <div :style="bodyGrid">
      <div :style="dayColumn">
        <!-- What the companion found since the last visit; absent when there is nothing to say. -->
        <CompanionDigestCard
          v-if="companion.digest && !companion.dismissed"
          :items="companion.digest.items"
          @dismiss="companion.dismiss()"
        />

        <!-- The agenda -->
        <section aria-labelledby="agenda-heading" class="tone rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
          <header class="flex items-baseline justify-between gap-3 border-b-[length:var(--hairline)] border-[color:var(--line)] px-4 py-3">
            <h2 id="agenda-heading" class="text-[length:var(--text-title)] leading-[var(--leading-title)] tracking-[-0.01em] text-[var(--ink-12)]">
              Today and next seven days
            </h2>
            <RouterLink
              to="/planner"
              class="shrink-0 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]"
            >
              Planner
            </RouterLink>
          </header>

          <div v-if="agenda.loading" class="p-4" aria-busy="true" aria-live="polite">
            <SkeletonList :rows="4" leading="none" variant="compact" />
          </div>

          <div v-else-if="agenda.failed" class="px-4 py-5">
            <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">{{ agenda.message }}</p>
            <button
              type="button"
              class="mt-2.5 inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[scale] duration-[var(--dur-hover)] active:scale-[0.97]"
              @click="loadAgenda"
            >
              Try again
            </button>
          </div>

          <div v-else-if="agendaEmpty" class="px-4 py-5">
            <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              Nothing is planned for the week ahead.
            </p>
            <RouterLink
              to="/planner"
              class="mt-2 inline-flex items-center gap-1 text-[length:var(--text-body)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]"
            >
              Add your first task
              <UIcon name="i-lucide-arrow-right" class="size-3.5" aria-hidden="true" />
            </RouterLink>
          </div>

          <ol v-else class="divide-y-[length:var(--hairline)] divide-[color:var(--line)]">
            <li v-for="row in briefRows" :key="row.id" class="px-4 py-3">
              <RouterLink
                :to="row.link ?? (row.editable ? `/planner/tasks/${row.id}` : '/planner')"
                class="flex flex-col gap-1.5 rounded-[var(--radius-xs)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <div class="flex items-start justify-between gap-3">
                  <p
                    class="min-w-0 text-[length:var(--text-body)] leading-[var(--leading-body)]"
                    :class="row.status === 'COMPLETED' ? 'text-[var(--ink-10)] line-through' : 'text-[var(--ink-12)]'"
                  >
                    {{ row.title }}
                  </p>
                  <StatusPill :row="{ status: row.status, isOverdue: row.isOverdue, sourceType: row.sourceType }" />
                </div>
                <p class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  {{ row.dueDate ? dayLabel(row.dueDate) : 'No date' }}
                  <template v-if="row.sourceType === 'MENTORING_SESSION'"> · Mentoring session</template>
                </p>
              </RouterLink>
            </li>
          </ol>

          <p
            v-if="agendaTruncated && !agendaEmpty && !agenda.failed"
            class="border-t-[length:var(--hairline)] border-[color:var(--line)] px-4 py-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
          >
            Showing the first entries in this range.
          </p>
        </section>

        <InterestLedger :interests="interests" />
      </div>

      <!-- The ranked field: the brief's answer to "what is worth opening". -->
      <section aria-labelledby="feed-heading" class="min-w-0" :style="feedColumn">
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="feed-heading" class="text-[length:var(--text-title)] leading-[var(--leading-title)] tracking-[-0.01em] text-[var(--ink-12)]">
            {{ feedLabel }}
          </h2>
          <p v-if="feedNote" class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            {{ feedNote }}
          </p>
        </div>

        <p
          v-if="partiallyFailed && !ranked.failed"
          class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--warn-ink)]"
        >
          One list could not be refreshed — the rest of your picks are current.
        </p>

        <p class="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          <template v-if="personalizedAny">
            Questions, files and mentors ranked by your interests and recent activity. The first tag counts most.
          </template>
          <template v-else-if="hasInterests">
            Still learning your field — the lists are in their default order for now.
          </template>
          <template v-else>
            Add interests and these lists start ranking for you.
            <RouterLink
              to="/profile/edit"
              class="text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]"
            >
              Choose your interests
            </RouterLink>
          </template>
        </p>

        <div v-if="ranked.loading" class="mt-3" aria-busy="true" aria-live="polite">
          <div class="overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
            <SkeletonList :rows="4" leading="none" variant="ruled" />
          </div>
        </div>

        <div v-else-if="ranked.failed" class="mt-3">
          <ErrorState title="Your feed could not be loaded" :message="ranked.message" @retry="loadRanked" />
        </div>

        <EmptyState
          v-else-if="feedEmpty"
          class="mt-3"
          icon="i-lucide-compass"
          :title="hasInterests ? 'Nothing matches your interests yet' : 'Nothing here yet'"
          :description="
            hasInterests
              ? 'Widen your interests or check the full lists — the campus is quieter than your field today.'
              : 'Post the first question, or upload a file your course could use.'
          "
          :action-label="hasInterests ? 'Edit interests' : undefined"
          @action="$router.push('/profile/edit')"
        />

        <ul
          v-else
          :style="pickGrid"
        >
          <li v-for="pick in picks" :key="pick.id" data-reveal="pick" class="min-w-0">
            <PickRow
              :to="pick.to"
              :kind="pick.kind"
              :title="pick.title"
              :meta="pick.meta"
              :tags="pick.tags"
              :reason="pick.reason"
              :action="pick.action"
              :relevant="Boolean(pick.reason?.startsWith('Matches'))"
              class="h-full"
            />
          </li>
        </ul>

        <p
          v-if="stats && stats.activeMentorships > 0"
          class="mt-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        >
          You have
          <RouterLink to="/mentoring/spaces" class="text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]">
            {{ stats.activeMentorships }} active {{ stats.activeMentorships === 1 ? 'mentorship' : 'mentorships' }}
          </RouterLink>.
        </p>
      </section>
    </div>
  </div>
</template>
