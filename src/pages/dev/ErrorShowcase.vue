<script setup lang="ts">
import { ref } from 'vue'
import ErrorPage from '@/pages/ErrorPage.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import SkeletonList from '@/components/common/SkeletonList.vue'

/**
 * Development only: the global states on one surface, so their copy, contrast
 * and rhythm can be judged together instead of by triggering outages. Imported
 * behind `import.meta.env.DEV`, so it is tree-shaken out of production.
 */
const theme = ref<'light' | 'dark'>('light')

function surface(): string {
  const base = 'tcard rounded-[var(--radius-container)] bg-[var(--canvas)] p-6'
  return theme.value === 'dark' ? `dark ${base}` : base
}
</script>

<template>
  <div class="mx-auto max-w-[76rem] space-y-10 py-8">
    <div class="flex items-center gap-2">
      <button type="button" class="rounded border px-3 py-1 text-[14px]" @click="theme = 'light'">light</button>
      <button type="button" class="rounded border px-3 py-1 text-[14px]" @click="theme = 'dark'">dark</button>
      <RouterLink to="/this-page-does-not-exist" class="text-[14px] underline">the real 404 route</RouterLink>
    </div>

    <div :class="surface()">
      <p class="text-[13px] uppercase tracking-[0.12em] text-[var(--ink-10)]">Error page</p>
      <ErrorPage />
    </div>

    <div :class="surface()">
      <p class="text-[13px] uppercase tracking-[0.12em] text-[var(--ink-10)]">404 page</p>
      <RouterView />
    </div>

    <div class="grid gap-8 lg:grid-cols-2">
      <div :class="surface()">
        <p class="mb-3 text-[13px] uppercase tracking-[0.12em] text-[var(--ink-10)]">Skeleton list</p>
        <SkeletonList :rows="4" />
      </div>
      <div :class="surface()">
        <p class="mb-3 text-[13px] uppercase tracking-[0.12em] text-[var(--ink-10)]">Skeleton block</p>
        <SkeletonBlock :replies="2" />
      </div>
    </div>
  </div>
</template>
