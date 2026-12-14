<script setup lang="ts">
import { computed } from 'vue'
import type { MentorCard } from '@/lib/mentoring-api'

/**
 * Trust signals are precomputed by the server (05-mentoring.md §0). Two shapes,
 * chosen by the container rather than by the viewport:
 *
 * - `inline` — one quiet line for card footers: the star carries "rating" by
 *   shape and each number carries its own unit.
 * - `cells` — a compact grid for the profile, where each number gets a fixed
 *   axis so the four never re-wrap into a jumble on a narrow screen.
 *
 * `null` means "not measured" and is stated in words, never as a zero.
 */
const props = withDefaults(
  defineProps<{
    mentor: Pick<
      MentorCard,
      'ratingAvg' | 'ratingCount' | 'sessionsHeld' | 'completedMentorships' | 'responseHours'
    >
    layout?: 'inline' | 'cells'
  }>(),
  { layout: 'inline' },
)

const rated = computed(() => props.mentor.ratingCount > 0)
const replies = computed(() => {
  const hours = props.mentor.responseHours
  if (hours === null || hours === undefined) return null
  if (hours < 1) return '<1h'
  return `${Math.round(hours * 10) / 10}h`
})

const cells = computed(() => [
  {
    key: 'rating',
    label: 'Rating',
    value: rated.value ? props.mentor.ratingAvg.toFixed(1) : null,
    aside: rated.value ? `(${props.mentor.ratingCount})` : null,
    empty: 'None yet',
  },
  { key: 'sessions', label: 'Sessions', value: String(props.mentor.sessionsHeld), aside: null, empty: null },
  {
    key: 'programmes',
    label: 'Programmes',
    value: String(props.mentor.completedMentorships),
    aside: null,
    empty: null,
  },
  { key: 'replies', label: 'Replies', value: replies.value, aside: null, empty: 'None yet' },
])
</script>

<template>
  <ul
    v-if="layout === 'cells'"
    class="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4 sm:gap-x-2"
    aria-label="Rating, sessions, programmes and reply time for this mentor"
  >
    <li v-for="cell in cells" :key="cell.key" class="min-w-0">
      <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        {{ cell.label }}
      </p>
      <p class="tnum mt-1 flex items-baseline gap-1 text-[length:var(--text-title)] leading-[var(--leading-title)]">
        <UIcon
          v-if="cell.key === 'rating'"
          name="i-lucide-star"
          class="size-3.5 shrink-0 self-center text-[var(--accent-ink)]"
          aria-hidden="true"
        />
        <template v-if="cell.value !== null">
          <span class="text-[var(--ink-12)]">{{ cell.value }}</span>
          <span v-if="cell.aside" class="text-[length:var(--text-meta)] text-[var(--ink-10)]">{{ cell.aside }}</span>
        </template>
        <span v-else class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          {{ cell.empty }}
        </span>
      </p>
    </li>
  </ul>

  <ul
    v-else
    class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]"
    aria-label="Rating, sessions, programmes and reply time for this mentor"
  >
    <li class="flex items-center gap-1">
      <UIcon
        v-if="rated"
        name="i-lucide-star"
        class="size-3.5 shrink-0 text-[var(--accent-ink)]"
        aria-hidden="true"
      />
      <span v-else class="text-[var(--ink-10)]">No rating yet</span>
      <span v-if="rated" class="tnum text-[var(--ink-12)]">
        {{ mentor.ratingAvg.toFixed(1) }}
        <span class="text-[var(--ink-10)]">({{ mentor.ratingCount }})</span>
      </span>
    </li>

    <li aria-hidden="true" class="text-[var(--ink-8)]">·</li>
    <li class="tnum">{{ mentor.sessionsHeld }} <span class="text-[var(--ink-10)]">sessions</span></li>

    <li aria-hidden="true" class="text-[var(--ink-8)]">·</li>
    <li class="tnum">
      {{ mentor.completedMentorships }}
      <span class="text-[var(--ink-10)]">{{ mentor.completedMentorships === 1 ? 'programme' : 'programmes' }}</span>
    </li>

    <li aria-hidden="true" class="text-[var(--ink-8)]">·</li>
    <li v-if="replies" class="tnum">{{ replies }} <span class="text-[var(--ink-10)]">to reply</span></li>
    <li v-else class="text-[var(--ink-10)]">No replies yet</li>
  </ul>
</template>
