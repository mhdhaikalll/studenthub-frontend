<script setup lang="ts">
import { computed } from 'vue'
import { campusInstant, campusLongDate, campusMonthYear } from '@/composables/useCampusClock'

const props = withDefaults(
  defineProps<{
    /** ISO 8601 instant. Always formatted in Asia/Kuala_Lumpur, never the browser zone. */
    value: string
    mode?: 'absolute' | 'relative' | 'month'
    label?: string
  }>(),
  { mode: 'absolute' },
)

const parsed = computed(() => new Date(props.value))

const absolute = computed(() => (Number.isNaN(parsed.value.getTime()) ? '—' : campusLongDate(parsed.value)))
const month = computed(() => (Number.isNaN(parsed.value.getTime()) ? '—' : campusMonthYear(parsed.value)))

const relativeFmt = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' })

const relative = computed(() => {
  const then = parsed.value.getTime()
  if (Number.isNaN(then)) return '—'
  const seconds = Math.round((then - Date.now()) / 1000)
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ]
  // "Just now" owns the first minute: a row that arrived by socket otherwise
  // reads "in 0 seconds" for a moment, which is the sound of a machine talking.
  if (Math.abs(seconds) < 60) return 'Just now'
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return relativeFmt.format(Math.round(seconds / size), unit)
  }
  return 'Just now'
})

const text = computed(() => (props.mode === 'relative' ? relative.value : props.mode === 'month' ? month.value : absolute.value))

/** The full campus instant, for the hover title and the screen reader. */
const instant = computed(() => (Number.isNaN(parsed.value.getTime()) ? '—' : campusInstant(parsed.value)))
</script>

<template>
  <time :datetime="value" :title="`${instant} (Asia/Kuala Lumpur)`" class="tnum font-medium">
    <slot>{{ label ? `${label} ${text}` : text }}</slot>
  </time>
</template>
