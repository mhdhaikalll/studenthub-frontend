<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthNotice from '@/components/auth/AuthNotice.vue'
import HomePage from '@/pages/home/HomePage.vue'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

/**
 * The signed-out landing. An expired session needs a public place to land that
 * will not bounce into the auth guard; a signed-in student gets the brief (see
 * HomePage). An administrator who lands here is taken to the console — that is
 * where their work is.
 */
const expired = computed(() => route.query.expired === '1')
const ready = ref(false)

async function settle() {
  if (!auth.isAuthenticated) {
    ready.value = true
    return
  }
  await auth.ensureUser()
  if (auth.isAdmin) void router.replace('/admin')
  ready.value = true
}

onMounted(settle)

watch(
  () => auth.isAuthenticated,
  (signedIn, wasSignedIn) => {
    if (signedIn && !wasSignedIn) void settle()
  },
)
</script>

<template>
  <HomePage v-if="ready && auth.isAuthenticated && !auth.isAdmin" />

  <div v-else-if="ready" class="mx-auto max-w-[52rem]">
    <AuthNotice
      v-if="expired"
      tone="info"
      title="Your session ended"
      body="Sign in again to pick up where you left off."
      class="mb-11"
    />

    <div class="flex min-h-[46vh] items-center">
      <div class="max-w-[46ch]">
        <h1 class="text-[length:var(--text-display)] leading-[var(--leading-display)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
          Where your problems meet solutions
        </h1>
        <p class="mt-4 text-[18px] leading-[1.7] text-[var(--ink-soft)]">
          Ask the campus, share your notes, find a mentor, or plan the week — one account, one
          campus clock.
        </p>
        <div class="mt-7 flex flex-wrap items-center gap-3">
          <RouterLink
            to="/login"
            class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-4 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
          >
            Sign in
          </RouterLink>
          <RouterLink
            to="/register"
            class="inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
          >
            Create an account
          </RouterLink>
        </div>
        <p class="mt-5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          Reading is open:
          <RouterLink to="/discussions" class="text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]">discussions</RouterLink>,
          the
          <RouterLink to="/resources" class="text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]">library</RouterLink>
          and
          <RouterLink to="/mentors" class="text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]">mentors</RouterLink>
          need no account.
        </p>
      </div>
    </div>
  </div>
</template>
