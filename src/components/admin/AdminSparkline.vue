<script setup lang="ts">
import { computed } from 'vue'

/**
 * Recent history of one polled value, drawn as a sparkline: the value over the
 * last N samples, a hairline baseline, and the latest point marked. It is a
 * reading, not decoration — with fewer than two samples it draws nothing and
 * says so through the caller's own empty note.
 */
const props = withDefaults(
  defineProps<{
    values: number[]
    /** Explicit ceiling; when omitted the data's own peak with headroom. */
    max?: number
    label: string
    /** CSS colour token for the line and the point. */
    tone?: 'accent' | 'warn' | 'signal' | 'ink'
  }>(),
  { tone: 'accent', max: undefined },
)

const W = 100
const H = 32

const TONE: Record<string, string> = {
  accent: 'var(--accent-ink)',
  warn: 'var(--warn-ink)',
  signal: 'var(--signal)',
  ink: 'var(--ink-9)',
}

const ceiling = computed(() => {
  const peak = Math.max(...props.values, 0)
  if (props.max !== undefined) return Math.max(props.max, peak || 1)
  return peak > 0 ? peak * 1.15 : 1
})

const points = computed(() => {
  const values = props.values
  if (values.length < 2) return ''
  const step = W / (values.length - 1)
  return values
    .map((value, index) => {
      const x = index * step
      const y = H - (Math.max(0, value) / ceiling.value) * H
      return `${x.toFixed(2)},${Math.min(H, Math.max(0, y)).toFixed(2)}`
    })
    .join(' ')
})

const area = computed(() => (points.value ? `0,${H} ${points.value} ${W},${H}` : ''))

const latest = computed(() => {
  const values = props.values
  if (values.length < 2) return null
  const value = values[values.length - 1] ?? 0
  return {
    x: W,
    y: Math.min(H, Math.max(0, H - (Math.max(0, value) / ceiling.value) * H)),
  }
})

const color = computed(() => TONE[props.tone] ?? TONE.accent)
</script>

<template>
  <svg
    v-if="points"
    :viewBox="`0 0 ${W} ${H}`"
    preserveAspectRatio="none"
    class="h-8 w-full overflow-visible"
    role="img"
    :aria-label="label"
  >
    <line x1="0" :y1="H - 0.5" :x2="W" :y2="H - 0.5" stroke="var(--line)" stroke-width="0.5" vector-effect="non-scaling-stroke" />
    <polygon :points="area" :fill="color" fill-opacity="0.08" />
    <polyline
      :points="points"
      fill="none"
      :stroke="color"
      stroke-width="1.25"
      stroke-linejoin="round"
      stroke-linecap="round"
      vector-effect="non-scaling-stroke"
    />
    <circle v-if="latest" :cx="latest.x" :cy="latest.y" r="1.75" :fill="color" vector-effect="non-scaling-stroke" />
  </svg>
  <div v-else class="flex h-8 items-end">
    <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Collecting…</p>
  </div>
</template>
