<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandMark from '@/components/common/BrandMark.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'

/**
 * The admin console's own rail. It is not the student rail with a badge: the
 * console is a separate working surface with its own navigation and its own
 * accent on the active desk. Below the desks the campus section lists the
 * student surfaces themselves, so an administrator can step into exactly the
 * page they need to check instead of landing on the site root and hunting for
 * it. Counts come from the data each page already fetched, passed by the layout.
 */
const props = withDefaults(
  defineProps<{
    counts?: Partial<Record<string, number>>
    mobile?: boolean
  }>(),
  { counts: () => ({}), mobile: false },
)

const emit = defineEmits<{ navigate: [] }>()

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()

const DESKS = [
  { label: 'Overview', to: '/admin', icon: 'i-lucide-layout-dashboard' },
  { label: 'System', to: '/admin/system', icon: 'i-lucide-server' },
  { label: 'Users', to: '/admin/users', icon: 'i-lucide-users' },
  { label: 'Discussions', to: '/admin/discussions', icon: 'i-lucide-messages-square' },
  { label: 'Resources', to: '/admin/resources', icon: 'i-lucide-library' },
  { label: 'Mentors', to: '/admin/mentors', icon: 'i-lucide-heart-handshake' },
  { label: 'Groups', to: '/admin/workspaces', icon: 'i-lucide-users-round' },
  { label: 'Reports', to: '/admin/reports', icon: 'i-lucide-inbox' },
] as const

/**
 * The student surfaces, in the student rail's own order. These open the real
 * pages as the signed-in administrator, which is exactly what a student sees
 * minus anything private to another person. A module that has not shipped is
 * listed but inert, so the list stays an honest map of the app.
 *
 * Home is left out on purpose: an administrator landing on `/` or `/home` is
 * redirected to the console, so a Home entry here would be a link that goes
 * nowhere.
 */
const CAMPUS: { label: string; to: string; icon: string; ready: boolean }[] = [
  { label: 'Discuss', to: '/discussions', icon: 'i-lucide-messages', ready: true },
  { label: 'Library', to: '/resources', icon: 'i-lucide-library', ready: true },
  { label: 'Mentors', to: '/mentors', icon: 'i-lucide-graduation-cap', ready: true },
  { label: 'Groups', to: '/workspaces', icon: 'i-lucide-users', ready: true },
  { label: 'Planner', to: '/planner', icon: 'i-lucide-calendar-check', ready: true },
  { label: 'Mentoring space', to: '/mentoring', icon: 'i-lucide-message-circle-heart', ready: true },
  { label: 'Saved', to: '/saved', icon: 'i-lucide-bookmark', ready: true },
  { label: 'Profile', to: '/profile', icon: 'i-lucide-user-round', ready: true },
]

const name = computed(() => me.profile?.fullName ?? auth.user?.fullName ?? 'Administrator')

const onAdmin = computed(() => route.path === '/admin' || route.path.startsWith('/admin/'))

