<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import StatusChip from '@/components/mentoring/StatusChip.vue'
import { ApiError } from '@/lib/http'
import {
  MENTORING_LIMITS,
  mentoringApi,
  type MentoringRequest,
  type MentorCard,
} from '@/lib/mentoring-api'
import { REQUEST_STATUS, counterpart } from '@/lib/mentoring-status'
import { formatCampusInstant, within24Hours } from '@/lib/mentoring-time'
import { useMeStore } from '@/stores/me'
import { useMentoringStore } from '@/stores/mentoring'

const route = useRoute()
const router = useRouter()
const toast = useToast()
const me = useMeStore()
const mentoring = useMentoringStore()

const request = ref<MentoringRequest | null>(null)
const loading = ref(true)
const notFound = ref(false)
const failed = ref(false)

const id = computed(() => String(route.params.id ?? ''))

async function load() {
  loading.value = true
  notFound.value = false
  failed.value = false
  request.value = null

  if (!/^[0-9a-fA-F-]{36}$/.test(id.value)) {
    notFound.value = true
    loading.value = false
    return
  }

  try {
    request.value = await mentoringApi.request(id.value)
  } catch (error) {
    // 404 is the only answer for a request you are not part of: not-found, never forbidden.
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else failed.value = true
    loading.value = false
    return
  }
  loading.value = false
}

onMounted(() => {
  void load()
  if (!me.profile) void me.load().catch(() => undefined)
})

watch(id, () => void load())

// ── Decisions ─────────────────────────────────────────────────────────────
const busy = ref(false)
const decisionError = ref('')
const confirming = ref<'' | 'accept' | 'cancel' | 'complete'>('')
const declineOpen = ref(false)
const declineDraft = reactive({ reason: '', suggestedMentorId: '' })
const suggestionOpen = ref(false)
const suggestions = ref<MentorCard[]>([])
const suggestionsLoading = ref(false)

const canAccept = computed(() => request.value?.canAct === true && request.value.status === 'PENDING')
const canCancel = computed(() => request.value?.canCancel === true && request.value.status === 'PENDING')
const canComplete = computed(
  () => request.value?.role === 'MENTOR' && request.value?.status === 'ACCEPTED',
)

const other = computed(() => (request.value ? counterpart(request.value) : null))
const myName = computed(() => request.value?.role === 'MENTOR' ? 'mentor' : 'student')

function handleError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      decisionError.value = error.message
      // The request was handled elsewhere: refetch and re-render the real actions.
      void load().then(() => mentoring.loadStats())
      return
    }
    if (error.status === 403) {
      decisionError.value = 'Only the other side can take this action. The page has been refreshed.'
      void load()
      return
    }
    decisionError.value = error.status === 429 ? 'Too many actions. Wait a moment.' : error.message
    return
  }
  decisionError.value = 'That did not go through. Try again.'
}

async function accept() {
  if (!request.value || busy.value) return
  busy.value = true
  decisionError.value = ''
  try {
    const updated = await mentoringApi.decideRequest(request.value.id, { action: 'ACCEPT' })
    request.value = updated
    void mentoring.loadStats()
    toast.add({
      title: 'Request accepted',
      description: 'A space and a private chat are ready.',
      color: 'primary',
      icon: 'i-lucide-check',
    })
    if (updated.workspace) void router.push(`/mentoring/spaces/${updated.workspace.id}`)
  } catch (error) {
    handleError(error)
  } finally {
    busy.value = false
    confirming.value = ''
  }
}

async function decline() {
  if (!request.value || busy.value) return
  const reason = declineDraft.reason.trim()
  if (reason.length === 0) return
  busy.value = true
  decisionError.value = ''
  try {
    request.value = await mentoringApi.decideRequest(request.value.id, {
      action: 'DECLINE',
      reason,
      ...(declineDraft.suggestedMentorId ? { suggestedMentorId: declineDraft.suggestedMentorId } : {}),
    })
    declineOpen.value = false
    void mentoring.loadStats()
    toast.add({ title: 'Request declined', color: 'primary', icon: 'i-lucide-x' })
  } catch (error) {
    handleError(error)
  } finally {
    busy.value = false
  }
}

async function cancel() {
  if (!request.value || busy.value) return
  busy.value = true
  decisionError.value = ''
  try {
    request.value = await mentoringApi.decideRequest(request.value.id, { action: 'CANCEL' })
    void mentoring.loadStats()
    toast.add({ title: 'Request withdrawn', color: 'primary', icon: 'i-lucide-ban' })
  } catch (error) {
    handleError(error)
  } finally {
    busy.value = false
    confirming.value = ''
  }
}

