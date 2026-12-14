<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import StatusChip from '@/components/mentoring/StatusChip.vue'
import { ApiError } from '@/lib/http'
import { MENTORING_LIMITS, mentoringApi, type SpaceSummary } from '@/lib/mentoring-api'
import { SESSION_MODE_LABEL, SESSION_STATUS } from '@/lib/mentoring-status'
import { formatCampusDay, formatCampusInstant, formatDuration } from '@/lib/mentoring-time'
import { useMeStore } from '@/stores/me'
import { useMentoringStore } from '@/stores/mentoring'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const me = useMeStore()
const mentoring = useMentoringStore()

const spaceId = computed(() => String(route.params.id ?? ''))
const data = ref<SpaceSummary | null>(null)
const loading = ref(true)
const notFound = ref(false)
const failed = ref(false)

const myId = computed(() => me.profile?.id ?? null)

async function load() {
  loading.value = true
  notFound.value = false
  failed.value = false
  if (!/^[0-9a-fA-F-]{36}$/.test(spaceId.value)) {
    notFound.value = true
    loading.value = false
    return
  }
  try {
    data.value = await mentoringApi.summary(spaceId.value)
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
  if (!me.profile) void me.load().catch(() => undefined)
  void mentoring.loadStats()
})

const myReview = computed(() => data.value?.reviews.find((review) => review.authorId === myId.value) ?? null)
const isComplete = computed(() => data.value?.space.status === 'COMPLETED')

const rating = ref(0)
const comment = ref('')
const sending = ref(false)
const reviewError = ref('')

async function submitReview() {
  if (!data.value || sending.value || rating.value < 1) return
  sending.value = true
  reviewError.value = ''
  try {
    await mentoringApi.reviewProgram(spaceId.value, {
      rating: rating.value,
      ...(comment.value.trim() ? { comment: comment.value.trim() } : {}),
    })
    toast.add({ title: 'Review sent', color: 'primary', icon: 'i-lucide-star' })
    await load()
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      reviewError.value = 'You have already left a review for this program.'
      await load()
    } else {
      reviewError.value = error instanceof ApiError ? error.message : 'The review was not sent. Try again.'
    }
  } finally {
    sending.value = false
  }
}

function authorRole(authorId: string): string {
  if (!data.value) return ''
  return authorId === data.value.space.mentorId ? 'the mentor' : 'the mentee'
}

function nameOf(userId: string): string {
  if (!data.value) return 'Someone'
  return data.value.space.mentorId === userId ? data.value.space.mentor.fullName : data.value.space.mentee.fullName
}

const totalMinutes = computed(() => data.value?.sessions.totalMinutes ?? 0)
const counters = computed(() => {
  const s = data.value?.sessions
  return [
    { label: 'Proposed', value: s?.proposed ?? 0 },
    { label: 'Scheduled', value: s?.scheduled ?? 0 },
    { label: 'Held', value: s?.held ?? 0 },
    { label: 'Cancelled', value: s?.cancelled ?? 0 },
    { label: 'Declined', value: s?.declined ?? 0 },
    { label: 'Expired', value: s?.expired ?? 0 },
  ]
})

const labelClass = 'text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]'
</script>

