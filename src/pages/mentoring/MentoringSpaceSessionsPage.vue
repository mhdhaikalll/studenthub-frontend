<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import SkeletonList from '@/components/common/SkeletonList.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import StatusChip from '@/components/mentoring/StatusChip.vue'
import { ApiError } from '@/lib/http'
import {
  MENTORING_LIMITS,
  mentoringApi,
  type MentoringSession,
  type SessionMode,
} from '@/lib/mentoring-api'
import { SESSION_STATUS } from '@/lib/mentoring-status'
import { formatCampusInstant, instantToWallClock, wallClockToInstant } from '@/lib/mentoring-time'

const route = useRoute()
const router = useRouter()
const toast = useToast()

const spaceId = computed(() => String(route.params.id ?? ''))
const sessions = ref<MentoringSession[]>([])
const loading = ref(true)
const failed = ref(false)

const composerOpen = ref(false)
const saving = ref(false)
const formError = ref('')
const form = reactive({
  title: '',
  topic: '',
  when: '',
  durationMinutes: 60,
  mode: 'ONLINE' as SessionMode,
  location: '',
})

const durations = [30, 45, 60, 90, 120]

async function load() {
  loading.value = true
  failed.value = false
  try {
    sessions.value = await mentoringApi.sessions(spaceId.value, 'all')
  } catch (error) {
    failed.value = true
    void error
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (!/^[0-9a-fA-F-]{36}$/.test(spaceId.value)) {
    void router.replace(`/mentoring/spaces`)
    return
  }
  void load()
  // A sensible default: tomorrow evening, in campus time.
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000)
  start.setUTCMinutes(0, 0, 0)
  form.when = instantToWallClock(start)
})

const active = computed(() =>
  sessions.value.filter((s) => s.status === 'PROPOSED' || s.status === 'SCHEDULED'),
)
const history = computed(() =>
  sessions.value.filter((s) => s.status === 'COMPLETED' || s.status === 'DECLINED' || s.status === 'CANCELLED' || s.status === 'EXPIRED'),
)

async function create() {
  if (saving.value) return
  formError.value = ''
  const title = form.title.trim()
  if (title.length < MENTORING_LIMITS.sessionTitleMin) {
    formError.value = `Give the session a name: at least ${MENTORING_LIMITS.sessionTitleMin} characters.`
    return
  }
  const scheduledAt = wallClockToInstant(form.when)
  if (!scheduledAt) {
    formError.value = 'Choose a date and time.'
    return
  }
  saving.value = true
  try {
    const created = await mentoringApi.createSession(spaceId.value, {
      title,
      scheduledAt,
      durationMinutes: form.durationMinutes,
      mode: form.mode,
      ...(form.topic.trim() ? { topic: form.topic.trim() } : {}),
      ...(form.location.trim() ? { location: form.location.trim() } : {}),
    })
    if (created.outsideAvailability) {
      toast.add({
        title: 'Proposed outside your availability',
        description: 'It was still created; your mentee will see the warning too.',
        color: 'warning',
        icon: 'i-lucide-triangle-alert',
      })
    } else {
      toast.add({ title: 'Session proposed', color: 'primary', icon: 'i-lucide-calendar-plus' })
    }
    void router.push(`/mentoring/spaces/${spaceId.value}/sessions/${created.id}`)
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 409) {
        formError.value = `${error.message} Pick a different time.`
      } else if (error.status === 400) {
        formError.value = error.message
      } else if (error.status === 429) {
        formError.value = 'Too many changes. Wait a moment.'
      } else {
        formError.value = error.message
      }
    } else {
      formError.value = 'The session was not created. Try again.'
    }
  } finally {
    saving.value = false
  }
}

const well =
  'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]'
const labelClass = 'block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]'
</script>

