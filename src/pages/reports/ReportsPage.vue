<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AllReportsPanel from '@/components/moderation/AllReportsPanel.vue'
import BlockedStudentsPanel from '@/components/mentoring/BlockedStudentsPanel.vue'

/**
 * One page for what you have reported and who you have blocked.
 *
 * The tabs split by kind of record, not by module, so nothing appears twice:
 * - `Reports` (default, no `tab` in the URL): every report from every module,
 *   from `GET /reports` (12-reports.md §2). Mentoring reports are in here too,
 *   behind the Mentoring filter (`?target=MENTORING`).
 * - `Blocked` (`?tab=blocked`): the students you have blocked. Blocks exist only
 *   in mentoring, and this is where they are undone.
 *
 * The tab lives in the URL so a link, a reload and the back button all agree.
 * The default tab carries no key, which keeps every existing `/reports` link
 * (discussions, files, groups) landing on the list they always did.
 */
type Tab = 'reports' | 'blocked'
const TABS: { value: Tab; label: string }[] = [
  { value: 'reports', label: 'Reports' },
  { value: 'blocked', label: 'Blocked' },
]

const route = useRoute()
const router = useRouter()

const tab = computed<Tab>(() => (route.query.tab === 'blocked' ? 'blocked' : 'reports'))

/** Switching tabs drops the other tab's filters and page: they mean nothing here. */
function setTab(next: Tab) {
  void router.replace({ path: '/reports', query: next === 'blocked' ? { tab: 'blocked' } : {} })
}
</script>

<template>
  <div class="w-full">
    <header
      class="sticky top-[3.25rem] z-20 -mx-5 -mt-9 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 px-5 py-3 backdrop-blur-md sm:-mx-7 sm:px-7 lg:-mt-11"
    >
      <div class="min-w-0">
        <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
          Reports
        </h1>
        <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          What you have reported, and who you have blocked
        </p>
      </div>
    </header>

    <div class="mx-auto max-w-[64rem] pt-5">
      <div class="flex items-center rounded-full bg-[var(--ink-3)] p-1 sm:w-fit" role="tablist" aria-label="Reports">
        <button
          v-for="option in TABS"
          :key="option.value"
          type="button"
          role="tab"
          class="h-[var(--control-h-pill)] flex-1 rounded-full px-4 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97] sm:flex-none"
          :class="tab === option.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
          :aria-selected="tab === option.value"
          @click="setTab(option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <div class="mt-4" role="tabpanel">
        <BlockedStudentsPanel v-if="tab === 'blocked'" />
        <AllReportsPanel v-else />
      </div>
    </div>
  </div>
</template>
