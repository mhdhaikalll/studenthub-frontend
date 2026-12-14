<script setup lang="ts">
import { computed } from 'vue'
import type { TrafficSnapshot } from '@/lib/admin-api'
import { duration, rate, ratio } from '@/lib/system-format'

/**
 * API traffic over the last few minutes: four figures, then the routes behind
 * any errors or slowness. A route list with nothing in it is left out.
 */
const props = defineProps<{ traffic: TrafficSnapshot }>()

const figures = computed(() => {
  const t = props.traffic
  return [
    { key: 'rps', value: rate(t.requestsPerSecond, 2), label: 'Requests per second', bad: false },
    {
      key: 'errors',
      value: ratio(t.errorRatio),
      label: 'Server errors (5xx)',
      bad: (t.errorRatio ?? 0) >= 0.05,
    },
    { key: 'p95', value: duration(t.p95Seconds), label: 'p95 response time', bad: (t.p95Seconds ?? 0) >= 1 },
    {
      key: 'throttled',
      value: rate(t.throttledPerMinute),
      label: 'Rate-limited per minute',
      bad: false,
    },
  ]
})
</script>

<template>
  <div>
    <div class="grid grid-cols-2 gap-x-4 gap-y-4">
      <div v-for="f in figures" :key="f.key" class="min-w-0">
        <p
          class="tnum text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)]"
          :class="f.bad ? 'text-[var(--signal)]' : 'text-[var(--ink-12)]'"
        >
          {{ f.value }}
        </p>
        <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-10)]">{{ f.label }}</p>
      </div>
    </div>

    <div v-if="traffic.topErrorRoutes.length" class="mt-5">
      <h3 class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Most server errors, last hour
      </h3>
      <ul class="mt-1.5 divide-y divide-[color:var(--line)]">
        <li
          v-for="r in traffic.topErrorRoutes"
          :key="`${r.method} ${r.route}`"
          class="flex items-center justify-between gap-3 py-1.5"
        >
          <span class="min-w-0 truncate font-mono text-[length:var(--text-meta)] text-[var(--ink-11)]" :title="`${r.method} ${r.route}`">
            {{ r.method }} {{ r.route }}
          </span>
          <span class="tnum shrink-0 text-[length:var(--text-meta)] text-[var(--signal)]">{{ r.value }}</span>
        </li>
      </ul>
    </div>

    <div v-if="traffic.slowestRoutes.length" class="mt-5">
      <h3 class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Slowest routes, p95 over 15 minutes
      </h3>
      <ul class="mt-1.5 divide-y divide-[color:var(--line)]">
        <li
          v-for="r in traffic.slowestRoutes"
          :key="`${r.method} ${r.route}`"
          class="flex items-center justify-between gap-3 py-1.5"
        >
          <span class="min-w-0 truncate font-mono text-[length:var(--text-meta)] text-[var(--ink-11)]" :title="`${r.method} ${r.route}`">
            {{ r.method }} {{ r.route }}
          </span>
          <span
            class="tnum shrink-0 text-[length:var(--text-meta)]"
            :class="r.value >= 1 ? 'text-[var(--warn-ink)]' : 'text-[var(--ink-10)]'"
          >
            {{ duration(r.value) }}
          </span>
        </li>
      </ul>
    </div>
  </div>
</template>
