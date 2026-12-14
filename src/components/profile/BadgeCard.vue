<script setup lang="ts">
import { computed } from 'vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import { BADGE_GROUP_NOUN, groupKeyOf, ruleFor, type BadgeDefinition } from '@/lib/badges-api'

/**
 * One badge in the catalogue, earned or still locked.
 *
 * The state is carried three ways so colour is never the only signal: the mark
 * (award or a lock), the word on the left of the rule line, and the presence of
 * a date. A locked badge is not greyed into unreadability — it is the reward, so
 * it keeps its name at full strength and dims only the furniture around it.
 */
const props = defineProps<{
  entry: BadgeDefinition
  /** The award row when the viewer has it, null when locked. */
  earnedAt: string | null
  /** The viewer's count toward a count-based badge; omitted when there is none. */
  progress?: { current: number; target: number } | null
}>()

const earned = computed(() => props.earnedAt !== null)
const rule = computed(() => ruleFor(props.entry.code))
const audienceNoun = computed(() => BADGE_GROUP_NOUN[groupKeyOf(props.entry)])

/**
 * A meter only where it says something: a locked badge with more than one step
 * to it. "0 of 1" is the rule restated, and an earned badge needs no bar.
 */
const meter = computed(() => {
  const progress = props.progress
  if (earned.value || !progress || progress.target <= 1) return null
  const current = Math.min(progress.current, progress.target)
  return { current, target: progress.target, percent: Math.round((current / progress.target) * 100) }
})
</script>

<template>
  <article
    :aria-label="entry.label"
    class="tone tcard relative flex gap-3.5 rounded-[var(--radius-container)] p-4 shadow-[var(--shadow-card)]"
    :class="earned ? 'bg-[var(--surface-top)]' : 'bg-[var(--ink-2)] shadow-none ring-1 ring-inset ring-[color:var(--line)]'"
  >
    <!-- The mark. An earned badge is the accent plate; a locked one is a well. -->
    <span
      class="grid size-10 shrink-0 place-items-center rounded-full"
      :class="
        earned
          ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)] shadow-[var(--shadow-badge)]'
          : 'bg-[var(--ink-4)] text-[var(--ink-10)]'
      "
      aria-hidden="true"
    >
      <UIcon :name="earned ? 'i-lucide-award' : 'i-lucide-lock'" class="size-[1.15rem]" />
    </span>

    <div class="min-w-0 flex-1">
      <div class="flex items-start justify-between gap-2">
        <p
          class="text-[length:var(--text-body)] leading-[var(--leading-body)] font-medium"
          :class="earned ? 'text-[var(--ink-12)]' : 'text-[var(--ink-11)]'"
        >
          {{ entry.label }}
        </p>
        <span class="sr-only">{{ earned ? 'Earned' : 'Not yet earned' }}</span>
      </div>

      <p class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        {{ entry.description }}
      </p>

      <!--
        The rule. Stated for both states: a locked badge needs it to be worth
        chasing, and an earned one needs it to explain what was just proved.
      -->
      <p
        v-if="rule"
        class="mt-2 flex items-start gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
      >
        <UIcon
          :name="earned ? 'i-lucide-check' : 'i-lucide-arrow-right'"
          class="mt-[3px] size-3 shrink-0"
          :class="earned ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-10)]'"
          aria-hidden="true"
        />
        <span><span class="sr-only">To earn: </span>{{ rule.requirement }}</span>
      </p>

      <div v-if="meter" class="mt-2.5">
        <div
          class="h-1.5 overflow-hidden rounded-full bg-[var(--ink-4)]"
          role="progressbar"
          :aria-valuenow="meter.current"
          aria-valuemin="0"
          :aria-valuemax="meter.target"
          :aria-label="`${entry.label} progress`"
        >
          <div class="h-full rounded-full bg-[var(--accent)]" :style="{ width: `${meter.percent}%` }" />
        </div>
        <p class="tnum mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          {{ meter.current }} of {{ meter.target }}
        </p>
      </div>

      <p v-if="!rule" class="mt-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        Awarded by the server.
      </p>

      <div class="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span
          v-if="earned"
          class="tone inline-flex h-[var(--badge-h)] items-center gap-1.5 rounded-full bg-[var(--accent-wash)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] font-medium text-[var(--accent-ink)]"
        >
          <!-- An award date deserves a date, not "last month": the relative
               form only earns its keep inside the first week. -->
          Earned <RelativeTime :value="earnedAt ?? ''" mode="absolute" class="font-medium" />
        </span>
        <span
          v-else
          class="inline-flex h-[var(--badge-h)] items-center rounded-full bg-[var(--ink-3)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] font-medium text-[var(--ink-10)]"
        >
          Not yet earned
        </span>

        <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          {{ audienceNoun }}
        </span>

        <RouterLink
          v-if="!earned && rule?.next"
          :to="rule.next.to"
          class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] transition-colors hover:decoration-[var(--accent-ink)]"
        >
          {{ rule.next.label }}
        </RouterLink>
      </div>
    </div>
  </article>
</template>
