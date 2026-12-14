<script setup lang="ts">
import type { ReportTargetType } from '@/lib/reports-api'
import type { ReportView } from '@/lib/reports-query'

/**
 * The page's filter row: a view toggle (All / Waiting / Resolved) and a target
 * type picker. Both write to the URL through the page, so the browser's back
 * button and a deep link behave the same as a click.
 */
defineProps<{
  view: ReportView
  targetType: ReportTargetType | null
  /** Counts that came back with the page, shown on the toggle's own labels. */
  openCount: number | null
}>()

const emit = defineEmits<{
  'update:view': [value: ReportView]
  'update:targetType': [value: ReportTargetType | null]
}>()

const views: { value: ReportView; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Waiting' },
  { value: 'closed', label: 'Resolved' },
]

const types: { value: ReportTargetType; label: string }[] = [
  { value: 'DISCUSSION', label: 'Discussions' },
  { value: 'RESOURCE', label: 'Resources' },
  { value: 'WORKSPACE', label: 'Groups' },
  { value: 'MENTORING', label: 'Mentoring' },
]

function toggleType(value: ReportTargetType) {
  emit('update:targetType', value)
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
    <div class="relative flex shrink-0 items-center rounded-full bg-[var(--ink-3)] p-1" role="group" aria-label="Which reports">
      <button
        v-for="option in views"
        :key="option.value"
        type="button"
        class="relative flex h-[var(--control-h-pill)] shrink-0 touch-target items-center gap-1.5 rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[color,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
        :class="
          view === option.value
            ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
            : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
        "
        :aria-pressed="view === option.value"
        @click="emit('update:view', option.value)"
      >
        {{ option.label }}
        <span v-if="option.value === 'open' && openCount" class="tnum text-[var(--ink-10)]">{{ openCount }}</span>
      </button>
    </div>

    <!--
      Target type: pills again, because a select for four values is a menu where a
      click would do. Meta size where there is room for two rows; body size on a
      phone, where these are the only filter and a 12px word is not a target.
    -->
    <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by what was reported">
      <button
        type="button"
        class="touch-target inline-flex h-[var(--control-h-pill)] items-center rounded-full px-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-colors duration-[var(--dur-hover)] sm:text-[length:var(--text-meta)] sm:leading-[var(--leading-meta)]"
        :class="targetType === null ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]' : 'text-[var(--ink-10)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)]'"
        :aria-pressed="targetType === null"
        @click="emit('update:targetType', null)"
      >
        Everything
      </button>
      <button
        v-for="entry in types"
        :key="entry.value"
        type="button"
        class="touch-target inline-flex h-[var(--control-h-pill)] items-center rounded-full px-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-colors duration-[var(--dur-hover)] sm:text-[length:var(--text-meta)] sm:leading-[var(--leading-meta)]"
        :class="
          targetType === entry.value
            ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]'
            : 'text-[var(--ink-10)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)]'
        "
        :aria-pressed="targetType === entry.value"
        @click="toggleType(entry.value)"
      >
        {{ entry.label }}
      </button>
    </div>
  </div>
</template>
