<script setup lang="ts">
withDefaults(defineProps<{ variant?: 'arcs' | 'rings' }>(), { variant: 'arcs' })
</script>

<template>
  <svg
    class="pointer-events-none absolute inset-0 size-full"
    viewBox="0 0 720 900"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <radialGradient id="wash-a" cx="0.12" cy="0.06" r="0.92">
        <stop offset="0" stop-color="var(--panel-ink)" stop-opacity="0.07" />
        <stop offset="0.5" stop-color="var(--panel-ink)" stop-opacity="0.025" />
        <stop offset="1" stop-color="var(--panel-ink)" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="wash-b" cx="0.94" cy="0.98" r="0.78">
        <stop offset="0" stop-color="var(--accent)" stop-opacity="0.18" />
        <stop offset="1" stop-color="var(--accent)" stop-opacity="0" />
      </radialGradient>
      <linearGradient id="hairline" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="var(--panel-ink)" stop-opacity="0.22" />
        <stop offset="0.8" stop-color="var(--panel-ink)" stop-opacity="0.04" />
        <stop offset="1" stop-color="var(--panel-ink)" stop-opacity="0" />
      </linearGradient>
    </defs>

    <rect width="720" height="900" fill="url(#wash-a)" />
    <rect width="720" height="900" fill="url(#wash-b)" />

    <g
      v-if="variant === 'arcs'"
      fill="none"
      stroke="var(--panel-ink)"
      stroke-opacity="0.1"
      stroke-width="1"
    >
      <circle cx="676" cy="848" r="150" />
      <circle cx="676" cy="848" r="232" />
      <circle cx="676" cy="848" r="314" />
      <circle cx="676" cy="848" r="396" />
      <circle cx="676" cy="848" r="478" />
    </g>
    <g v-else fill="none" stroke="var(--panel-ink)" stroke-opacity="0.09" stroke-width="1">
      <circle cx="44" cy="92" r="164" />
      <circle cx="44" cy="92" r="250" />
      <circle cx="44" cy="92" r="336" />
      <circle cx="44" cy="92" r="422" />
      <circle cx="44" cy="92" r="508" />
    </g>

    <g stroke="url(#hairline)" stroke-width="1">
      <line x1="0" y1="64" x2="336" y2="64" />
      <line x1="0" y1="80" x2="248" y2="80" />
      <line x1="0" y1="96" x2="168" y2="96" />
    </g>
  </svg>
</template>
