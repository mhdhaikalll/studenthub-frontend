<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError } from '@/lib/http'
import { useAuthStore } from '@/stores/auth'
import { useMeStore } from '@/stores/me'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import TagList from '@/components/common/TagList.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'

const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()

const notFound = ref(false)
const failed = ref(false)
const pointsOpen = ref(false)

const profile = computed(() => me.profile)

async function load(force = false) {
  failed.value = false
  notFound.value = false
  try {
    await me.load(force)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound.value = true
      me.reset()
      auth.logout()
      return
    }
    failed.value = true
  }
}

onMounted(() => void load())

const bioParagraphs = computed(() => {
  const raw = profile.value?.bio ?? ''
  return raw.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean)
})

const hasInterests = computed(() => (profile.value?.interest.length ?? 0) > 0)

function signOut() {
  me.reset()
  auth.logout()
  void router.replace('/login')
}
</script>

<template>
  <div class="mx-auto max-w-[64rem]">
    <!-- Loading -->
    <div v-if="me.loading && !profile" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>


    <!-- Deleted account behind a live token -->
    <div v-else-if="notFound" class="mx-auto max-w-[34rem] py-17 text-center">
      <span class="mx-auto grid size-11 place-items-center rounded-full border border-[var(--rule)] bg-[var(--canvas-sunk)]">
        <UIcon name="i-lucide-user-x" class="size-5 text-[var(--ink-soft)]" />
      </span>
      <h1 class="mt-6 text-[1.15rem] font-semibold tracking-[-0.015em]">Account not found</h1>
      <p class="mt-3 text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
        This session points at an account that no longer exists. You have been signed out.
      </p>
      <button
        type="button"
        class="mt-6 inline-flex h-10 items-center gap-3 rounded-[6px] bg-[var(--accent)] px-5 text-[17px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)]"
        @click="router.replace('/login')"
      >
        Go to sign in
      </button>
    </div>

    <!-- Server failure -->
    <ErrorState
      v-else-if="failed"
      title="Your profile could not be loaded"
      message="Nothing was changed. Try again."
      @retry="load(true)"
    />

    <template v-else-if="profile">
      <!-- The tab row owns the section boundary; the header ends on the bio block. -->
      <header class="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div class="flex items-start gap-5">
          <UserAvatar :name="profile.fullName" :avatar-url="profile.avatarUrl" :size="64" />

          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-3">
              <h1 class="text-[1.72rem] font-semibold leading-[1.15] tracking-[-0.022em]">{{ profile.fullName }}</h1>
              <span
                v-if="profile.role === 'ADMIN'"
                class="inline-flex h-5 items-center rounded-[4px] bg-[var(--ink)] px-2.5 text-[15px] font-semibold uppercase tracking-[0.1em] text-[var(--canvas)]"
              >
                Admin
              </span>
            </div>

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

        <RouterLink
          to="/profile/edit"
          class="inline-flex h-10 shrink-0 items-center gap-3 self-start rounded-[6px] border border-[var(--rule)] bg-[var(--canvas)] px-5 text-[17px] font-medium transition-colors hover:border-[var(--ink-faint)]"
        >
          <UIcon name="i-lucide-pen-line" class="size-3.5" />
          Edit profile
        </RouterLink>
      </header>

      <div class="grid gap-x-13 gap-y-10 pt-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div class="space-y-10">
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
            <p v-else class="mt-4 max-w-[52ch] text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
              No bio yet.
              <RouterLink to="/profile/edit" class="font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]">
                Add a short one
              </RouterLink>
              so classmates know what you study.
            </p>
          </section>

          <section aria-labelledby="interests-heading">
            <div class="flex flex-wrap items-baseline justify-between gap-3">
              <h2 id="interests-heading" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
                Interests
              </h2>
              <RouterLink
                v-if="hasInterests"
                to="/profile/edit"
                class="text-[15px] font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]"
              >
                Change
              </RouterLink>
            </div>

            <div v-if="hasInterests" class="mt-4">
              <TagList :tags="profile.interest" numbered prefix="#" size="md" />
              <p class="mt-4 max-w-[54ch] text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
                Interests order your feeds first, and the first tag counts most. The order above is the order the
                ranking uses — it is never re-sorted.
              </p>
            </div>

            <div v-else class="mt-4 rounded-[10px] border border-dashed border-[var(--panel-line)] px-6 py-7">
              <p class="text-[17px] font-medium">Add a bio and interests so your feeds improve</p>
              <p class="mt-2.5 max-w-[52ch] text-[15px] leading-[1.6] text-[var(--ink-soft)] font-medium">
                Discussions, resources and workspaces are ranked against these tags. Without them the lists fall back
                to newest.
              </p>
              <RouterLink
                to="/profile/edit"
                class="mt-5 inline-flex h-9 items-center gap-2.5 rounded-[6px] bg-[var(--accent)] px-4.5 text-[15px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)]"
              >
                Add interests
                <UIcon name="i-lucide-arrow-right" class="size-3.5" />
              </RouterLink>
            </div>
          </section>
        </div>

        <aside class="space-y-7 lg:border-l lg:border-[var(--rule)] lg:pl-9">
          <section aria-labelledby="points-heading">
            <h2 id="points-heading" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
              Points
            </h2>

            <button
              type="button"
              class="mt-3.5 flex w-full items-center justify-between gap-4 rounded-[8px] border border-[var(--rule)] bg-[var(--canvas)] px-4.5 py-4 text-left transition-colors hover:border-[var(--ink-faint)]"
              :aria-expanded="pointsOpen"
              aria-controls="points-explainer"
              @click="pointsOpen = !pointsOpen"
            >
              <span class="flex items-center gap-3.5">
                <span class="grid size-8 place-items-center rounded-full bg-[var(--accent-wash)]">
                  <UIcon name="i-lucide-coins" class="size-4 text-[var(--accent-ink)]" />
                </span>
                <span>
                  <span class="block text-[15px] font-medium">Balance</span>
                  <span class="block text-[15px] text-[var(--ink-faint)] font-medium">How sharing works</span>
                </span>
              </span>
              <span class="tnum text-[1.3rem] font-semibold leading-none tracking-[-0.02em]">{{ profile.points }}</span>
            </button>

            <div v-show="pointsOpen" id="points-explainer" class="mt-3 rounded-[8px] bg-[var(--canvas-sunk)] px-4.5 py-4">
              <dl class="space-y-2.5 text-[15px] font-medium">
                <div class="flex items-baseline justify-between gap-4">
                  <dt class="text-[var(--ink-soft)]">Upload a resource</dt>
                  <dd class="tnum font-medium text-[var(--accent-ink)]">+2</dd>
                </div>
                <div class="flex items-baseline justify-between gap-4">
                  <dt class="text-[var(--ink-soft)]">Download one you have not unlocked</dt>
                  <dd class="tnum font-medium">−1</dd>
                </div>
                <div class="flex items-baseline justify-between gap-4">
                  <dt class="text-[var(--ink-soft)]">Your own uploads, and admins</dt>
                  <dd class="font-medium">Free</dd>
                </div>
                <div class="flex items-baseline justify-between gap-4">
                  <dt class="text-[var(--ink-soft)]">New accounts start at</dt>
                  <dd class="tnum font-medium">3</dd>
                </div>
              </dl>
            </div>
          </section>

          <section aria-labelledby="account-heading">
            <h2 id="account-heading" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
              Account
            </h2>

            <dl class="mt-3.5 divide-y divide-[var(--rule)] border-y border-[var(--rule)] text-[15px] font-medium">
              <div class="flex items-center justify-between gap-4 py-3.5">
                <dt class="text-[var(--ink-soft)]">Email</dt>
                <dd class="min-w-0 break-all text-right font-medium">{{ profile.email }}</dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-3.5">
                <dt class="text-[var(--ink-soft)]">Verification</dt>
                <dd class="flex items-center gap-2.5 font-medium">
                  <span
                    class="size-1.5 rounded-full"
                    :class="profile.isEmailVerified ? 'bg-[var(--accent)]' : 'bg-[var(--signal)]'"
                    aria-hidden="true"
                  ></span>
                  {{ profile.isEmailVerified ? 'Verified' : 'Not verified' }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-3.5">
                <dt class="text-[var(--ink-soft)]">Role</dt>
                <dd class="font-medium">{{ profile.role === 'ADMIN' ? 'Administrator' : 'Student' }}</dd>
              </div>
            </dl>

            <p class="mt-4 text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
              Student ID, email and role are not editable here. Contact an admin to change them.
            </p>

            <button
              type="button"
              class="mt-5 inline-flex items-center gap-2.5 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--signal)]"
              @click="signOut"
            >
              <UIcon name="i-lucide-log-out" class="size-3.5" />
              Sign out
            </button>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>
