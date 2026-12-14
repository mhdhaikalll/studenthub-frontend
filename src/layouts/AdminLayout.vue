<script setup lang="ts">
import { computed, onMounted, provide, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import AdminSidebar from '@/components/admin/AdminSidebar.vue'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import { useCampusClock } from '@/composables/useCampusClock'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'

/**
 * The admin console is its own working surface, not the student app with a
 * badge. It carries a separate dark rail built for administration - the six
 * desks, the campus return and the account footer - and its own bar with the
 * campus clock, the theme control and the environment this console is attached
 * to. The student rail, its modules and its points chip are deliberately absent,
 * so an administrator never mistakes an administrative action for a student one.
 *
 * Page counts (pending reports, totals) are pushed up from the pages through the
 * provided setter and read back by the rail, so the desk badges never lie.
 */
const route = useRoute()
const auth = useAuthStore()
const me = useMeStore()

const drawerOpen = ref(false)
/**
 * One reactive object shared by both rails (desktop and phone). A `ref` holding
 * a partial object is replaced on every patch, and two sidebars bound to the same
 * ref kept losing the write; `reactive` is one object both read from.
 */
const counts = reactive<Record<string, number | undefined>>({})

function setCounts(patch: Record<string, number | undefined>) {
  Object.assign(counts, patch)
}

provide('adminCounts', setCounts)

watch(
  () => route.fullPath,
  () => {
    drawerOpen.value = false
  },
)

const { time: clock } = useCampusClock()

const account = computed(() => me.profile?.fullName ?? auth.user?.fullName ?? 'Administrator')
const email = computed(() => me.profile?.email ?? auth.user?.email ?? '')

onMounted(() => {
  if (auth.isAuthenticated) {
    void auth.ensureUser()
    if (!me.profile) void me.load().catch(() => undefined)
  }
})
</script>

<template>
  <div class="min-h-dvh lg:flex">
    <!-- ── Desktop rail ───────────────────────────────────────────────── -->
    <aside
      id="admin-sidebar"
      class="sticky top-0 z-30 hidden h-dvh w-[16rem] shrink-0 overflow-hidden border-r border-white/8 lg:block"
    >
      <AdminSidebar :counts="counts" />
    </aside>

    <!-- ── Phone drawer ───────────────────────────────────────────────── -->
    <Transition name="drawer">
      <div v-if="drawerOpen" class="fixed inset-0 z-50 lg:hidden">
        <div class="absolute inset-0 bg-[var(--rail)]/60 backdrop-blur-[2px]" @click="drawerOpen = false" />
        <aside
          id="admin-sidebar-mobile"
          class="absolute inset-y-0 left-0 w-[16rem] shadow-[var(--shadow-modal)]"
          role="dialog"
          aria-modal="true"
          aria-label="Admin navigation"
        >
          <AdminSidebar :counts="counts" mobile @navigate="drawerOpen = false" />
        </aside>
      </div>
    </Transition>

    <!-- ── Content column ─────────────────────────────────────────────── -->
    <div class="flex min-w-0 flex-1 flex-col">
      <header
        class="sticky top-0 z-20 shrink-0 border-b border-[color:var(--line)] bg-[var(--panel-surface)]/92 backdrop-blur-md"
      >
        <div class="flex h-13 items-center gap-3 px-4 sm:px-7">
          <button
            type="button"
            class="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-soft)] transition-colors hover:bg-[var(--canvas-sunk)] hover:text-[var(--ink)] lg:hidden"
            aria-label="Open admin navigation"
            :aria-expanded="drawerOpen"
            aria-controls="admin-sidebar-mobile"
            @click="drawerOpen = true"
          >
            <UIcon name="i-lucide-panel-left" class="size-5" />
          </button>

          <div class="flex min-w-0 items-center gap-2.5 lg:hidden">
            <span class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[var(--accent)] text-[var(--on-accent)]">
              <UIcon name="i-lucide-shield-check" class="size-3.5" />
            </span>
            <span class="truncate text-[16px] tracking-[-0.01em]">Admin console</span>
          </div>

          <p class="hidden min-w-0 items-center gap-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] lg:flex">
            <span class="inline-flex items-center gap-1.5 rounded-full bg-[var(--warn-wash)] px-2 py-0.5 text-[var(--warn-ink)]">
              <UIcon name="i-lucide-shield" class="size-3" />
              Administrator session
            </span>
            <span aria-hidden="true">·</span>
            <span>Every action here is recorded against your account.</span>
          </p>

          <div class="ml-auto flex shrink-0 items-center gap-2">
            <span class="hidden items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] xl:flex">
              <UIcon name="i-lucide-clock" class="size-3.5" />
              <span class="tnum">{{ clock }}</span>
              <span>KL</span>
            </span>
            <span class="mx-1 hidden h-4 w-px bg-[var(--rule)] sm:block" aria-hidden="true"></span>
            <ThemeToggle />
            <div class="hidden min-w-0 items-center gap-2.5 pl-1 sm:flex">
              <div class="min-w-0 text-right">
                <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-12)]">{{ account }}</p>
                <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ email }}</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main id="main-content" class="w-full flex-1 px-4 py-8 sm:px-7 lg:py-10">
        <slot />
      </main>
    </div>
  </div>
</template>

<style scoped>
.drawer-enter-active,
.drawer-leave-active {
  transition: opacity var(--dur-swap) var(--ease-out);
}
.drawer-enter-active aside,
.drawer-leave-active aside {
  transition: transform var(--dur-move) var(--ease-drawer);
}
.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}
.drawer-enter-from aside,
.drawer-leave-to aside {
  transform: translateX(-100%);
}
</style>
