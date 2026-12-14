<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import IconField from '@/components/common/IconField.vue'
import { campusTime } from '@/composables/useCampusClock'
import { useAuthStore } from '@/stores/auth'

/**
 * Where a cracked request lands — the one place the whole client shows a real
 * failure instead of the page it wanted. Named after what the student can do,
 * never after the status code: "the campus board is not answering" is a
 * sentence a first-year can act on; "500" is not.
 *
 * One page serves every cause because the recovery is the same: get back to a
 * surface that works. It never asks the browser to reload — the session is
 * usually the broken part, so signing out or going home repairs it.
 */
withDefaults(defineProps<{ navigation?: boolean }>(), { navigation: true })

const router = useRouter()
const auth = useAuthStore()
const clock = campusTime()
const signedIn = computed(() => auth.isAuthenticated)

const copy = {
  icon: 'i-lucide-server-off',
  title: 'Something went wrong',
  body: 'This page could not be shown. Nothing you had saved is lost — start again from a page that works.',
}

function signOut() {
  auth.logout()
  void router.replace('/login')
}

onMounted(() => {
  document.title = `${copy.title} · StudentHub`
})
</script>

<template>
  <div class="mx-auto flex min-h-[64vh] w-full max-w-[36rem] flex-col justify-center py-9">
    <IconField :icon="copy.icon" tone="warn" />

    <h1 class="mt-6 text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)] text-balance">
      {{ copy.title }}
    </h1>
    <p class="mt-3.5 max-w-[46ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
      {{ copy.body }}
    </p>

    <div class="mt-7 flex flex-wrap items-center gap-3">
      <RouterLink
        v-if="navigation && signedIn"
        to="/home"
        class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
      >
        <UIcon name="i-lucide-house" class="size-4" />
        Back to home
      </RouterLink>
      <RouterLink
        v-else
        to="/login"
        class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
      >
        <UIcon name="i-lucide-log-in" class="size-4" />
        Go to sign in
      </RouterLink>

      <button
        v-if="auth.isAuthenticated"
        type="button"
        class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
        @click="signOut"
      >
        <UIcon name="i-lucide-log-out" class="size-4 text-[var(--ink-10)]" />
        Sign out
      </button>
    </div>

    <p class="mt-9 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[color:var(--line)] pt-4 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      <UIcon name="i-lucide-clock" class="size-3.5" />
      <span>Campus time</span>
      <span class="tnum text-[var(--ink-11)]">{{ clock }}</span>
      <span aria-hidden="true">·</span>
      <span>KL</span>
    </p>
  </div>
</template>






