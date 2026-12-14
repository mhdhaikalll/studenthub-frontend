<script setup lang="ts">
import { computed } from 'vue'
import { formatWindow, minutesOf, weekdayLabel } from '@/lib/mentoring-time'

/**
 * A week of wall-clock slots: seven columns, Sunday first, because the API's
 * `weekday` is 0 = Sunday. Times are printed literally in campus time and never
 * converted. The grid is read-only; editing lives in the profile form.
 */
const props = withDefaults(
  defineProps<{
    slots: { weekday: number; startTime: string; endTime: string }[]
    /** Slots narrower than this many hours get a compact block. */
    dense?: boolean
  }>(),
  { dense: false },
)

const START = 8 * 60
const END = 23 * 60
const SPAN = END - START

const days = computed(() =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => {
    const entries = props.slots
      .filter((slot) => slot.weekday === weekday)
      .slice()
      .sort((a, b) => minutesOf(a.startTime) - minutesOf(b.startTime))
    return { weekday, label: weekdayLabel(weekday), entries }
  }),
)

const hasSlots = computed(() => props.slots.length > 0)

/** Clamped geometry so an early or late slot still lands inside the frame. */
function block(entry: { startTime: string; endTime: string }) {
  const start = minutesOf(entry.startTime)
  const end = minutesOf(entry.endTime)
  const top = ((Math.max(start, START) - START) / SPAN) * 100
  const height = ((Math.min(end, END) - Math.max(start, START)) / SPAN) * 100
  return { top: `${top}%`, height: `${Math.max(height, 7)}%` }
}

const hours = [8, 12, 16, 20]
</script>

<template>
  <div>
    <div class="grid grid-cols-7 gap-px overflow-hidden rounded-[var(--radius-control)] bg-[color:var(--line)]">
      <div v-for="day in days" :key="day.weekday" class="bg-[var(--surface-top)]">
        <div class="flex items-baseline justify-between px-2 py-2">
          <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
            {{ day.label }}
          </span>
          <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            {{ day.entries.length || '' }}
          </span>
        </div>
        <div class="relative mx-1 mb-1 h-24 rounded-[var(--radius-xs)] bg-[var(--ink-3)]">
          <span
            v-for="hour in hours"
            :key="hour"
            class="pointer-events-none absolute inset-x-0 border-t border-[color:var(--line)]"
            :style="{ top: `${((hour * 60 - START) / SPAN) * 100}%` }"
            aria-hidden="true"
          ></span>
          <span
            v-for="(entry, index) in day.entries"
            :key="index"
            class="absolute inset-x-0.5 rounded-[3px] bg-[var(--accent-wash)] text-[var(--accent-ink)] ring-1 ring-inset ring-[color:color-mix(in_oklab,var(--accent-ink)_22%,transparent)]"
            :style="block(entry)"
            :title="`${weekdayLabel(day.weekday)} ${formatWindow(entry.startTime, entry.endTime)} (Asia/Kuala Lumpur)`"
          >
            <span
              v-if="!dense"
              class="tnum block truncate px-1 pt-0.5 text-[12px] leading-[12px] sm:text-[13px]"
            >
              {{ entry.startTime }}
            </span>
          </span>
        </div>
      </div>
    </div>

    <div class="mt-2 flex items-center justify-between gap-4 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      <span class="tnum" aria-hidden="true">08:00 → 23:00</span>
      <span>Asia/Kuala Lumpur (GMT+8)</span>
    </div>

    <p v-if="!hasSlots" class="mt-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
      No weekly slots published. Requested times will not be checked against a schedule.
    </p>
  </div>
</template>
