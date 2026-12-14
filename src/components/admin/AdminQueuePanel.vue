<script setup lang="ts">
import { computed } from 'vue'
import { queueAttention, queueRows } from '@/lib/admin-format'
import type { QueueCounts } from '@/lib/admin-api'

/**
 * The mentoring scheduler's queue depth. `null` means BullMQ is not registered
 * (no REDIS_URL, single-instance mode) and is rendered as "Not configured",
 * never as a failure. `failed > 0` is the signal the scheduler is broken, so it
 * is stated first and in red; the rest of the counters are read as a row.
 */
const props = defineProps<{ queue: QueueCounts | null; supported?: boolean }>()

const rows = computed(() => (props.queue ? queueRows(props.queue) : []))
const attention = computed(() => queueAttention(props.queue))
const peak = computed(() => Math.max(1, ...rows.value.map((row) => row.value)))
</script>

<template>
  <div v-if="!queue" class="flex h-full flex-col justify-between gap-3">
    <div class="flex items-center gap-2.5">
      <span class="grid size-7 place-items-center rounded-[var(--radius-control)] bg-[var(--ink-3)]">
        <UIcon name="i-lucide-circle-slash" class="size-3.5 text-[var(--ink-11)]" />
      </span>
      <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Not configured</p>
    </div>
    <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      No queue is registered because Redis is not connected. This is normal for a single-instance deployment; the
      mentoring scheduler runs in-process instead.
    </p>
  </div>

  <div v-else class="flex h-full flex-col gap-3">
    <div
      v-if="attention"
      role="alert"
      class="flex items-start gap-2.5 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2.5"
    >
      <UIcon name="i-lucide-triangle-alert" class="mt-0.5 size-3.5 shrink-0 text-[var(--signal)]" />
      <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
        {{ queue.failed }} failed {{ queue.failed === 1 ? 'job' : 'jobs' }}. The mentoring scheduler is not completing
        work; check the worker log before retrying.
      </p>
    </div>

    <dl class="grid grid-cols-5 gap-2">
      <div v-for="row in rows" :key="row.key" class="min-w-0">
        <dt class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          {{ row.label }}
        </dt>
        <dd
          class="tnum mt-1 text-[length:var(--text-title)] leading-[var(--leading-title)]"
          :class="row.key === 'failed' && row.value > 0 ? 'text-[var(--signal)]' : 'text-[var(--ink-12)]'"
        >
          {{ row.value }}
        </dd>
        <div class="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--ink-3)]" aria-hidden="true">
          <div
            class="h-full rounded-full"
            :class="row.key === 'failed' && row.value > 0 ? 'bg-[var(--signal)]' : 'bg-[var(--accent-ink)]'"
            :style="{ width: `${Math.max(4, (row.value / peak) * 100)}%` }"
          />
        </div>
      </div>
    </dl>
  </div>
</template>
