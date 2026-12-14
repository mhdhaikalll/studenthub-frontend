<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import SkeletonList from '@/components/common/SkeletonList.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { useItemReveal } from '@/composables/useMotion'
import StatusChip from '@/components/mentoring/StatusChip.vue'
import { ApiError } from '@/lib/http'
import { mentoringApi, type MentoringSpaceCard, type SpaceStatus } from '@/lib/mentoring-api'
import { SPACE_STATUS, counterpart } from '@/lib/mentoring-status'
import { formatCampusDay } from '@/lib/mentoring-time'
import { useMeStore } from '@/stores/me'
import { useMentoringStore } from '@/stores/mentoring'

const router = useRouter()
const me = useMeStore()
const mentoring = useMentoringStore()

const tab = ref<SpaceStatus>('ACTIVE')
const items = ref<MentoringSpaceCard[]>([])
const loading = ref(true)
const failed = ref(false)
const failureMessage = ref('')

const tabs: { value: SpaceStatus; label: string }[] = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'COMPLETED', label: 'Completed' },
]

async function load() {
  loading.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    items.value = await mentoringApi.spaces(tab.value)
  } catch (error) {
    failed.value = true
    items.value = []
    failureMessage.value =
      error instanceof ApiError && error.status === 429
        ? 'Too many requests. Wait a moment and try again.'
        : 'Your mentoring spaces could not be loaded. Try again.'
  } finally {
    loading.value = false
  }
}

watch(tab, () => void load())

/** Rows arrive once per new page of records; in-place changes never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => (item as { id?: string }).id ?? '').join('|'))
reveal.follow(() => items.value)

onMounted(() => {
  void load()
  if (!me.profile) void me.load().catch(() => undefined)
  void mentoring.loadStats()
})

/** The mentor seed goes on the avatar ring; the role is also written out. */
function roleOf(space: MentoringSpaceCard): string {
  return space.role === 'MENTOR' ? 'Mentor' : 'Mentee'
}

function firstName(space: MentoringSpaceCard): string {
  return counterpart(space).fullName.split(' ')[0] ?? counterpart(space).fullName
}
</script>

<template>
  <div class="w-full">
    <header
      class="sticky top-[3.25rem] z-20 -mx-5 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-5 py-3 backdrop-blur-md sm:-mx-7 sm:px-7 lg:-mt-11"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            Mentoring spaces
          </h1>
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            The programs you are in, each with goals, sessions and a private chat
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <RouterLink
            to="/mentoring/requests"
            class="tone relative inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-inbox" class="size-4" />
            Requests
            <span
              v-if="mentoring.pendingIncoming"
              class="tnum grid h-[var(--badge-h)] min-w-[var(--badge-h)] place-items-center rounded-full bg-[var(--accent-wash)] px-1.5 text-[length:var(--text-meta)] leading-none text-[var(--accent-ink)]"
            >
              {{ mentoring.pendingIncoming }}
            </span>
          </RouterLink>
          <RouterLink
            to="/reports?target=MENTORING"
            class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-shield-check" class="size-4" />
            Safety
          </RouterLink>
          <RouterLink
            to="/mentoring/profile"
            class="tone inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] tracking-[var(--tracking-label)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
          >
            <UIcon name="i-lucide-heart-handshake" class="size-4" />
            Mentor profile
          </RouterLink>
        </div>
      </div>
    </header>

    <div class="pt-5">
      <div class="flex items-center rounded-full bg-[var(--ink-3)] p-1 sm:w-fit" role="tablist" aria-label="Program state">
        <button
          v-for="option in tabs"
          :key="option.value"
          type="button"
          role="tab"
          class="h-[var(--control-h-pill)] flex-1 rounded-full px-4 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97] sm:flex-none"
          :class="tab === option.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
          :aria-selected="tab === option.value"
          @click="tab = option.value"
        >
          {{ option.label }}
        </button>
      </div>

      <div v-if="loading" class="mt-4 grid gap-3.5 md:grid-cols-2" aria-busy="true" aria-live="polite">
        <SkeletonList :rows="4" variant="card" />
      </div>

      <ErrorState
        v-else-if="failed"
        class="mt-6"
        title="Your mentoring spaces could not be loaded"
        :message="failureMessage"
        @retry="load"
      />

      <div v-else-if="items.length === 0" class="mt-6">
        <EmptyState
          v-if="tab === 'ACTIVE'"
          icon="i-lucide-sparkles"
          title="No mentoring program yet"
          description="A program starts when a mentor accepts your request, or when you accept one. Until then, requests are where the conversation lives."
          action-label="Find a mentor"
          @action="router.push('/mentors')"
        />
        <EmptyState
          v-else
          icon="i-lucide-archive"
          title="Nothing completed yet"
          description="Programs you finish appear here with their closing summary."
        />
      </div>

      <ul v-else class="mt-4 grid gap-3.5 md:grid-cols-2">
        <li v-for="space in items" :key="space.id" :ref="reveal.row">
          <RouterLink
            :to="`/mentoring/spaces/${space.id}`"
            class="tone tcard group flex h-full flex-col rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)] transition-[transform,scale,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:shadow-[var(--shadow-menu)] active:scale-[0.99]"
          >
            <div class="flex items-start gap-3.5">
              <UserAvatar
                :name="counterpart(space).fullName"
                :avatar-url="counterpart(space).avatarUrl"
                :size="40"
                :tone="space.role === 'MENTOR' ? 'ink' : 'accent'"
              />
              <div class="min-w-0 flex-1">
                <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  {{ space.role === 'MENTOR' ? `Mentoring ${firstName(space)}` : `Mentored by ${firstName(space)}` }}
                </p>
                <h2 class="mt-0.5 text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)] transition-colors group-hover:text-[var(--accent-ink)]">
                  {{ space.title }}
                </h2>
              </div>
              <span class="tone inline-flex h-[var(--badge-h)] shrink-0 items-center rounded-[var(--radius-chip)] bg-[var(--root-ink-3)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
                {{ roleOf(space) }}
              </span>
            </div>

            <p v-if="space.goalSummary" class="mt-3 line-clamp-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              {{ space.goalSummary }}
            </p>

            <div class="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[color:var(--line)] pt-3.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              <span class="flex items-center gap-2">
                <StatusChip :label="SPACE_STATUS[space.status].label" :tone="SPACE_STATUS[space.status].tone" :icon="SPACE_STATUS[space.status].icon" />
                <span>Started {{ formatCampusDay(space.startedAt) }}</span>
              </span>
              <span v-if="space.endedAt" class="flex items-center gap-1.5">
                <UIcon name="i-lucide-flag" class="size-3.5" />
                Ended <RelativeTime :value="space.endedAt" mode="relative" />
              </span>
              <span v-else class="flex items-center gap-1.5 text-[var(--accent-ink)]">
                Open space
                <UIcon name="i-lucide-arrow-right" class="size-3.5" />
              </span>
            </div>
          </RouterLink>
        </li>
      </ul>
    </div>
  </div>
</template>








