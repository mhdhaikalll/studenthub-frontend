<script setup lang="ts">
import { computed } from 'vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import TagList from '@/components/common/TagList.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import VoteRail from '@/components/discussions/VoteRail.vue'
import type { Discussion } from '@/lib/discussions-api'

const props = defineProps<{
  discussion: Discussion
  score: number
  viewerVote: number
  pending: boolean
  votedOut: boolean
}>()

const emit = defineEmits<{ vote: [id: string, value: 1 | -1] }>()

const to = computed(() => `/discussions/${props.discussion.id}`)

/** 10-personalization.md §7 — a chip, never a percentage. */
const stronglyRelevant = computed(() => (props.discussion.matchScore ?? 0) >= 0.85)

/** The excerpt is server-trimmed at 300 characters; keep it to a readable measure. */
const excerpt = computed(() => props.discussion.content.trim())
</script>

<template>
  <article class="flex gap-4 border-b border-[var(--rule)] py-6 transition-colors first:pt-0 sm:gap-5">
    <VoteRail
      :score="score"
      :viewer-vote="viewerVote"
      :pending="pending"
      :disabled="votedOut"
      size="sm"
      class="pt-1.5"
      @vote="(value) => emit('vote', discussion.id, value)"
    />

    <div class="min-w-0 flex-1">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          class="inline-flex h-5 items-center rounded-[4px] bg-[var(--canvas-sunk)] px-2.5 text-[15px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-soft)]"
        >
          {{ discussion.category }}
        </span>
        <span
          v-if="discussion.courseCode"
          class="tnum inline-flex h-5 items-center rounded-[4px] border border-[var(--rule)] px-2.5 text-[15px] font-medium text-[var(--ink-faint)]"
        >
          {{ discussion.courseCode }}
        </span>
        <span
          v-if="stronglyRelevant"
          class="inline-flex h-5 items-center gap-2 rounded-[4px] bg-[var(--accent-wash)] px-2.5 text-[15px] font-medium text-[var(--accent-ink)]"
          title="Ranked highly against your interests"
        >
          <UIcon name="i-lucide-sparkles" class="size-3" />
          Relevant
        </span>
      </div>

      <h3 class="mt-2.5 text-[18px] font-semibold leading-[1.35] tracking-[-0.01em]">
        <RouterLink
          :to="to"
          class="transition-colors hover:text-[var(--accent-ink)] focus-visible:underline focus-visible:underline-offset-4"
        >
          {{ discussion.title }}
        </RouterLink>
      </h3>

      <p class="mt-2.5 line-clamp-2 max-w-[72ch] text-[17px] leading-[1.55] text-[var(--ink-soft)] font-medium">
        {{ excerpt }}
      </p>

      <div v-if="discussion.tags.length" class="mt-3.5">
        <TagList :tags="discussion.tags" prefix="#" />
      </div>

      <div class="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2.5 text-[15px] text-[var(--ink-faint)] font-medium">
        <span class="flex min-w-0 items-center gap-2.5">
          <UserAvatar :name="discussion.author.fullName" :avatar-url="discussion.author.avatarUrl" :size="18" tone="ink" />
          <RouterLink
            :to="`/users/${discussion.author.id}`"
            class="relative z-10 truncate font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--accent-ink)]"
          >
            {{ discussion.author.fullName }}
          </RouterLink>
        </span>

        <span class="flex items-center gap-2">
          <UIcon name="i-lucide-message-square" class="size-3.5" />
          <span class="tnum">{{ discussion.commentCount }}</span>
          {{ discussion.commentCount === 1 ? 'comment' : 'comments' }}
        </span>

        <RelativeTime :value="discussion.createdAt" mode="relative" />
      </div>
    </div>
  </article>
</template>
