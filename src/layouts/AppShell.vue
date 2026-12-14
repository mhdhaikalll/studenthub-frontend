<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ChatAssistant from '@/components/chat/ChatAssistant.vue'
import BrandMark from '@/components/common/BrandMark.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import { useTheme } from '@/composables/useTheme'
import NotificationBell from '@/components/notifications/NotificationBell.vue'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'
import { useMentoringStore } from '@/stores/mentoring'
import { useNotificationsStore } from '@/stores/notifications'

/**
 * The application chrome: the pinned rail and the menu bar. The rail stays dark
 * and persistent across routes so a student always knows which part of the
 * product they are in; only the content column changes.
 */
const auth = useAuthStore()
const me = useMeStore()
const mentoring = useMentoringStore()
/** Opening the store here is what keeps the bell's unread figure honest on every page. */
const notifications = useNotificationsStore()
const router = useRouter()
const route = useRoute()

const pointsOpen = ref(false)
const drawerOpen = ref(false)
const { isDark, toggle: toggleTheme } = useTheme()

/** Collapse is a working preference, not a per-session gimmick. */
const STORAGE_KEY = 'studenthub.sidebar'
const collapsed = ref(false)

try {
  collapsed.value = localStorage.getItem(STORAGE_KEY) === 'collapsed'
} catch {
  collapsed.value = false
}

watch(collapsed, (value) => {
  try {
    localStorage.setItem(STORAGE_KEY, value ? 'collapsed' : 'expanded')
  } catch {
    /* storage unavailable; the preference stays in memory */
  }
})

const profile = computed(() => me.profile)
const initialsSource = computed(() => profile.value?.fullName ?? auth.user?.fullName)

interface NavItem {
  label: string
  to: string
  icon: string
  ready: boolean
  /** Rendered only above zero; a zero is not a count worth showing. */
  badge?: number
}

interface NavGroup {
  label: string
  items: NavItem[]
}

/**
 * Three groups: what you learn from, what is yours, what you administer.
 * Modules that have not shipped stay visible but inert, so the navigation tells
 * the truth about the build.
 */
const navigation = computed<NavGroup[]>(() => {
  const admin = me.isAdmin || auth.user?.role === 'ADMIN'

  return [
    {
      label: 'Learn',
      items: [
        { label: 'Home', to: '/home', icon: 'i-lucide-house', ready: true },
        { label: 'Discuss', to: '/discussions', icon: 'i-lucide-messages-square', ready: true },
        { label: 'Library', to: '/resources', icon: 'i-lucide-library', ready: true },
        { label: 'Mentors', to: '/mentors', icon: 'i-lucide-heart-handshake', ready: true },
        { label: 'Groups', to: '/workspaces', icon: 'i-lucide-users', ready: true },
        { label: 'Planner', to: '/planner', icon: 'i-lucide-calendar-check', ready: true },
      ],
    },
    {
      label: 'My learning',
      items: [
        {
          label: 'Mentoring space',
          to: '/mentoring',
          icon: 'i-lucide-sparkles',
          ready: true,
          // pendingIncoming drives the badge (05-mentoring.md §Page 4).
          badge: mentoring.pendingIncoming || undefined,
        },
        { label: 'Saved', to: '/saved', icon: 'i-lucide-bookmark', ready: true },
        { label: 'Joined Group', to: '/joined', icon: 'i-lucide-users-round', ready: true },
        {
          // The record behind every Report button (12-reports.md §2). It sits
          // here, not in Learn, because it is a personal record, not a module.
          label: 'Reports',
          to: '/reports',
          icon: 'i-lucide-flag',
          ready: true,
        },
      ],
    },
    {
      label: 'Manage',
      items: [
        ...(admin ? [{ label: 'Admin', to: '/admin', icon: 'i-lucide-shield-check', ready: true }] : []),
        {
          label: 'Notifications',
          to: '/notifications',
          icon: 'i-lucide-bell',
          ready: true,
          // A zero is not a count worth showing, so the badge is omitted at zero.
          badge: notifications.unreadCount || undefined,
        },
        { label: 'Profile', to: '/profile', icon: 'i-lucide-user-round', ready: true },
        { label: 'Settings', to: '/settings', icon: 'i-lucide-settings', ready: true },
      ],
    },
  ]
})

