<script setup lang="ts">
import { computed } from 'vue'
import { PLANNER_TABS, type PlannerMode } from '@/composables/usePlannerTabs'

/**
 * The planner's page header, identical on all three surfaces: the name of the
 * place, what it holds, and the module's one action. Tabs are links, so the
 * browser's own history stays intact.
 */
const props = defineProps<{ active: PlannerMode; summary: string }>()

const tabs = computed(() => PLANNER_TABS.map((tab) => ({ ...tab, current: tab.value === props.active })))
</script>

<template>
  <header class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
    <div class="min-w-0">
      <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
        Planner
      </h1>
      <p class="mt-0.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">{{ summary }}</p>
    </div>

    <div class="flex shrink-0 items-center gap-3">
      <slot name="actions" />
    </div>
  </header>

  <nav class="mt-4 flex gap-1 border-b border-[color:var(--line)]" aria-label="Planner views">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.value"
      :to="tab.to"
      class="relative -mb-px flex h-9 items-center gap-1.5 px-3 text-[length:var(--text-body)] leading-none transition-colors duration-150"
      :class="tab.current ? 'text-[var(--ink-12)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
      :aria-current="tab.current ? 'page' : undefined"
    >
      <UIcon :name="tab.icon" class="size-3.5" :class="tab.current ? 'text-[var(--accent-ink)]' : ''" />
      {{ tab.label }}
      <span
        v-if="tab.current"
        class="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-[var(--accent)]"
        aria-hidden="true"
      ></span>
    </RouterLink>
  </nav>
</template>
