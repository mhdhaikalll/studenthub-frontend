<script setup lang="ts">
import { computed } from 'vue'
import TagFilter from '@/components/common/TagFilter.vue'
import { MENTORING_LEVELS, WEEKDAYS, type MentoringLevel } from '@/lib/mentoring-api'
import type { MentorQueryState } from '@/lib/mentor-query'

/**
 * 05-mentoring.md §Page 1. Availability here means "declares a slot on that
 * weekday touching that range", not "free now", so it is labelled "Usually
 * available". The time inputs stay disabled until a weekday is chosen, because
 * the API answers 400 to a time without a weekday.
 */
const props = defineProps<{
  state: MentorQueryState
  authenticated: boolean
}>()

const emit = defineEmits<{
  patch: [patch: Partial<MentorQueryState>]
  clearAll: []
}>()

const active = computed(
  () =>
    Boolean(props.state.program) ||
    props.state.year !== null ||
    props.state.level !== null ||
    props.state.expertise !== null ||
    Boolean(props.state.course) ||
    props.state.minRating !== null ||
    props.state.hasCapacity ||
    props.state.availableWeekday !== null,
)

const years = [1, 2, 3, 4, 5, 6] as const
const ratings = [3, 4, 5] as const

function toggleLevel(level: MentoringLevel) {
  emit('patch', { level: props.state.level === level ? null : level })
}

function setWeekday(value: string) {
  if (!value || value === 'any') {
    // A weekday gone means its times cannot exist either.
    emit('patch', { availableWeekday: null, availableAfter: '', availableBefore: '' })
    return
  }
  emit('patch', { availableWeekday: Number(value) })
}

const well =
  'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-55'

const labelClass = 'block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]'
// Hint text sits on the --ink-3 well, where --ink-10 measures 4.3:1 in light mode.
const hintOnWell = 'text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]'
const pill =
  'inline-flex h-[var(--control-h-pill)] touch-target items-center gap-1.5 rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[transform,scale,background-color,color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]'
</script>

