<script setup lang="ts">
import { computed } from 'vue'
import TagList from '@/components/common/TagList.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import TrustRow from '@/components/mentoring/TrustRow.vue'
import { LEVEL_LABEL, isStrongMatch } from '@/lib/mentoring-status'
import type { MentorCard } from '@/lib/mentoring-api'

/**
 * One mentor card. The whole card is the link target; the numbered expertise
 * chips are the ordering the server sent and are never sorted. Level sits next
 * to the name as a quiet chip, not as a badge floating on its own line, and the
 * action reads as a next step rather than a second primary fill.
 */
const props = defineProps<{
  mentor: MentorCard
  /** `matchScore` is only meaningful on the ranked path. */
  weighted?: boolean
}>()

const to = computed(() => `/mentors/${props.mentor.userId}`)
const programs = computed(() => props.mentor.courseCodes.join(' · '))
</script>

<template>
  <article
    class="tone tcard group relative flex flex-col rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)] transition-[transform,scale,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:shadow-[var(--shadow-menu)] focus-within:shadow-[var(--shadow-menu)] active:scale-[0.99]"
  >
    <div class="flex items-start gap-3.5">
      <UserAvatar :name="mentor.mentor.fullName" :avatar-url="mentor.mentor.avatarUrl" :size="44" />

      <div class="min-w-0 flex-1">
        <h3 class="text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">
          <RouterLink :to="to" class="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
            {{ mentor.mentor.fullName }}
          </RouterLink>
        </h3>
        <p class="mt-0.5 truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
          {{ mentor.mentor.program }} · Year {{ mentor.mentor.yearOfStudy }}
        </p>
      </div>

      <span
        class="tone inline-flex h-[var(--badge-h)] shrink-0 items-center rounded-[var(--radius-chip)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)]"
        :class="
          mentor.level === 'ADVANCED'
            ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]'
            : 'bg-[var(--root-ink-3)] text-[var(--ink-11)]'
        "
      >
        {{ LEVEL_LABEL[mentor.level] }}
      </span>
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2">
      <span
        v-if="weighted && isStrongMatch(mentor)"
        class="tone inline-flex h-[var(--badge-h)] items-center gap-1.5 rounded-full bg-[var(--accent-wash)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)]"
        title="Ranked highly against your interests"
      >
        <UIcon name="i-lucide-sparkles" class="size-3" />
        Matches your interests
      </span>
      <TagList v-if="mentor.expertise.length" :tags="mentor.expertise" prefix="#" />
    </div>

    <p class="mt-3 line-clamp-3 min-h-[3.75rem] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
      {{ mentor.description }}
    </p>

    <div class="mt-3 space-y-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      <p v-if="mentor.availability" class="flex items-start gap-1.5">
        <UIcon name="i-lucide-clock" class="mt-px size-3.5 shrink-0" />
        <span class="min-w-0 truncate">{{ mentor.availability }}</span>
      </p>
      <p v-if="programs" class="flex items-start gap-1.5">
        <UIcon name="i-lucide-book-open" class="mt-px size-3.5 shrink-0" />
        <span class="tnum min-w-0 truncate">{{ programs }}</span>
      </p>
    </div>

    <div class="mt-4 border-t border-[color:var(--line)] pt-3">
      <TrustRow :mentor="mentor" />
    </div>

    <div class="mt-4 flex items-center justify-between gap-3">
      <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        Up to {{ mentor.maxMentees }} {{ mentor.maxMentees === 1 ? 'mentee' : 'mentees' }}
      </span>
      <RouterLink
        :to="to"
        class="tone inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
        tabindex="-1"
        aria-hidden="true"
      >
        View profile
        <UIcon name="i-lucide-arrow-right" class="size-3.5" />
      </RouterLink>
    </div>

    <span class="sr-only">Opens the profile for {{ mentor.mentor.fullName }}</span>
  </article>
</template>

