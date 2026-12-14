<script setup lang="ts">
import { computed } from 'vue'
import AdminMeter from '@/components/admin/AdminMeter.vue'
import AdminTable from '@/components/admin/AdminTable.vue'
import type { ContainerSnapshot } from '@/lib/admin-api'
import { uptime } from '@/lib/admin-format'
import { bytes, containerView } from '@/lib/system-format'

/**
 * One row per compose service, problems first (the server sorts). State is a
 * dot in its hue. Memory shows its share of the container's limit when one is
 * set, since that is what an out-of-memory kill is measured against.
 */
const props = defineProps<{ containers: ContainerSnapshot[] }>()

const DOT = {
  success: 'bg-[var(--accent-ink)]',
  danger: 'bg-[var(--signal)]',
  neutral: 'bg-[var(--ink-9)]',
  waiting: 'bg-[var(--warn-ink)]',
  accent: 'bg-[var(--accent-ink)]',
} as const

const rows = computed(() =>
  props.containers.map((c) => {
    const view = containerView(c)
    const share = c.memoryBytes !== null && c.memoryLimitBytes ? c.memoryBytes / c.memoryLimitBytes : null
    return {
      ...c,
      view,
      dot: DOT[view.tone],
      muted: c.state === 'missing' && c.optional,
      up: c.uptimeSeconds === null ? '—' : uptime(c.uptimeSeconds),
      cpu: c.cpuPercent === null ? '—' : `${c.cpuPercent < 10 ? c.cpuPercent.toFixed(1) : Math.round(c.cpuPercent)}%`,
      mem: c.memoryBytes === null ? '—' : bytes(c.memoryBytes),
      limit: c.memoryLimitBytes ? bytes(c.memoryLimitBytes) : null,
      share,
    }
  }),
)

const head =
  'px-4 py-2.5 text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] text-[var(--ink-10)] whitespace-nowrap'
const cell = 'px-4 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] whitespace-nowrap'
// Tabular figures only where columns of numbers must line up; names keep normal spacing.
const num = `${cell} tnum`
</script>

<template>
  <AdminTable label="Containers" :empty="!rows.length">
    <template #head>
      <thead>
        <tr>
          <th :class="head">Service</th>
          <th :class="head">State</th>
          <th :class="head">Uptime</th>
          <th :class="head">CPU</th>
          <th :class="[head, 'min-w-44']">Memory</th>
          <th :class="head">Restarts, 24 h</th>
        </tr>
      </thead>
    </template>
    <template #empty>
      <p class="py-8 text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        No containers reported yet.
      </p>
    </template>
    <tr v-for="row in rows" :key="row.service" class="border-t border-[color:var(--line)]">
      <td :class="[cell, row.muted ? 'text-[var(--ink-9)]' : 'text-[var(--ink-12)]']">{{ row.service }}</td>
      <td :class="cell">
        <span
          class="inline-flex items-center gap-2"
          :class="row.view.tone === 'danger' ? 'text-[var(--signal)]' : row.muted ? 'text-[var(--ink-9)]' : 'text-[var(--ink-11)]'"
        >
          <span class="size-1.5 rounded-full" :class="row.dot" aria-hidden="true" />
          {{ row.view.label }}
        </span>
      </td>
      <td :class="[num, 'text-[var(--ink-11)]']">{{ row.up }}</td>
      <td :class="[num, 'text-[var(--ink-11)]']">{{ row.cpu }}</td>
      <td :class="[num, 'text-[var(--ink-11)]']">
        <div v-if="row.memoryBytes !== null" class="flex items-center gap-3">
          <span class="shrink-0">
            {{ row.mem }}<span v-if="row.limit" class="text-[var(--ink-10)]"> / {{ row.limit }}</span>
          </span>
          <AdminMeter v-if="row.share !== null" class="min-w-16 flex-1" :value="row.share" :label="`${row.service} memory against its limit`" />
        </div>
        <span v-else>—</span>
      </td>
      <td :class="[num, row.restarts1h > 0 ? 'text-[var(--signal)]' : 'text-[var(--ink-11)]']">
        {{ row.restarts24h }}<span v-if="row.restarts1h > 0" class="text-[length:var(--text-meta)]"> ({{ row.restarts1h }} in the last hour)</span>
      </td>
    </tr>
  </AdminTable>
</template>