<template>
  <div class="mx-auto w-full max-w-[64rem]">
    <RouterLink
      :to="`/mentoring/spaces/${spaceId}?tab=sessions`"
      class="inline-flex items-center gap-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] transition-colors hover:text-[var(--ink-12)]"
    >
      <UIcon name="i-lucide-arrow-left" class="size-3.5" />
      Back to the space
    </RouterLink>

    <div class="mt-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
          Sessions
        </h1>
        <p class="mt-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          Each session is proposed by one side and confirmed by the other, always in Asia/Kuala Lumpur time.
        </p>
      </div>
      <button
        type="button"
        class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
        @click="composerOpen = !composerOpen"
      >
        <UIcon :name="composerOpen ? 'i-lucide-x' : 'i-lucide-calendar-plus'" class="size-4" />
        {{ composerOpen ? 'Cancel' : 'Propose a session' }}
      </button>
    </div>

    <form
      v-if="composerOpen"
      class="mt-4 space-y-3 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]"
      novalidate
      @submit.prevent="create"
    >
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="sm:col-span-2">
          <label for="session-title" :class="labelClass">Session name</label>
          <UInput id="session-title" v-model="form.title" type="text" :maxlength="MENTORING_LIMITS.sessionTitleMax" placeholder="e.g. Walk through recursion base cases" variant="none" class="mt-1 w-full" :ui="{ base: well }" />
        </div>
        <div>
          <label for="session-when" :class="labelClass">Start (Asia/Kuala Lumpur)</label>
          <UInput id="session-when" v-model="form.when" type="datetime-local" variant="none" class="mt-1 w-full" :ui="{ base: `${well} tnum` }" />
        </div>
        <div>
          <label for="session-length" :class="labelClass">Length</label>
          <USelect
            id="session-length"
            :model-value="String(form.durationMinutes)"
            :items="durations.map((m) => ({ label: `${m} minutes`, value: String(m) }))"
            variant="none"
            class="mt-1 w-full"
            :ui="{ base: `${well} pr-8` }"
            @update:model-value="form.durationMinutes = Number($event)"
          />
        </div>
        <div>
          <label for="session-mode" :class="labelClass">Where</label>
          <USelect
            id="session-mode"
            :model-value="form.mode"
            :items="[{ label: 'Online', value: 'ONLINE' }, { label: 'In person', value: 'IN_PERSON' }]"
            variant="none"
            class="mt-1 w-full"
            :ui="{ base: `${well} pr-8` }"
            @update:model-value="form.mode = $event as SessionMode"
          />
        </div>
        <div>
          <label for="session-place" :class="labelClass">Room or link (optional)</label>
          <UInput id="session-place" v-model="form.location" type="text" :maxlength="MENTORING_LIMITS.sessionLocationMax" placeholder="e.g. Google Meet or Library level 3" variant="none" class="mt-1 w-full" :ui="{ base: well }" />
        </div>
      </div>

      <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        A session must start at least 30 minutes from now, and must not overlap either of your existing sessions.
      </p>
      <p v-if="formError" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]" role="alert">{{ formError }}</p>

      <div class="flex justify-end gap-3 border-t border-[color:var(--line)] pt-3.5">
        <button type="submit" class="tone inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] disabled:opacity-60" :disabled="saving">
          <UIcon v-if="saving" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
          Propose session
        </button>
      </div>
    </form>

    <div v-if="loading" class="mt-5 space-y-2.5" aria-busy="true" aria-live="polite">
      <SkeletonList :rows="4" variant="card" leading="square" />
    </div>

    <ErrorState v-else-if="failed" class="mt-6" title="Sessions could not be loaded" message="Try again in a moment." @retry="load" />

    <template v-else>
      <h2 class="mt-6 text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">Live</h2>
      <p v-if="!active.length" class="mt-2 rounded-[var(--radius-container)] bg-[var(--surface-top)] px-4 py-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] shadow-[var(--shadow-card)]">
        No live sessions.
      </p>
      <ul v-else class="mt-2.5 space-y-2">
        <li v-for="session in active" :key="session.id" class="tone tcard rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
          <RouterLink :to="`/mentoring/spaces/${spaceId}/sessions/${session.id}`" class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">{{ session.title }}</p>
              <p class="tnum mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                {{ formatCampusInstant(session.scheduledAt) }} · {{ session.durationMinutes }} min · proposed by the {{ session.proposedByRole.toLowerCase() }}
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-2">
              <span v-if="session.canRespond" class="tone inline-flex h-[var(--badge-h)] items-center rounded-full bg-[var(--warn-wash)] px-2 text-[length:var(--text-meta)] text-[var(--warn-ink)]">Needs your answer</span>
              <StatusChip :label="SESSION_STATUS[session.status].label" :tone="SESSION_STATUS[session.status].tone" :icon="SESSION_STATUS[session.status].icon" />
            </div>
          </RouterLink>
        </li>
      </ul>

      <h2 class="mt-7 text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]">History</h2>
      <EmptyState
        v-if="!history.length"
        class="mt-2.5"
        icon="i-lucide-history"
        title="No sessions have finished yet"
        description="Held, declined and cancelled sessions are listed here with their full history."
      />
      <ul v-else class="mt-2.5 space-y-2">
        <li v-for="session in history" :key="session.id" class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
          <RouterLink :to="`/mentoring/spaces/${spaceId}/sessions/${session.id}`" class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ session.title }}</p>
              <p class="tnum mt-0.5 text-[length:var(--text-meta)] text-[var(--ink-10)]">{{ formatCampusInstant(session.scheduledAt) }}</p>
            </div>
            <StatusChip :label="SESSION_STATUS[session.status].label" :tone="SESSION_STATUS[session.status].tone" :icon="SESSION_STATUS[session.status].icon" />
          </RouterLink>
        </li>
      </ul>
    </template>
  </div>
</template>