function isActive(item: NavItem): boolean {
  if (item.to === '/home') return route.path === '/home'
  if (item.to === '/mentoring') return route.path === '/mentoring' || route.path.startsWith('/mentoring/')
  return route.path === item.to || route.path.startsWith(`${item.to}/`)
}

onMounted(() => {
  if (auth.isAuthenticated) {
    // A reload keeps the token but not the role; the rail's Manage group depends
    // on it, so it is read once per token before anything else asks.
    void auth.ensureUser()
    if (!me.profile) void me.load().catch(() => undefined)
    void mentoring.loadStats()
  }
})

watch(
  () => route.fullPath,
  (path) => {
    drawerOpen.value = false
    pointsOpen.value = false
    // Decisions happen on the mentoring pages; the badge must not lag behind them.
    if (auth.isAuthenticated && path.startsWith('/mentoring')) void mentoring.loadStats()
  },
)

function signOut() {
  me.reset()
  mentoring.reset()
  notifications.reset()
  auth.logout()
  pointsOpen.value = false
  drawerOpen.value = false
  void router.replace('/login')
}

function goProfile() {
  pointsOpen.value = false
  drawerOpen.value = false
  void router.push('/profile')
}

/** Ctrl+B, or Cmd+B on Apple hardware — the shortcut every editor in this category uses. */
const isApple = computed(() => /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent))
const shortcutLabel = computed(() => (isApple.value ? '⌘B' : 'Ctrl B'))
const shortcutKeys = computed(() => (isApple.value ? 'Meta+B' : 'Control+B'))

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function onShortcut(event: KeyboardEvent) {
  if (event.key.toLowerCase() !== 'b' || event.altKey || event.shiftKey) return
  if (!(event.ctrlKey || event.metaKey)) return
  // Never steal the browser's bold shortcut from a field the visitor is typing in.
  if (isTypingTarget(event.target)) return
  event.preventDefault()
  collapsed.value = !collapsed.value
}

onMounted(() => window.addEventListener('keydown', onShortcut))
onBeforeUnmount(() => window.removeEventListener('keydown', onShortcut))
</script>

