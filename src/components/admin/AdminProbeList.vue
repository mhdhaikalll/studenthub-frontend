<script setup lang="ts">
import { computed } from 'vue'
import AdminStatusChip from '@/components/admin/AdminStatusChip.vue'
import type { Probe } from '@/lib/admin-api'
import { latency, probeView } from '@/lib/system-format'

/**
 * Each dependency the backend probes, with how long it took. A probe that
 * answers but past its limit is "slow", which a plain up/down list would hide.
 * Compact (the overview card) drops the role line and the latency, so the
 * failure detail and setup note fit; the System page shows both.
 */
const props = withDefaults(defineProps<{ probes: Probe[]; compact?: boolean }>(), { compact: false })

const rows = computed(() =>
  props.probes.map((probe) => ({ ...probe, view: probeView(probe), time: latency(probe.latencyMs) })),
)
</script>

<template>
  <ul class="divide-y divide-[color:var(--line)]">
    <li
      v-for="row in rows"
      :key="row.key"
      class="flex items-center justify-between gap-x-4 first:pt-0 last:pb-0"
      :class="compact ? 'py-2' : 'py-3'"
    >
      <div class="min-w-0">
        <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ row.label }}</p>
        <p
          v-if="row.status === 'down' && row.detail"
          class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]"
          :class="compact ? '' : 'truncate'"
          :title="row.detail"
        >
          {{ row.key === 'chat' && row.detail !== 'NotReady' ? `Failing: ${row.detail}` : row.detail }}
        </p>
        <p
          v-else-if="row.note"
          class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--warn-ink)]"
          :class="compact ? '' : 'truncate'"
          :title="row.note"
        >
          {{ row.note }}
        </p>
        <p
          v-else-if="!compact"
          class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        >
          {{ row.role }}
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-3">
        <span
          v-if="row.latencyMs !== null && !compact"
          class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)]"
          :class="row.status === 'slow' ? 'text-[var(--warn-ink)]' : 'text-[var(--ink-10)]'"
          :title="`Slow above ${latency(row.slowAfterMs)}, down after ${latency(row.timeoutMs)}`"
        >
          {{ row.time }}
        </span>
        <AdminStatusChip :tone="row.view.tone" :label="row.view.label" dot />
      </div>
    </li>
  </ul>
</template>
