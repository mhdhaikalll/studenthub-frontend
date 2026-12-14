<script setup lang="ts">
import { computed } from 'vue'
import { statusToneClass, type StatusTone } from '@/lib/mentoring-status'

/**
 * The planner's status tone, drawn from the one status vocabulary
 * (00-foundation §2): completed green, in progress amber, overdue red, todo
 * neutral. A session row borrows amber for a proposal and green for a confirmed
 * time; the row's own label already carries the session's words.
 */
const props = defineProps<{ row: { status: string; isOverdue: boolean; sourceType: string } }>()

const spec = computed<{ label: string; tone: StatusTone; icon: string }>(() => {
  if (props.row.isOverdue) return { label: 'Overdue', tone: 'danger', icon: 'i-lucide-alarm-clock' }
  if (props.row.status === 'COMPLETED') return { label: 'Completed', tone: 'success', icon: 'i-lucide-check' }
  if (props.row.status === 'IN_PROGRESS') return { label: 'In progress', tone: 'waiting', icon: 'i-lucide-loader' }
  if (props.row.status === 'TODO') return { label: 'To do', tone: 'neutral', icon: 'i-lucide-circle' }
  // Derived sessions carry a human label from the server; show it verbatim.
  return { label: props.row.status, tone: 'waiting', icon: 'i-lucide-hourglass' }
})
</script>

<template>
  <span
    class="tone inline-flex h-[var(--badge-h)] shrink-0 items-center gap-1.5 rounded-full px-2 text-[length:var(--text-meta)] leading-none"
    :class="statusToneClass(spec.tone)"
  >
    <UIcon :name="spec.icon" class="size-3 shrink-0" />
    {{ spec.label }}
  </span>
</template>