const current = computed(() => {
  const exact = DESKS.find((desk) => desk.to === route.path)
  if (exact) return exact.to
  // `/admin` is a prefix of every other desk, so the longest match wins.
  const nested = [...DESKS]
    .filter((desk) => desk.to !== '/admin' && route.path.startsWith(`${desk.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0]
  return nested?.to ?? '/admin'
})

/** The campus entry that matches the current student page, if any. */
const currentCampus = computed(() => {
  if (onAdmin.value) return null
  return (
    CAMPUS.filter((item) => item.ready && (route.path === item.to || (item.to !== '/' && route.path.startsWith(`${item.to}/`))))
      .sort((a, b) => b.to.length - a.to.length)[0]?.to ?? null
  )
})

function backToConsole() {
  emit('navigate')
  if (route.path !== '/admin') void router.push('/admin')
}

function signOut() {
  emit('navigate')
  me.reset()
  auth.logout()
  void router.replace('/login')
}

function badgeCount(to: string): number | undefined {
  const value = props.counts?.[to]
  return typeof value === 'number' && value > 0 ? value : undefined
}
</script>

<template>
  <div class="flex h-full flex-col bg-[var(--rail)] text-[var(--rail-ink)]">
    <div class="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-white/8 px-4">
      <RouterLink to="/admin" class="flex min-w-0 items-center gap-3" @click="emit('navigate')">
        <BrandMark :size="28" class="text-[var(--rail-ink)]" />
        <span class="min-w-0">
          <span class="block truncate text-[17px] leading-tight tracking-[-0.01em]">StudentHub</span>
          <span class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--rail-dim)]">Admin console</span>
        </span>
      </RouterLink>
      <button
        v-if="mobile"
        type="button"
        class="grid size-8 place-items-center rounded-[var(--radius-control)] text-[var(--rail-dim)] transition-colors hover:bg-white/5 hover:text-[var(--rail-ink)]"
        aria-label="Close navigation"
        @click="emit('navigate')"
      >
        <UIcon name="i-lucide-x" class="size-4" />
      </button>
    </div>

    <nav class="flex-1 overflow-y-auto px-3 py-4" aria-label="Admin desks">
      <p class="mb-2.5 px-3.5 text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.14em] text-[var(--rail-dim)]">
        Desks
      </p>
      <ul class="space-y-1">
        <li v-for="desk in DESKS" :key="desk.to">
          <RouterLink
            :to="desk.to"
            class="relative flex h-9 items-center gap-3 rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.98]"
            :class="
              current === desk.to
                ? 'bg-white/10 text-[var(--rail-ink)]'
                : 'text-[var(--rail-dim)] hover:bg-white/5 hover:text-[var(--rail-ink)]'
            "
            :aria-current="current === desk.to ? 'page' : undefined"
            @click="emit('navigate')"
          >
            <span
              v-if="current === desk.to"
              class="absolute inset-y-2 left-0 w-0.5 rounded-full bg-[var(--accent)]"
              aria-hidden="true"
            />
            <UIcon
              :name="desk.icon"
              class="size-4 shrink-0"
              :class="current === desk.to ? 'text-[var(--accent)]' : ''"
            />
            <span class="min-w-0 flex-1 truncate">{{ desk.label }}</span>
            <span
              v-if="badgeCount(desk.to)"
              class="tnum grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[length:var(--text-meta)] leading-none"
              :class="
                desk.to === '/admin/reports' || desk.to === '/admin/system'
                  ? 'bg-[var(--signal)] text-[var(--rail-ink)]'
                  : 'bg-white/12 text-[var(--rail-ink)]'
              "
            >
              {{ badgeCount(desk.to)! > 99 ? '99+' : badgeCount(desk.to) }}
            </span>
          </RouterLink>
        </li>
      </ul>

      <div class="mb-2.5 mt-6 flex items-center justify-between gap-2 px-3.5">
        <p class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.14em] text-[var(--rail-dim)]">
          Campus
        </p>
        <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--rail-dim)]/80">as you</span>
      </div>
      <ul class="space-y-1">
        <li v-for="item in CAMPUS" :key="item.to">
          <RouterLink
            v-if="item.ready"
            :to="item.to"
            class="relative flex h-9 items-center gap-3 rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.98]"
            :class="
              currentCampus === item.to
                ? 'bg-white/10 text-[var(--rail-ink)]'
                : 'text-[var(--rail-dim)] hover:bg-white/5 hover:text-[var(--rail-ink)]'
            "
            :aria-current="currentCampus === item.to ? 'page' : undefined"
            @click="emit('navigate')"
          >
            <span
              v-if="currentCampus === item.to"
              class="absolute inset-y-2 left-0 w-0.5 rounded-full bg-[var(--accent)]"
              aria-hidden="true"
            />
            <UIcon
              :name="item.icon"
              class="size-4 shrink-0"
              :class="currentCampus === item.to ? 'text-[var(--accent)]' : ''"
            />
            <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
          </RouterLink>
          <span
            v-else
            class="flex h-9 cursor-not-allowed items-center gap-3 rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--rail-dim)]/50"
            aria-disabled="true"
          >
            <UIcon :name="item.icon" class="size-4 shrink-0" />
            <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
            <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)]">Soon</span>
          </span>
        </li>
      </ul>

      <button
        type="button"
        class="mt-3 flex h-9 w-full items-center gap-3 rounded-[var(--radius-control)] border border-white/10 px-3 text-left text-[length:var(--text-body)] text-[var(--rail-dim)] transition-[background-color,border-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:border-white/20 hover:bg-white/5 hover:text-[var(--rail-ink)] active:scale-[0.98]"
        @click="backToConsole()"
      >
        <UIcon name="i-lucide-shield-check" class="size-4 shrink-0" />
        <span class="min-w-0 flex-1 truncate">Back to console</span>
      </button>
    </nav>

    <div class="shrink-0 border-t border-white/8 p-3">
      <div class="flex items-center gap-2.5 rounded-[var(--radius-control)] px-2 py-1.5">
        <UserAvatar :name="name" :avatar-url="me.profile?.avatarUrl" :size="28" tone="ink" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--rail-ink)]">{{ name }}</p>
          <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--rail-dim)]">Administrator</p>
        </div>
      </div>
      <button
        type="button"
        class="mt-1 flex h-9 w-full items-center gap-3 rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--rail-dim)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-white/5 hover:text-[var(--rail-ink)] active:scale-[0.98]"
        @click="signOut"
      >
        <UIcon name="i-lucide-log-out" class="size-4 shrink-0" />
        <span class="flex-1 truncate text-left">Sign out</span>
      </button>
    </div>
  </div>
</template>
