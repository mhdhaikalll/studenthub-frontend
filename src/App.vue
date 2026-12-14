<script setup lang="ts">
import { computed, nextTick, onErrorCaptured, ref, watch } from 'vue'
import { useRoute, useRouter, type RouteLocationNormalizedLoaded, type RouteMeta } from 'vue-router'
import { registerSW } from 'virtual:pwa-register'
import AuthLayout from '@/layouts/AuthLayout.vue'
import AppShell from '@/layouts/AppShell.vue'
import AdminLayout from '@/layouts/AdminLayout.vue'
import LandingLayout from '@/layouts/LandingLayout.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import LegalDialog from '@/components/legal/LegalDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'
import { useNotificationsStore } from '@/stores/notifications'
import { usePushStore } from '@/stores/push'
import { setUnauthorizedHandler } from '@/lib/http'
import { listenForPushOpens } from '@/lib/push'
import { animatePage, prefersReducedMotion } from '@/composables/useMotion'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()
// Built here so the notification store is listening before the first page asks.
const notifications = useNotificationsStore()
// Built here so a returning student's device is re-registered on app start.
usePushStore()

/**
 * A tap on a system notification while the app is open. It reads as opening
 * the row in the centre: the row is marked read, then its page opens. The count
 * is refetched because the row may be older than the page the store holds.
 */
listenForPushOpens(({ url, notificationId }) => {
  if (notificationId && auth.isAuthenticated) {
    void notifications.markRead(notificationId).then(() => notifications.load(true))
  }
  void router.push(url)
})

const crashed = ref(false)
const updateReady = ref(false)

/**
 * The chrome is chosen from the view that is arriving, never from the live
 * route: during a navigation the live route still points at the old page, so
 * reading it would drop the incoming page into the previous shell for a frame.
 *
 * An administrator browsing the campus keeps the console chrome. The student
 * pages a desk links to are the same components, but when an admin opens them
 * from the console rail (`meta.adminView`) they render inside the admin layout,
 * so the console stays one click away instead of the rail vanishing.
 */
const layoutOf = (meta: RouteMeta) => {
  if (meta.layout === 'auth') return AuthLayout
  if (meta.layout === 'landing') return LandingLayout
  if (meta.layout === 'admin' || (meta.adminView && auth.isAdmin)) return AdminLayout
  return AppShell
}

const current = ref<RouteLocationNormalizedLoaded>(route)

const layout = computed(() => layoutOf(current.value.meta))

watch(
  () => route.fullPath,
  () => {
    crashed.value = false
    current.value = route
  },
)

onErrorCaptured((error) => {
  console.error(error)
  crashed.value = true
  return false
})

/**
 * A revoked or expired token ends the session exactly once (single-flight in
 * lib/http) and always lands the visitor on a page that cannot 401 again: the
 * landing page explains what happened and offers the way back in. The landing
 * is public and keeps itself visible for an expired session, so this cannot
 * bounce.
 */
function sessionEnded() {
  auth.expire()
  me.reset()
  notifications.reset()
  const onAuthScreen = route.path.startsWith('/login') || route.path.startsWith('/register')
  if (onAuthScreen) return
  void router.replace({ path: '/', query: { expired: '1' } })
}

setUnauthorizedHandler(sessionEnded)

const updateSW = registerSW({
  onNeedRefresh() {
    updateReady.value = true
  },
})

/**
 * The page transition. The layouts are the persistent chrome; only the body
 * under them is replaced. Entrance is drawn by gsap on the incoming node in one
 * move (see useMotion); nothing is pre-hidden, so the incoming page shows its own
 * skeleton while it fetches instead of a blank column. Exits never block the next
 * page, and the first paint of a cold load is shown whole — a visitor opening a link is not watching a
 * transition, they are arriving.
 */
let firstPaint = true

function onEnter(el: Element) {
  if (firstPaint) {
    firstPaint = false
    return
  }
  if (prefersReducedMotion()) return
  animatePage(el)
}

/** A new page starts at its top; the shell's own scroll streams keep their own scroll within. */
async function onAfterEnter() {
  await nextTick()
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
}
</script>

<template>
  <UApp>
    <a
      href="#main-content"
      class="fixed left-4 top-4 z-[100] -translate-y-24 rounded-[var(--radius-control)] bg-[var(--ink)] px-4 py-3 text-[var(--text-body)] text-[var(--canvas)] transition-transform focus:translate-y-0"
    >
      Skip to content
    </a>

    <div
      v-if="auth.sessionExpired"
      role="alert"
      class="border-b border-[var(--signal)]/30 bg-[var(--signal-wash)] px-5 py-3 text-center text-[var(--text-body)] text-[var(--ink)]"
    >
      Your session ended. Sign in to continue.
    </div>

    <ErrorState
      v-if="crashed"
      title="This page could not be displayed"
      message="Reload to start again."
      @retry="router.go(0)"
    />
    <component :is="layout" v-else>
      <RouterView v-slot="{ Component, route: view }">
        <!-- No out-in mode: a JS-driven leave would wait for a hook to finish.
             The incoming page mounts at once and its entrance is the whole move. -->
        <Transition :css="false" @enter="onEnter" @after-enter="onAfterEnter">
          <div :key="view.path">
            <!-- A redirect paints no view on the frame it happens; the shell stays
                 empty for that frame rather than borrowing the previous page. -->
            <component :is="Component" v-if="Component" />
          </div>
        </Transition>
      </RouterView>
    </component>

    <Transition name="toast">
      <button
        v-if="updateReady"
        class="fixed bottom-6 right-4 z-50 flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-menu)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
        @click="updateSW(true)"
      >
        <UIcon name="i-lucide-refresh-cw" class="size-4" />
        Update available
      </button>
    </Transition>

    <!-- Privacy notice and terms: one dialog, opened from any link via useLegal(). -->
    <LegalDialog />
  </UApp>
</template>

<style scoped>
.toast-enter-active,
.toast-leave-active {
  transition:
    opacity var(--dur-swap) var(--ease-out),
    transform var(--dur-swap) var(--ease-out);
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>


