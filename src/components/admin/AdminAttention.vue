<script setup lang="ts">
import type { AttentionItem } from '@/lib/system-format'

/**
 * What needs an administrator right now, from every System read, critical first.
 * The page hides this card when the list is empty: the header chip already says
 * all is well, so an "all clear" card would repeat it.
 */
defineProps<{ items: AttentionItem[] }>()
</script>

<template>
  <section
    class="tone tcard rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]"
    aria-labelledby="attention-title"
  >
    <h2 id="attention-title" class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
      Needs attention <span class="tnum text-[var(--ink-10)]">{{ items.length }}</span>
    </h2>
    <ul class="mt-3 divide-y divide-[color:var(--line)]">
      <li
        v-for="(item, index) in items"
        :key="index"
        class="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0"
      >
        <span
          class="mt-[7px] size-1.5 shrink-0 rounded-full"
          :class="item.severity === 'critical' ? 'bg-[var(--signal)]' : 'bg-[var(--warn-ink)]'"
          :aria-label="item.severity === 'critical' ? 'Critical' : 'Warning'"
          role="img"
        />
        <p class="min-w-0 flex-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
          {{ item.message }}
        </p>
        <span class="shrink-0 pt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          {{ item.source }}
        </span>
      </li>
    </ul>
  </section>
</template>