async function complete() {
  if (!request.value || busy.value) return
  busy.value = true
  decisionError.value = ''
  try {
    request.value = await mentoringApi.decideRequest(request.value.id, { action: 'COMPLETE' })
    void mentoring.loadStats()
    toast.add({
      title: 'Program ended',
      description: 'Both sides can now leave a closing review.',
      color: 'primary',
      icon: 'i-lucide-flag',
    })
    void router.push('/mentoring/spaces')
  } catch (error) {
    handleError(error)
  } finally {
    busy.value = false
    confirming.value = ''
  }
}

async function openSuggestions() {
  suggestionOpen.value = true
  if (suggestions.value.length) return
  suggestionsLoading.value = true
  try {
    const page = await mentoringApi.discover({ sort: 'recent', limit: 8 })
    suggestions.value = page.data.filter((mentor) => mentor.userId !== request.value?.mentorId)
  } catch {
    suggestions.value = []
  } finally {
    suggestionsLoading.value = false
  }
}

const declineReasonLength = computed(() => declineDraft.reason.trim().length)
const canDecline = computed(
  () => declineReasonLength.value > 0 && declineReasonLength.value <= MENTORING_LIMITS.decisionReasonMax,
)

const labelClass = 'block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]'
</script>

<template>
  <div class="mx-auto w-full max-w-[54rem]">
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>

    <!-- Not-found: you are not a participant, or it never existed -->
    <div v-else-if="notFound" class="py-13">
      <EmptyState
        icon="i-lucide-mail-question"
        title="This request is not available"
        description="It may have been removed, or you may not be one of the two people on it."
        action-label="Back to your requests"
        @action="router.push('/mentoring/requests')"
      />
    </div>

    <ErrorState
      v-else-if="failed"
      title="This request could not be loaded"
      message="Try again in a moment."
      @retry="load"
    />

    <template v-else-if="request">
      <RouterLink
        to="/mentoring/requests"
        class="inline-flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] transition-colors hover:text-[var(--ink-12)]"
      >
        <UIcon name="i-lucide-arrow-left" class="size-3.5" />
        All requests
      </RouterLink>

      <header class="mt-4 border-b border-[color:var(--line)] pb-5">
        <div class="flex flex-wrap items-center gap-2.5">
          <StatusChip
            :label="REQUEST_STATUS[request.status].label"
            :tone="REQUEST_STATUS[request.status].tone"
            :icon="REQUEST_STATUS[request.status].icon"
            size="md"
          />
          <span class="tone inline-flex h-[var(--badge-h)] items-center rounded-[var(--radius-chip)] bg-[var(--root-ink-3)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
            {{ request.role === 'MENTOR' ? `You are the ${myName}` : 'You asked' }}
          </span>
        </div>
        <h1 class="mt-2.5 text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
          {{ request.topic || 'Mentoring request' }}
        </h1>
        <p class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          <span class="flex items-center gap-2">
            <UserAvatar v-if="other" :name="other.fullName" :avatar-url="other.avatarUrl" :size="22" tone="ink" />
            <template v-if="other">
              {{ request.role === 'MENTOR' ? 'From' : 'To' }}
              <RouterLink :to="`/users/${other.id}`" class="text-[var(--ink-12)] transition-colors hover:text-[var(--accent-ink)]">{{ other.fullName }}</RouterLink>
            </template>
          </span>
          <span v-if="request.courseCode" class="tnum rounded-[var(--radius-xs)] bg-[var(--root-ink-3)] px-1.5 py-0.5">{{ request.courseCode }}</span>
          <span>Sent <RelativeTime :value="request.createdAt" mode="relative" /></span>
        </p>
      </header>

      <section class="mt-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]" aria-labelledby="message-heading">
        <h2 id="message-heading" class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">
          {{ request.role === 'MENTOR' ? 'Their message' : 'Your message' }}
        </h2>
        <p class="mt-2.5 max-w-[68ch] whitespace-pre-line text-[length:var(--text-body)] leading-[1.7] text-[var(--ink-12)]">
          {{ request.message }}
        </p>
      </section>

      <!-- Declined: the reason and the suggested mentor are the useful part -->
      <section
        v-if="request.status === 'REJECTED'"
        class="mt-4 rounded-[var(--radius-container)] bg-[var(--signal-wash)] p-5"
        aria-labelledby="decline-heading"
      >
        <h2 id="decline-heading" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Declined</h2>
        <p v-if="request.decisionReason" class="mt-1.5 max-w-[62ch] text-[length:var(--text-body)] leading-[1.65] text-[var(--ink-11)]">
          {{ request.decisionReason }}
        </p>
        <RouterLink
          v-if="request.suggestedMentorId"
          :to="`/mentors/${request.suggestedMentorId}`"
          class="mt-2.5 inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
        >
          <UIcon name="i-lucide-user-round-check" class="size-3.5" />
          See the mentor they suggested
        </RouterLink>
      </section>

      <dl class="mt-4 grid gap-px overflow-hidden rounded-[var(--radius-container)] bg-[color:var(--line)] shadow-[var(--shadow-card)] sm:grid-cols-3">
        <div class="bg-[var(--surface-top)] px-4 py-3">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Sent</dt>
          <dd class="tnum mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
            {{ formatCampusInstant(request.createdAt) }}
          </dd>
        </div>
        <div class="bg-[var(--surface-top)] px-4 py-3">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Expires</dt>
          <dd class="tnum mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)]" :class="request.status === 'PENDING' && within24Hours(request.expiresAt) ? 'text-[var(--warn-ink)]' : 'text-[var(--ink-12)]'">
            <template v-if="request.status === 'PENDING'">{{ formatCampusInstant(request.expiresAt) }}</template>
            <template v-else>—</template>
          </dd>
        </div>
        <div class="bg-[var(--surface-top)] px-4 py-3">
          <dt class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Answered</dt>
          <dd class="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
            <RelativeTime v-if="request.respondedAt" :value="request.respondedAt" mode="relative" />
            <template v-else>A decision is still open</template>
          </dd>
        </div>
      </dl>

      <p
        v-if="request.status === 'PENDING'"
        class="mt-3 flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
      >
        <UIcon name="i-lucide-info" class="size-3.5" />
        A request stays open for seven days. Expiry is decided by the server, so this page may show it already expired after a refresh.
      </p>

      <!-- Decisions: distinct buttons, each with its own confirmation -->
      <div v-if="canAccept || canCancel || canComplete" class="mt-6 border-t border-[color:var(--line)] pt-5">
        <div v-if="decisionError" class="mb-4 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-4 py-3" role="alert">
          <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]">{{ decisionError }}</p>
        </div>

        <template v-if="canAccept">
          <h2 class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">Your decision</h2>
          <p class="mt-1.5 max-w-[60ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            Accepting creates the program and a private chat immediately, and takes one of your places.
          </p>
          <div class="mt-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-4 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
              @click="confirming = 'accept'"
            >
              <UIcon name="i-lucide-check" class="size-4" />
              Accept request
            </button>
            <button
              type="button"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--signal)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--signal-wash)] active:scale-[0.97]"
              @click="declineOpen = true"
            >
              <UIcon name="i-lucide-x" class="size-4" />
              Decline
            </button>
          </div>
        </template>

        <template v-else-if="canCancel">
          <h2 class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">Your decision</h2>
          <p class="mt-1.5 max-w-[60ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            You can withdraw this request while it is still open. Their answer will not arrive.
          </p>
          <button
            type="button"
            class="mt-3 inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97]"
            @click="confirming = 'cancel'"
          >
            <UIcon name="i-lucide-ban" class="size-4" />
            Withdraw request
          </button>
        </template>

        <template v-else-if="canComplete">
          <h2 class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">Close this program</h2>
          <p class="mt-1.5 max-w-[60ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            The program has been accepted and is running in its space. Closing it from here ends it for both of you.
          </p>
          <button
            type="button"
            class="mt-3 inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
            @click="confirming = 'complete'"
          >
            <UIcon name="i-lucide-flag" class="size-4" />
            End program
          </button>
        </template>
      </div>

      <!-- Inline confirmations: consequences before the action -->
      <div
        v-if="confirming === 'accept'"
        class="mt-4 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]"
        role="alertdialog"
        aria-labelledby="accept-title"
      >
        <p id="accept-title" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
          Accept {{ other?.fullName }} as a mentee?
        </p>
        <p class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          This creates the program and chat immediately. If you are at capacity, the server will refuse and nothing changes.
        </p>
        <div class="mt-3 flex items-center gap-3">
          <button
            type="button"
            class="tone inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] disabled:opacity-60"
            :disabled="busy"
            @click="accept"
          >
            <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            Accept and open the space
          </button>
          <button type="button" class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" @click="confirming = ''">
            Not yet
          </button>
        </div>
      </div>

      <div
        v-if="confirming === 'cancel'"
        class="mt-4 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]"
        role="alertdialog"
        aria-labelledby="cancel-title"
      >
        <p id="cancel-title" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Withdraw this request?</p>
        <div class="mt-3 flex items-center gap-3">
          <button
            type="button"
            class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--signal)] shadow-[var(--shadow-button)] disabled:opacity-60"
            :disabled="busy"
            @click="cancel"
          >
            <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            Withdraw
          </button>
          <button type="button" class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" @click="confirming = ''">
            Keep it open
          </button>
        </div>
      </div>

      <div
        v-if="confirming === 'complete'"
        class="mt-4 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]"
        role="alertdialog"
        aria-labelledby="complete-title"
      >
        <p id="complete-title" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">End the program for both of you?</p>
        <p class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          Chat history is kept and both of you can leave a closing review. This frees one of your places.
        </p>
        <div class="mt-3 flex items-center gap-3">
          <button
            type="button"
            class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--warn-wash)] px-3 text-[length:var(--text-body)] text-[var(--warn-ink)] disabled:opacity-60"
            :disabled="busy"
            @click="complete"
          >
            <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            End program
          </button>
          <button type="button" class="inline-flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" @click="confirming = ''">
            Keep it running
          </button>
        </div>
      </div>

      <!-- Decline form: the reason is required by the API, so it is required here -->
      <section
        v-if="declineOpen"
        class="mt-4 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]"
        aria-labelledby="decline-form-heading"
      >
        <div class="flex items-start justify-between gap-4">
          <div>
            <h2 id="decline-form-heading" class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Decline this request</h2>
            <p class="mt-1 max-w-[58ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              {{ other?.fullName }} reads this. A clear reason is worth more than a polite one, and you can point them to someone else.
            </p>
          </div>
          <button type="button" class="grid size-8 place-items-center rounded-[var(--radius-control)] text-[var(--ink-10)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" aria-label="Close" @click="declineOpen = false">
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </div>

        <form class="mt-4 space-y-4" novalidate @submit.prevent="decline">
          <div>
            <label for="decline-reason" :class="labelClass">Reason</label>
            <textarea
              id="decline-reason"
              v-model="declineDraft.reason"
              rows="3"
              :maxlength="MENTORING_LIMITS.decisionReasonMax"
              placeholder="e.g. I am already at capacity this semester, and I would not do your question justice."
              class="mt-1.5 w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3.5 py-3 text-[length:var(--text-field)] leading-[1.6] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
            ></textarea>
            <div class="mt-1.5 flex items-center justify-between text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              <span>{{ declineReasonLength === 0 ? 'Required' : 'Goes to them with the decline' }}</span>
              <span class="tnum">{{ declineReasonLength }}/{{ MENTORING_LIMITS.decisionReasonMax }}</span>
            </div>
          </div>

          <div>
            <button
              type="button"
              class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] text-[length:var(--text-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 transition-colors hover:decoration-current"
              :aria-expanded="suggestionOpen"
              @click="openSuggestions"
            >
              <UIcon name="i-lucide-user-round-plus" class="size-3.5" />
              Suggest a different mentor (optional)
            </button>

            <div v-if="suggestionOpen" class="mt-2 max-h-56 overflow-y-auto rounded-[var(--radius-control)] bg-[var(--ink-3)] p-1.5">
              <p v-if="suggestionsLoading" class="px-2.5 py-2 text-[length:var(--text-meta)] text-[var(--ink-10)]">Loading mentors…</p>
              <p v-else-if="!suggestions.length" class="px-2.5 py-2 text-[length:var(--text-meta)] text-[var(--ink-10)]">No other mentors are listed right now.</p>
              <button
                v-else
                v-for="mentor in suggestions"
                :key="mentor.id"
                type="button"
                class="flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left transition-colors"
                :class="declineDraft.suggestedMentorId === mentor.userId ? 'bg-[var(--surface-top)] shadow-[var(--shadow-button)]' : 'hover:bg-[var(--ink-4)]'"
                @click="declineDraft.suggestedMentorId = declineDraft.suggestedMentorId === mentor.userId ? '' : mentor.userId"
              >
                <UserAvatar :name="mentor.mentor.fullName" :avatar-url="mentor.mentor.avatarUrl" :size="24" tone="ink" />
                <span class="min-w-0 flex-1 truncate text-[length:var(--text-body)] text-[var(--ink-12)]">{{ mentor.mentor.fullName }}</span>
                <UIcon v-if="declineDraft.suggestedMentorId === mentor.userId" name="i-lucide-check" class="size-3.5 text-[var(--accent-ink)]" />
              </button>
            </div>
          </div>

          <div class="flex items-center justify-end gap-3 border-t border-[color:var(--line)] pt-4">
            <button type="button" class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]" @click="declineOpen = false">
              Cancel
            </button>
            <button
              type="submit"
              class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--signal)] px-4 text-[length:var(--text-body)] text-white transition-opacity hover:opacity-90 disabled:opacity-55"
              :disabled="!canDecline || busy"
            >
              <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
              Decline request
            </button>
          </div>
        </form>
      </section>

      <p v-if="request.status === 'EXPIRED'" class="mt-5 rounded-[var(--radius-control)] bg-[var(--root-ink-3)] px-4 py-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
        This request expired without a decision. You can ask again, or look for someone else.
        <RouterLink to="/mentors" class="ml-1 text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 hover:decoration-current">Browse mentors</RouterLink>
      </p>
    </template>
  </div>
</template>


