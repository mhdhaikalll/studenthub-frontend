<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ProfileOverviewTab from '@/pages/users/ProfileOverviewTab.vue'
import ProfileBadgesTab from '@/pages/users/ProfileBadgesTab.vue'
import { useLegal } from '@/composables/useLegal'
import { LEGAL_CONTACT_EMAIL } from '@/lib/legal-content'

const { openLegal } = useLegal()

/**
 * `/profile` — the reader's own account, in two tabs.
 *
 * The tab is a query parameter, not a nested route: `?tab=badges` survives a
 * reload and can be linked, without giving each tab its own chunk for a view
 * that is one request away. Overview stays the default and keeps its bare URL,
 * so every existing `/profile` link still lands where it did.
 *
 * Both tabs are plain stacked links rather than a widget: this is a two-way
 * choice, and a real link can be opened in a new tab, read by a screen reader
 * as "current page", and styled by the browser when it has focus.
 */
const route = useRoute()
const router = useRouter()

type Tab = 'overview' | 'badges'

const TABS = [
  { key: 'overview', label: 'Overview', icon: 'i-lucide-user-round' },
  { key: 'badges', label: 'Badges', icon: 'i-lucide-award' },
] as const

const active = computed<Tab>(() => (route.query.tab === 'badges' ? 'badges' : 'overview'))

function target(tab: Tab) {
  return tab === 'overview' ? { path: '/profile' } : { path: '/profile', query: { tab } }
}

/** A tab switch is navigation, so it scrolls the new first row into view. */
async function go(tab: Tab) {
  if (tab === active.value) return
  await router.push(target(tab))
}

const focused = ref<Tab>(active.value)

/**
 * Left/Right move between tabs and select as they go — automatic activation,
 * the contract a reader expects of a two-item tablist. Selection is a route
 * change, so the arrow key navigates rather than only moving focus.
 */
function onKeydown(event: KeyboardEvent) {
  const index = TABS.findIndex((tab) => tab.key === focused.value)
  let next = index
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % TABS.length
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + TABS.length) % TABS.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = TABS.length - 1
  else return
  event.preventDefault()
  const key = TABS[next]!.key
  focused.value = key
  document.getElementById(`profile-tab-${key}`)?.focus()
  void go(key)
}
</script>

<template>
  <div class="mx-auto max-w-[64rem]">
    <div class="flex items-center justify-between gap-4 border-b border-[var(--rule)]">
      <div
        class="-mb-px flex items-center gap-1"
        role="tablist"
        aria-label="Profile sections"
        @keydown="onKeydown"
      >
        <RouterLink
          v-for="tab in TABS"
          :id="`profile-tab-${tab.key}`"
          :key="tab.key"
          :to="target(tab.key)"
          role="tab"
          :aria-selected="active === tab.key"
          :aria-controls="`profile-panel-${tab.key}`"
          :tabindex="active === tab.key ? 0 : -1"
          class="relative flex h-[var(--control-h)] touch-target items-center gap-2 rounded-t-[var(--radius-control)] px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-colors duration-[var(--dur-hover)] ease-[var(--ease-out)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent)]"
          :class="
            active === tab.key
              ? 'text-[var(--ink-12)] after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:rounded-full after:bg-[var(--ink-12)]'
              : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
          "
          @focus="focused = tab.key"
          @click="go(tab.key)"
        >
          <UIcon :name="tab.icon" class="size-4" :class="active === tab.key ? 'text-[var(--ink-11)]' : 'text-[var(--ink-10)]'" />
          {{ tab.label }}
        </RouterLink>
      </div>

      <RouterLink
        v-if="active === 'overview'"
        to="/profile/edit"
        class="mb-2 hidden shrink-0 items-center gap-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] font-medium text-[var(--ink-11)] underline decoration-transparent underline-offset-[3px] transition-colors hover:text-[var(--ink-12)] hover:decoration-current sm:inline-flex"
      >
        <UIcon name="i-lucide-pen-line" class="size-3.5" />
        Edit profile
      </RouterLink>
    </div>

    <section
      v-show="active === 'overview'"
      id="profile-panel-overview"
      role="tabpanel"
      aria-labelledby="profile-tab-overview"
      class="pt-8"
    >
      <ProfileOverviewTab />
    </section>

    <section
      v-show="active === 'badges'"
      id="profile-panel-badges"
      role="tabpanel"
      aria-labelledby="profile-tab-badges"
      class="pt-8"
    >
      <ProfileBadgesTab />
    </section>

    <!-- Your data, from the page about you: the notices and how to act on them. -->
    <footer
      class="mt-12 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--rule)] pt-5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
    >
      <span>Your data and your rights:</span>
      <a
        href="#privacy"
        class="font-medium text-[var(--ink-11)] underline decoration-transparent underline-offset-[3px] transition-colors hover:text-[var(--ink-12)] hover:decoration-current"
        @click.prevent="openLegal('privacy')"
      >
        Privacy notice
      </a>
      <a
        href="#terms"
        class="font-medium text-[var(--ink-11)] underline decoration-transparent underline-offset-[3px] transition-colors hover:text-[var(--ink-12)] hover:decoration-current"
        @click.prevent="openLegal('terms')"
      >
        Terms of use
      </a>
      <a
        :href="`mailto:${LEGAL_CONTACT_EMAIL}?subject=StudentHub%20data%20request`"
        class="font-medium text-[var(--ink-11)] underline decoration-transparent underline-offset-[3px] transition-colors hover:text-[var(--ink-12)] hover:decoration-current"
      >
        Request a copy or deletion of your data
      </a>
    </footer>
  </div>
</template>