<template>
  <div class="min-h-dvh lg:flex">
    <!-- ── Desktop rail ───────────────────────────────────────────────── -->
    <aside
      id="app-sidebar"
      class="sticky top-0 z-30 hidden h-dvh shrink-0 flex-col overflow-hidden border-r border-white/8 bg-[var(--rail)] text-[var(--rail-ink)] transition-[width] duration-200 ease-out lg:flex"
      :class="collapsed ? 'w-[4.25rem]' : 'w-[15rem]'"
    >
      <div class="flex h-13 shrink-0 items-center border-b border-white/8" :class="collapsed ? 'justify-center px-0' : 'gap-3 px-5'">
        <RouterLink
          to="/home"
          class="flex min-w-0 items-center gap-3"
          :aria-label="collapsed ? 'StudentHub home' : undefined"
          :title="collapsed ? 'StudentHub' : undefined"
        >
          <BrandMark :size="28" class="text-[var(--rail-ink)]" />
          <span v-if="!collapsed" class="truncate text-[17px] font-semibold tracking-[-0.01em]">StudentHub</span>
        </RouterLink>
      </div>

      <nav class="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4" aria-label="Modules">
        <div v-for="(group, index) in navigation" :key="group.label" :class="index > 0 ? 'mt-6' : ''">
          <p
            v-if="!collapsed"
            class="mb-2.5 px-2.5 text-[length:var(--text-meta)] uppercase tracking-[0.12em] text-[var(--rail-dim)]"
          >
            {{ group.label }}
          </p>
          <div v-else-if="index > 0" class="mx-2.5 mb-3 h-px bg-white/8" aria-hidden="true"></div>

          <ul class="space-y-1">
            <li v-for="item in group.items" :key="item.to">
              <RouterLink
                v-if="item.ready"
                :to="item.to"
                class="relative flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.98]"
                :class="[
                  collapsed ? 'justify-center' : 'gap-3 px-2.5',
                  isActive(item)
                    ? 'bg-white/8 text-[var(--rail-ink)]'
                    : 'text-[var(--rail-dim)] hover:bg-white/5 hover:text-[var(--rail-ink)]',
                ]"
                :title="collapsed ? item.label : undefined"
                :aria-current="isActive(item) ? 'page' : undefined"
              >
                <span
                  v-if="isActive(item)"
                  class="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-[var(--accent)]"
                  aria-hidden="true"
                ></span>
                <UIcon
                  :name="item.icon"
                  class="size-4 shrink-0"
                  :class="isActive(item) ? 'text-[var(--accent)]' : 'text-current'"
                />
                <template v-if="!collapsed">
                  <span class="min-w-0 flex-1 truncate text-[15px] font-medium">{{ item.label }}</span>
                  <span
                    v-if="item.badge"
                    class="tnum grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-[var(--accent)] px-1.5 text-[length:var(--text-meta)] font-semibold leading-none text-[var(--on-accent)]"
                  >
                    {{ item.badge > 99 ? '99+' : item.badge }}
                  </span>
                </template>
                <span
                  v-else-if="item.badge"
                  class="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-[var(--accent)]"
                  aria-hidden="true"
                ></span>
              </RouterLink>

              <span
                v-else
                class="flex h-[var(--control-h)] cursor-not-allowed select-none items-center rounded-[var(--radius-control)] text-[var(--rail-dim)]/70"
                :class="collapsed ? 'justify-center' : 'gap-3 px-2.5'"
                :title="collapsed ? `${item.label} — coming soon` : 'Coming soon'"
                aria-disabled="true"
              >
                <UIcon :name="item.icon" class="size-4 shrink-0" />
                <template v-if="!collapsed">
                  <span class="min-w-0 flex-1 truncate text-[15px] font-medium">{{ item.label }}</span>
                  <span class="shrink-0 rounded-[var(--radius-xs)] border border-white/12 px-1.5 text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.08em]">
                    Soon
                  </span>
                </template>
              </span>
            </li>
          </ul>
        </div>
      </nav>

      <div class="shrink-0 border-t border-white/8 p-3">
        <button
          type="button"
          class="flex h-9 w-full items-center rounded-[var(--radius-control)] text-[var(--text-meta)] text-[var(--rail-dim)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-white/5 hover:text-[var(--rail-ink)] active:scale-[0.98]"
          :class="collapsed ? 'justify-center' : 'gap-3 px-2.5'"
          :aria-expanded="!collapsed"
          aria-controls="app-sidebar"
          :aria-keyshortcuts="shortcutKeys"
          :aria-label="collapsed ? 'Expand navigation' : 'Collapse navigation'"
          :title="collapsed ? `Expand navigation (${shortcutLabel})` : undefined"
          @click="collapsed = !collapsed"
        >
          <UIcon :name="collapsed ? 'i-lucide-panel-left-open' : 'i-lucide-panel-left-close'" class="size-4 shrink-0" />
          <template v-if="!collapsed">
            <span class="flex-1 truncate text-left">Collapse</span>
            <kbd class="shrink-0 rounded-[var(--radius-xs)] px-1.5 py-px font-sans text-[length:var(--text-meta)] leading-4 text-[var(--rail-ink)]/70">
              {{ shortcutLabel }}
            </kbd>
          </template>
        </button>
      </div>
    </aside>

    <!-- ── Mobile drawer ──────────────────────────────────────────────── -->
    <Transition name="drawer">
      <div v-if="drawerOpen" class="fixed inset-0 z-50 lg:hidden">
        <div class="absolute inset-0 bg-[var(--rail)]/55 backdrop-blur-[2px]" @click="drawerOpen = false"></div>

        <aside
          id="app-sidebar-mobile"
          class="absolute inset-y-0 left-0 flex w-[16rem] flex-col bg-[var(--rail)] text-[var(--rail-ink)] shadow-[var(--shadow-modal)]"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <div class="flex h-13 items-center justify-between gap-3 border-b border-white/8 px-5">
            <RouterLink to="/home" class="flex items-center gap-3" @click="drawerOpen = false">
              <BrandMark :size="28" class="text-[var(--rail-ink)]" />
              <span class="text-[17px] font-semibold tracking-[-0.01em]">StudentHub</span>
            </RouterLink>
            <button
              type="button"
              class="grid size-8 place-items-center rounded-[var(--radius-control)] text-[var(--rail-dim)] transition-colors hover:bg-white/5 hover:text-[var(--rail-ink)]"
              aria-label="Close navigation"
              @click="drawerOpen = false"
            >
              <UIcon name="i-lucide-x" class="size-4" />
            </button>
          </div>

          <nav class="flex-1 overflow-y-auto p-3" aria-label="Modules">
            <div v-for="(group, index) in navigation" :key="group.label" :class="index > 0 ? 'mt-6' : ''">
              <p class="mb-2.5 px-2.5 text-[length:var(--text-meta)] uppercase tracking-[0.12em] text-[var(--rail-dim)]">
                {{ group.label }}
              </p>
              <ul class="space-y-1">
                <li v-for="item in group.items" :key="item.to">
                  <RouterLink
                    v-if="item.ready"
                    :to="item.to"
                    class="flex h-[var(--control-h)] items-center gap-3 rounded-[var(--radius-control)] px-2.5 text-[15px] font-medium transition-[background-color,color] duration-[var(--dur-hover)] ease-[var(--ease-out)]"
                    :class="
                      isActive(item)
                        ? 'bg-white/8 text-[var(--rail-ink)]'
                        : 'text-[var(--rail-dim)] hover:bg-white/5 hover:text-[var(--rail-ink)]'
                    "
                    :aria-current="isActive(item) ? 'page' : undefined"
                    @click="drawerOpen = false"
                  >
                    <UIcon :name="item.icon" class="size-4 shrink-0" :class="isActive(item) ? 'text-[var(--accent)]' : ''" />
                    <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
                    <span
                      v-if="item.badge"
                      class="tnum grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-[var(--accent)] px-1.5 text-[length:var(--text-meta)] font-semibold leading-none text-[var(--on-accent)]"
                    >
                      {{ item.badge > 99 ? '99+' : item.badge }}
                    </span>
                  </RouterLink>
                  <span
                    v-else
                    class="flex h-[var(--control-h)] cursor-not-allowed items-center gap-3 rounded-[var(--radius-control)] px-2.5 text-[15px] font-medium text-[var(--rail-dim)]/70"
                    aria-disabled="true"
                  >
                    <UIcon :name="item.icon" class="size-4 shrink-0" />
                    <span class="flex-1">{{ item.label }}</span>
                    <span class="rounded-[var(--radius-xs)] border border-white/12 px-1.5 text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.08em]">Soon</span>
                  </span>
                </li>
              </ul>
            </div>
          </nav>

          <div class="border-t border-white/8 p-3">
            <button
              type="button"
              class="flex h-10 w-full items-center gap-3 rounded-[var(--radius-control)] px-2.5 text-[15px] font-medium text-[var(--rail-dim)] transition-colors hover:bg-white/5 hover:text-[var(--rail-ink)] sm:hidden"
              :aria-pressed="isDark"
              @click="toggleTheme"
            >
              <UIcon :name="isDark ? 'i-lucide-sun' : 'i-lucide-moon'" class="size-4" />
              {{ isDark ? 'Light theme' : 'Dark theme' }}
            </button>
            <button
              v-if="auth.isAuthenticated"
              type="button"
              class="flex h-10 w-full items-center gap-3 rounded-[var(--radius-control)] px-2.5 text-[15px] font-medium text-[var(--rail-dim)] transition-colors hover:bg-white/5 hover:text-[var(--rail-ink)]"
              @click="signOut"
            >
              <UIcon name="i-lucide-log-out" class="size-4" />
              Sign out
            </button>
            <RouterLink
              v-else
              to="/login"
              class="flex h-10 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] text-[15px] font-medium text-[var(--on-accent)]"
              @click="drawerOpen = false"
            >
              Sign in
            </RouterLink>
          </div>
        </aside>
      </div>
    </Transition>

    <!-- ── Content column ─────────────────────────────────────────────── -->
    <div class="flex min-w-0 flex-1 flex-col">
      <header class="sticky top-0 z-20 shrink-0 border-b border-[color:var(--line)] bg-[var(--panel-surface)]/92 backdrop-blur-md">
        <div class="flex h-13 items-center gap-2 px-3 sm:gap-4 sm:px-7">
          <button
            type="button"
            class="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-soft)] transition-colors hover:bg-[var(--canvas-sunk)] hover:text-[var(--ink)] lg:hidden"
            aria-label="Open navigation"
            :aria-expanded="drawerOpen"
            aria-controls="app-sidebar-mobile"
            @click="drawerOpen = true"
          >
            <UIcon name="i-lucide-menu" class="size-5" />
          </button>

          <RouterLink to="/home" class="flex min-w-0 items-center gap-2 lg:hidden" aria-label="StudentHub home">
            <BrandMark :size="24" class="text-[var(--accent)]" />
            <span class="hidden truncate text-[length:var(--text-body)] font-semibold tracking-[-0.01em] min-[370px]:inline">StudentHub</span>
          </RouterLink>

          <div class="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-2.5">
            <!-- On phones the theme lives in the menu drawer, to keep this bar to what is used daily. -->
            <div class="hidden sm:block"><ThemeToggle /></div>

            <template v-if="auth.isAuthenticated">
              <span class="mx-1 hidden h-4 w-px bg-[var(--rule)] sm:block" aria-hidden="true"></span>

              <ChatAssistant />
              <NotificationBell />

              <!-- Points chip: /users/me is the only source of the balance. -->
              <div class="relative">
                <button
                  type="button"
                  class="flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-[var(--text-body)] font-medium transition-colors hover:bg-[var(--canvas-sunk)] sm:gap-2 sm:px-2.5"
                  :aria-expanded="pointsOpen"
                  aria-controls="header-points"
                  aria-label="Points balance"
                  @click="pointsOpen = !pointsOpen"
                >
                  <UIcon name="i-lucide-coins" class="size-3.5 text-[var(--accent-ink)]" />
                  <span class="tnum">{{ me.points ?? '—' }}</span>
                </button>

                <Transition name="pop">
                  <div
                    v-if="pointsOpen"
                    id="header-points"
                    class="tone absolute right-0 top-full z-50 mt-2 w-64 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-menu)]"
                  >
                    <p class="text-[var(--text-meta)] font-semibold">Points</p>
                    <dl class="mt-3 space-y-2.5 text-[var(--text-body)]">
                      <div class="flex items-baseline justify-between gap-4">
                        <dt class="text-[var(--ink-11)]">Upload a resource</dt>
                        <dd class="tnum text-[var(--accent-ink)]">+2</dd>
                      </div>
                      <div class="flex items-baseline justify-between gap-4">
                        <dt class="text-[var(--ink-11)]">Download one you have not unlocked</dt>
                        <dd class="tnum">−1</dd>
                      </div>
                      <div class="flex items-baseline justify-between gap-4">
                        <dt class="text-[var(--ink-11)]">Your uploads and admin downloads</dt>
                        <dd>Free</dd>
                      </div>
                    </dl>
                    <p class="mt-3 border-t border-[color:var(--line)] pt-3 text-[var(--text-meta)] leading-snug text-[var(--ink-10)]">
                      New accounts start with 3. Uploading is the way to earn.
                    </p>
                    <button
                      type="button"
                      class="mt-3 text-[var(--text-meta)] font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]"
                      @click="goProfile"
                    >
                      Open your profile
                    </button>
                  </div>
                </Transition>
              </div>

              <RouterLink
                to="/profile"
                class="flex h-[var(--control-h-compact)] items-center gap-2 rounded-[var(--radius-control)] px-1 text-[var(--text-body)] font-medium transition-colors hover:bg-[var(--canvas-sunk)] sm:pr-2.5"
                :class="route.path.startsWith('/profile') ? 'bg-[var(--canvas-sunk)]' : ''"
                :aria-current="route.path.startsWith('/profile') ? 'page' : undefined"
              >
                <UserAvatar :name="initialsSource" :avatar-url="profile?.avatarUrl" :size="22" tone="ink" />
                <span class="hidden sm:inline">{{ profile?.fullName?.split(' ')[0] ?? 'Profile' }}</span>
              </RouterLink>

              <button
                type="button"
                class="hidden h-[var(--control-h-compact)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-2.5 text-[var(--text-body)] font-medium text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97] sm:flex"
                @click="signOut"
              >
                <UIcon name="i-lucide-log-out" class="size-3.5 text-[var(--ink-10)]" />
                Sign out
              </button>
            </template>

            <RouterLink
              v-else
              to="/login"
              class="flex h-[var(--control-h-compact)] items-center rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[var(--text-body)] font-medium text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
            >
              Sign in
            </RouterLink>
          </div>
        </div>
      </header>

      <main id="main-content" class="flex w-full flex-1 flex-col px-4 py-8 sm:px-7 lg:py-10">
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

.pop-enter-active,
.pop-leave-active {
  transition:
    opacity var(--dur-hover) var(--ease-out),
    transform var(--dur-hover) var(--ease-out);
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: scale(0.97) translateY(-2px);
}
</style>
