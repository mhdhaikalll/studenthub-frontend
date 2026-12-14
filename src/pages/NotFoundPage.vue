<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import IconField from '@/components/common/IconField.vue'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'

/**
 * The route used to show 404 for everything that was not a known page — and,
 * deliberately, for the private and hidden records too, because the API answers
 * those with a 404 rather than a refusal. Both cases stay one sentence here:
 * "not here" is true for a typo and for a group you are not in, and saying more
 * would tell a stranger whether the group exists.
 *
 * The way back is chosen for the visitor: where they came from if the router
 * knows it, the console for an administrator, the board for a student.
 */
const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()

const signedIn = computed(() => auth.isAuthenticated)
const isAdmin = computed(() => me.isAdmin || auth.user?.role === 'ADMIN')

const shortCuts = [
  { to: '/discussions', label: 'Discussions' },
  { to: '/resources', label: 'Library' },
  { to: '/mentors', label: 'Mentors' },
  { to: '/workspaces', label: 'Groups' },
  { to: '/planner', label: 'Planner' },
]

/** A same-origin history entry is the truest "back"; a cold deep link is not. */
function goBack() {
  const state = window.history.state as { back?: string | null } | null
  if (state?.back) router.back()
  else void router.push(isAdmin.value ? '/admin' : '/home')
}
</script>

<template>
  <div class="mx-auto flex min-h-[64vh] w-full max-w-[36rem] flex-col justify-center py-9">
    <IconField icon="i-lucide-file-x" tone="neutral" aside="Nothing here" />

    <h1 class="mt-6 text-[length:var(--text-display)] leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-[var(--ink-12)] text-balance">
      This page is not here
    </h1>
    <p class="mt-3.5 max-w-[46ch] text-[18px] leading-[1.6] text-[var(--ink-11)]">
      The link may be old or mistyped. If a friend sent it, ask them for a fresh one — private groups and hidden
      files answer the same way to everyone.
    </p>

    <div class="mt-7 flex flex-wrap items-center gap-3">
      <button
        type="button"
        class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
        @click="goBack"
      >
        <UIcon name="i-lucide-arrow-left" class="size-4" />
        Go back
      </button>
      <RouterLink
        :to="signedIn ? '/discussions' : '/login'"
        class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
      >
        <UIcon :name="signedIn ? 'i-lucide-messages-square' : 'i-lucide-log-in'" class="size-4 text-[var(--ink-10)]" />
        {{ signedIn ? 'Open discussions' : 'Sign in' }}
      </RouterLink>
    </div>

    <!-- The short way out of a wrong turn, not a sitemap. -->
    <nav v-if="signedIn" class="mt-9 border-t border-[color:var(--line)] pt-4" aria-label="Where to go instead">
      <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Or pick up where you left off</p>
      <ul class="mt-2.5 flex flex-wrap gap-x-5 gap-y-2">
        <li v-for="link in shortCuts" :key="link.to">
          <RouterLink
            :to="link.to"
            class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] underline decoration-[color:var(--line)] underline-offset-4 transition-colors duration-[var(--dur-hover)] hover:text-[var(--ink-12)] hover:decoration-current"
          >
            {{ link.label }}
          </RouterLink>
        </li>
      </ul>
    </nav>
  </div>
</template>