<template>
  <div class="tone tcard space-y-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Filter</h2>
      <button
        v-if="active"
        type="button"
        class="h-[var(--control-h-inline)] rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97]"
        @click="emit('clearAll')"
      >
        Reset all
      </button>
    </div>

    <fieldset>
      <legend class="mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">Level</legend>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="option in MENTORING_LEVELS"
          :key="option.value"
          type="button"
          :class="[
            pill,
            state.level === option.value
              ? 'bg-[var(--ink-4)] text-[var(--ink-12)]'
              : 'bg-[var(--surface-top)] text-[var(--ink-11)] shadow-[var(--shadow-toggle)] hover:text-[var(--ink-12)]',
          ]"
          :aria-pressed="state.level === option.value"
          :title="option.hint"
          @click="toggleLevel(option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </fieldset>

    <div class="grid grid-cols-2 gap-3">
      <div class="space-y-1.5">
        <label for="mentor-year" :class="labelClass">Year</label>
        <USelect
          id="mentor-year"
          :model-value="state.year === null ? 'any' : String(state.year)"
          :items="[{ label: 'Any year', value: 'any' }, ...years.map((y) => ({ label: `Year ${y}`, value: String(y) }))]"
          variant="none"
          class="w-full"
          :ui="{ base: `${well} pr-8` }"
          @update:model-value="emit('patch', { year: $event && $event !== 'any' ? Number($event) : null })"
        />
      </div>

      <div class="space-y-1.5">
        <label for="mentor-rating" :class="labelClass">Minimum rating</label>
        <USelect
          id="mentor-rating"
          :model-value="state.minRating === null ? 'any' : String(state.minRating)"
          :items="[{ label: 'Any rating', value: 'any' }, ...ratings.map((r) => ({ label: `${r}★ and up`, value: String(r) }))]"
          variant="none"
          class="w-full"
          :ui="{ base: `${well} pr-8` }"
          @update:model-value="emit('patch', { minRating: $event && $event !== 'any' ? Number($event) : null })"
        />
      </div>
    </div>

    <div class="space-y-1.5">
      <label for="mentor-course" :class="labelClass">Course</label>
      <UInput
        id="mentor-course"
        :model-value="state.course"
        type="text"
        maxlength="20"
        placeholder="e.g. CSC248"
        variant="none"
        class="w-full"
        :ui="{ base: `${well} tnum uppercase placeholder:normal-case` }"
        @update:model-value="emit('patch', { course: String($event).trim().toUpperCase() })"
      />
    </div>

    <div class="space-y-1.5">
      <label for="mentor-program" :class="labelClass">Program</label>
      <UInput
        id="mentor-program"
        :model-value="state.program"
        type="text"
        maxlength="120"
        placeholder="Any program"
        variant="none"
        class="w-full"
        :ui="{ base: well }"
        @update:model-value="emit('patch', { program: String($event).trim() })"
      />
    </div>

    <TagFilter
      label="Expertise"
      :model-value="state.expertise"
      @update:model-value="emit('patch', { expertise: $event })"
    />

    <fieldset class="border-t border-[color:var(--line)] pt-4">
      <legend class="mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Usually available
      </legend>

      <div class="space-y-1.5">
        <label for="mentor-weekday" class="sr-only">Weekday</label>
        <USelect
          id="mentor-weekday"
          :model-value="state.availableWeekday === null ? 'any' : String(state.availableWeekday)"
          :items="[{ label: 'Any day', value: 'any' }, ...WEEKDAYS.map((d) => ({ label: d.long, value: String(d.value) }))]"
          variant="none"
          class="w-full"
          :ui="{ base: `${well} pr-8` }"
          @update:model-value="setWeekday(String($event))"
        />
      </div>

      <div class="mt-2 grid grid-cols-2 gap-2">
        <div class="space-y-1">
          <label for="mentor-after" :class="labelClass">After</label>
          <UInput
            id="mentor-after"
            :model-value="state.availableAfter"
            type="time"
            variant="none"
            class="w-full"
            :disabled="state.availableWeekday === null"
            :ui="{ base: well }"
            @update:model-value="emit('patch', { availableAfter: String($event) })"
          />
        </div>
        <div class="space-y-1">
          <label for="mentor-before" :class="labelClass">Before</label>
          <UInput
            id="mentor-before"
            :model-value="state.availableBefore"
            type="time"
            variant="none"
            class="w-full"
            :disabled="state.availableWeekday === null"
            :ui="{ base: well }"
            @update:model-value="emit('patch', { availableBefore: String($event) })"
          />
        </div>
      </div>

      <p class="mt-2" :class="hintOnWell">
        <template v-if="state.availableWeekday === null">
          Choose a day first. Times filter by the slots a mentor declares, not by who is free right now.
        </template>
        <template v-else>
          Mentors who declare a slot on {{ WEEKDAYS[state.availableWeekday]?.long ?? '' }} touching this range.
        </template>
      </p>
    </fieldset>

    <label
      class="flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3 py-2.5"
    >
      <input
        type="checkbox"
        class="mt-0.5 size-4 shrink-0 accent-[var(--accent-ink)]"
        :checked="state.hasCapacity"
        @change="emit('patch', { hasCapacity: ($event.target as HTMLInputElement).checked })"
      />
      <span class="min-w-0">
        <span class="block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
          Accepting mentees only
        </span>
        <span class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
          Skips mentors whose places are taken. While this is on, the order is always newest.
        </span>
      </span>
    </label>

    <p class="border-t border-[color:var(--line)] pt-3.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
      <template v-if="authenticated">
        Expertise order is weight: a mentor's first tag counts most in your ranking.
      </template>
      <template v-else>
        Sign in to rank mentors against your interests and your program.
      </template>
    </p>
  </div>
</template>




