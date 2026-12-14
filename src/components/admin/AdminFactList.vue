<script setup lang="ts">
import type { Fact } from '@/lib/system-format'

/**
 * Label and value pairs for a fact card (backups, build, migrations). Machine
 * values (a commit, a migration name) are set in mono and truncate with the
 * full value in a tooltip; a tone marks the one fact that is wrong.
 */
defineProps<{ facts: Fact[] }>()
</script>

<template>
  <dl class="divide-y divide-[color:var(--line)]">
    <div v-for="fact in facts" :key="fact.label" class="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
      <dt class="shrink-0 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-10)]">{{ fact.label }}</dt>
      <dd
        class="min-w-0 truncate text-right leading-[var(--leading-body)]"
        :class="[
          fact.mono ? 'font-mono text-[length:var(--text-meta)]' : 'tnum text-[length:var(--text-body)]',
          fact.tone === 'signal' ? 'text-[var(--signal)]' : fact.tone === 'warn' ? 'text-[var(--warn-ink)]' : 'text-[var(--ink-12)]',
        ]"
        :title="fact.title ?? fact.value"
      >
        {{ fact.value }}
      </dd>
    </div>
  </dl>
</template>
