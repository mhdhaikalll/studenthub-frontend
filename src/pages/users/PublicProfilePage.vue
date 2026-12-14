<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import TagList from '@/components/common/TagList.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { ApiError } from '@/lib/http'
import type { PublicProfile } from '@/lib/types'
import { usersApi } from '@/lib/users-api'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()

const profile = ref<PublicProfile | null>(null)
const loading = ref(true)
const notFound = ref(false)
const failed = ref(false)
const mentorProfile = ref(false)

const userId = computed(() => String(route.params.id ?? ''))

async function load() {
  loading.value = true
  notFound.value = false
  failed.value = false
  profile.value = null
  mentorProfile.value = false

  try {
    const data = await usersApi.publicProfile(userId.value)
    profile.value = data
  } catch (error) {
    // 400 (bad UUID) and 404 are deliberately indistinguishable to the visitor.
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      notFound.value = true
    } else {
      failed.value = true
    }
    loading.value = false
    return
  }

  // Owner with their own id in the URL belongs on the private view.
  try {
    if (auth.isAuthenticated && !me.profile) await me.load()
    if (me.profile?.id === userId.value) {
      await router.replace('/profile')
      return
    }
  } catch {
    /* the owner check is best-effort; a failure must not break the public view */
  }

  try {
    mentorProfile.value = await usersApi.hasMentorProfile(userId.value)
  } catch {
    mentorProfile.value = false
  }

  loading.value = false
}

onMounted(() => void load())

watch(userId, () => void load())

const bioParagraphs = computed(() => {
  const raw = profile.value?.bio ?? ''
  return raw.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean)
})

const hasInterests = computed(() => (profile.value?.interest.length ?? 0) > 0)

interface ActivityLink {
  label: string
  description: string
  to: { path: string; query?: Record<string, string> }
  icon: string
}

const activity = computed<ActivityLink[]>(() => {
  if (!profile.value) return []
  const links: ActivityLink[] = [
    {
      label: 'Discussions',
      description: 'Threads this student started',
      to: { path: '/discussions', query: { author: profile.value.id } },
      icon: 'i-lucide-messages-square',
    },
    {
      label: 'Resources',
      description: 'Notes and past papers they shared',
      to: { path: '/resources', query: { uploader: profile.value.id } },
      icon: 'i-lucide-files',
    },
  ]
  if (mentorProfile.value) {
    links.push({
      label: 'Mentoring',
      description: 'View their mentoring profile',
      to: { path: `/mentors/${profile.value.id}` },
      icon: 'i-lucide-users-round',
    })
  }
  return links
})
</script>

<template>
  <div class="mx-auto max-w-[58rem]">
    <div v-if="loading" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>


    <div v-else-if="notFound" class="py-11">
      <EmptyState
        icon="i-lucide-user-x"
        title="This profile is not available"
        description="The link may be wrong, or the account may no longer exist."
        action-label="Back to home"
        @action="router.push('/home')"
      />
    </div>

    <ErrorState
      v-else-if="failed"
      title="This profile could not be loaded"
      message="Try again in a moment."
      @retry="load"
    />

    <article v-else-if="profile">
      <header class="border-b border-[var(--rule)] pb-8">
        <div class="flex items-start gap-5">
          <UserAvatar :name="profile.fullName" :avatar-url="profile.avatarUrl" :size="64" />

          <div class="min-w-0">
            <h1 class="text-[1.72rem] font-semibold leading-[1.15] tracking-[-0.022em]">{{ profile.fullName }}</h1>
            <p class="mt-2.5 text-[17px] text-[var(--ink-soft)] font-medium">
              {{ profile.program }} · Year {{ profile.yearOfStudy }}
            </p>

            <dl class="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[15px] text-[var(--ink-faint)] font-medium">
              <div class="flex items-center gap-2.5">
                <dt class="sr-only">Student ID</dt>
                <UIcon name="i-lucide-hash" class="size-3.5" />
                <dd class="tnum font-medium text-[var(--ink-soft)]">{{ profile.studentId }}</dd>
              </div>
              <div class="flex items-center gap-2.5">
                <dt class="sr-only">Member since</dt>
                <UIcon name="i-lucide-calendar" class="size-3.5" />
                <dd>Joined <RelativeTime :value="profile.createdAt" mode="month" /></dd>
              </div>
            </dl>
          </div>
        </div>
      </header>

      <div class="grid gap-x-13 gap-y-9 pt-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div class="space-y-9">
          <section aria-labelledby="bio-heading">
            <h2 id="bio-heading" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
              About
            </h2>
            <div v-if="bioParagraphs.length" class="mt-4 space-y-3.5">
              <p
                v-for="(paragraph, index) in bioParagraphs"
                :key="index"
                class="max-w-[64ch] whitespace-pre-line text-[18px] leading-[1.65] text-[var(--ink)]"
              >
                {{ paragraph }}
              </p>
            </div>
            <p v-else class="mt-4 text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">No bio written yet.</p>
          </section>

          <section v-if="hasInterests" aria-labelledby="interests-heading">
            <h2 id="interests-heading" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
              Interests
            </h2>
            <div class="mt-4">
              <TagList :tags="profile.interest" prefix="#" size="md" />
            </div>
          </section>
        </div>

        <aside class="lg:border-l lg:border-[var(--rule)] lg:pl-9">
          <h2 class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Activity</h2>

          <nav class="mt-3.5 flex flex-col" aria-label="This student's public activity">
            <RouterLink
              v-for="item in activity"
              :key="item.label"
              :to="item.to"
              class="group flex items-start gap-4 border-b border-[var(--rule)] py-4 transition-colors hover:bg-[var(--canvas-sunk)]/60"
            >
              <UIcon :name="item.icon" class="mt-1.5 size-4 shrink-0 text-[var(--ink-faint)] transition-colors group-hover:text-[var(--accent-ink)]" />
              <span class="min-w-0 flex-1">
                <span class="block text-[15px] font-medium">{{ item.label }}</span>
                <span class="mt-1.5 block text-[15px] leading-snug text-[var(--ink-faint)] font-medium">{{ item.description }}</span>
              </span>
              <UIcon name="i-lucide-arrow-up-right" class="mt-2 size-3.5 shrink-0 text-[var(--ink-faint)]" />
            </RouterLink>
          </nav>

          <p class="mt-5 text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
            Users cannot be reported. Report the specific discussion, resource or mentoring space instead.
          </p>
        </aside>
      </div>
    </article>
  </div>
</template>