<template>
  <div class="mx-auto w-full max-w-[64rem]">
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>

    <div v-else-if="notFound" class="py-13">
      <EmptyState
        icon="i-lucide-file-question"
        title="This summary is not available"
        description="The program may not exist, or you may not be one of the two people in it."
        action-label="Your mentoring spaces"
        @action="router.push('/mentoring/spaces')"
      />
    </div>

    <ErrorState v-else-if="failed" title="This summary could not be loaded" message="Try again in a moment." @retry="load" />

    <template v-else-if="data">
      <RouterLink
        :to="`/mentoring/spaces/${data.space.id}`"
        class="inline-flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] transition-colors hover:text-[var(--ink-12)]"
      >
        <UIcon name="i-lucide-arrow-left" class="size-3.5" />
        Back to the space
      </RouterLink>

      <header class="mt-4 border-b border-[color:var(--line)] pb-5">
        <div class="flex flex-wrap items-center gap-2">
          <StatusChip
            :label="data.space.status === 'COMPLETED' ? 'Program closed' : 'Still running'"
            :tone="data.space.status === 'COMPLETED' ? 'neutral' : 'success'"
            :icon="data.space.status === 'COMPLETED' ? 'i-lucide-flag' : 'i-lucide-activity'"
          />
          <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            {{ formatCampusDay(data.space.startedAt) }}<template v-if="data.space.endedAt"> → {{ formatCampusDay(data.space.endedAt) }}</template>
          </span>
        </div>
        <h1 class="mt-2 text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
          {{ data.space.title }}
        </h1>
        <p class="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          {{ data.space.mentor.fullName }} and {{ data.space.mentee.fullName }} ·
          {{ data.goals.total }} {{ data.goals.total === 1 ? 'goal' : 'goals' }} ·
          {{ data.sessions.held }} sessions held over <span class="tnum">{{ formatDuration(totalMinutes) }}</span>
        </p>
        <p v-if="data.space.endReason" class="mt-2 max-w-[68ch] text-[length:var(--text-body)] leading-[1.65] text-[var(--ink-11)]">
          “{{ data.space.endReason }}”
        </p>
      </header>

      <div class="mt-5 space-y-5">
        <!-- Goals -->
        <section class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="goals-heading">
          <div class="flex items-baseline justify-between gap-3">
            <h2 id="goals-heading" :class="labelClass">Goals</h2>
            <span class="tnum text-[length:var(--text-meta)] text-[var(--ink-10)]">{{ data.goals.achieved }} of {{ data.goals.total }} reached</span>
          </div>
          <p v-if="!data.goals.list.length" class="mt-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            No goals were set for this program.
          </p>
          <ul v-else class="mt-3 divide-y divide-[color:var(--line)] border-y border-[color:var(--line)]">
            <li v-for="goal in data.goals.list" :key="goal.id" class="flex items-center justify-between gap-3 py-3">
              <span class="flex min-w-0 items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)]" :class="goal.isAchieved ? 'text-[var(--ink-10)]' : 'text-[var(--ink-12)]'">
                <UIcon :name="goal.isAchieved ? 'i-lucide-check-circle-2' : 'i-lucide-circle'" class="size-4 shrink-0" :class="goal.isAchieved ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-8)]'" />
                <span class="truncate">{{ goal.title }}</span>
              </span>
              <span class="tnum shrink-0 text-[length:var(--text-meta)] text-[var(--ink-10)]">{{ goal.progress }} / {{ goal.target }}</span>
            </li>
          </ul>
        </section>

        <!-- Session counters: exact numbers, tabular -->
        <section class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="sessions-heading">
          <h2 id="sessions-heading" :class="labelClass">Sessions</h2>
          <dl class="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-control)] bg-[color:var(--line)] sm:grid-cols-6">
            <div v-for="row in counters" :key="row.label" class="bg-[var(--surface-top)] px-3 py-2.5">
              <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ row.label }}</dt>
              <dd class="tnum mt-0.5 text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">{{ row.value }}</dd>
            </div>
          </dl>
          <p class="tnum mt-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            Total time held: {{ formatDuration(totalMinutes) }}
          </p>

          <ul v-if="data.sessions.list.length" class="mt-3 divide-y divide-[color:var(--line)] border-y border-[color:var(--line)]">
            <li v-for="session in data.sessions.list" :key="session.id" class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <RouterLink :to="`/mentoring/spaces/${data.space.id}/sessions/${session.id}`" class="min-w-0 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] transition-colors hover:text-[var(--accent-ink)]">
                {{ session.title }}
              </RouterLink>
              <span class="flex flex-wrap items-center gap-2">
                <span class="tnum text-[length:var(--text-meta)] text-[var(--ink-10)]">{{ formatCampusInstant(session.scheduledAt) }} · {{ SESSION_MODE_LABEL[session.mode] }}</span>
                <StatusChip :label="SESSION_STATUS[session.status].label" :tone="SESSION_STATUS[session.status].tone" :icon="SESSION_STATUS[session.status].icon" />
              </span>
            </li>
          </ul>
        </section>

        <!-- Final reviews -->
        <section class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="reviews-heading">
          <h2 id="reviews-heading" :class="labelClass">Closing reviews</h2>

          <div v-if="data.reviews.length" class="mt-3 space-y-3">
            <article v-for="review in data.reviews" :key="review.id" class="rounded-[var(--radius-control)] border border-[color:var(--line)] p-4">
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <UserAvatar :name="nameOf(review.authorId)" :size="24" tone="ink" />
                <span class="text-[length:var(--text-body)] text-[var(--ink-12)]">{{ nameOf(review.authorId) }}</span>
                <span class="text-[length:var(--text-meta)] text-[var(--ink-10)]">reviewed {{ authorRole(review.targetId) }}</span>
                <span class="tnum inline-flex items-center gap-1 text-[length:var(--text-body)] text-[var(--accent-ink)]">
                  <UIcon name="i-lucide-star" class="size-3.5" />
                  {{ review.rating }}/5
                </span>
                <RelativeTime :value="review.createdAt" mode="relative" class="ml-auto text-[length:var(--text-meta)] text-[var(--ink-10)]" />
              </div>
              <p v-if="review.comment" class="mt-2 text-[length:var(--text-body)] leading-[1.65] text-[var(--ink-11)]">{{ review.comment }}</p>
            </article>
          </div>
          <p v-else-if="isComplete" class="mt-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Neither side has written a closing review yet.
          </p>
          <p v-else class="mt-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Closing reviews unlock when the program ends.
          </p>

          <!-- The review form lives here, once, and turns read-only after sending -->
          <div v-if="isComplete" class="mt-4 border-t border-[color:var(--line)] pt-4">
            <template v-if="myReview">
              <p class="flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
                <UIcon name="i-lucide-check" class="size-4 text-[var(--accent-ink)]" />
                You left your review: <span class="tnum">{{ myReview.rating }}/5</span>
              </p>
            </template>
            <form v-else class="space-y-3" @submit.prevent="submitReview">
              <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Leave your closing review</p>
              <div class="flex items-center gap-1" role="radiogroup" aria-label="Rating out of five">
                <button
                  v-for="n in 5"
                  :key="n"
                  type="button"
                  role="radio"
                  class="grid size-9 place-items-center rounded-[var(--radius-control)] transition-[color,scale] duration-[var(--dur-hover)] active:scale-[0.92]"
                  :class="n <= rating ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-8)] hover:text-[var(--ink-10)]'"
                  :aria-checked="rating === n"
                  :aria-label="`${n} of 5`"
                  @click="rating = n"
                >
                  <UIcon name="i-lucide-star" class="size-5" :class="n <= rating ? 'fill-current' : ''" />
                </button>
                <span class="tnum ml-1 text-[length:var(--text-meta)] text-[var(--ink-10)]">{{ rating }}/5</span>
              </div>
              <textarea
                v-model="comment"
                rows="3"
                :maxlength="MENTORING_LIMITS.reviewCommentMax"
                placeholder="What did this program give you? Be specific enough to help the next student decide."
                class="w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-2.5 text-[length:var(--text-field)] leading-[1.6] text-[var(--ink-12)] outline-none placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
              ></textarea>
              <p v-if="reviewError" class="text-[length:var(--text-meta)] text-[var(--signal)]" role="alert">{{ reviewError }}</p>
              <button type="submit" class="tone inline-flex h-[var(--control-h)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-4 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] disabled:opacity-55" :disabled="rating < 1 || sending">
                <UIcon v-if="sending" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
                Send review
              </button>
            </form>
          </div>
        </section>

        <!-- What next: only the options the server allows -->
        <section aria-labelledby="next-heading">
          <h2 id="next-heading" :class="labelClass">What next</h2>
          <div class="mt-2.5 flex flex-wrap gap-2.5">
            <RouterLink
              v-if="data.closingOptions.canContinue"
              :to="`/mentoring/spaces/${data.space.id}`"
              class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-4 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
            >
              <UIcon name="i-lucide-arrow-right" class="size-4" />
              Continue the program
            </RouterLink>
            <RouterLink
              v-if="data.closingOptions.canSwitchMentor"
              to="/mentors"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
            >
              <UIcon name="i-lucide-heart-handshake" class="size-4" />
              Find another mentor
            </RouterLink>
            <RouterLink
              v-if="data.closingOptions.canBecomeMentor"
              to="/mentoring/profile"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
            >
              <UIcon name="i-lucide-sparkles" class="size-4" />
              Mentor someone else
            </RouterLink>
            <RouterLink
              to="/mentoring/badges"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
            >
              See your badges
            </RouterLink>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>



