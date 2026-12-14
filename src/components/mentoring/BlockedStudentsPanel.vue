<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useToast } from '@nuxt/ui/composables/useToast'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { ApiError } from '@/lib/http'
import { mentoringApi, type MentoringBlock } from '@/lib/mentoring-api'
import { formatCampusInstant } from '@/lib/mentoring-time'

/**
 * The students you have blocked. Blocking only exists in mentoring, so this is
 * the one place a block can be undone. Reports are not repeated here: every
 * mentoring report is already in the reports list, behind its Mentoring filter.
 */
const toast = useToast()

const blocks = ref<MentoringBlock[]>([])
const loading = ref(true)
const failed = ref(false)
const busyId = ref<string | null>(null)

async function load() {
  loading.value = true
  failed.value = false
  try {
    blocks.value = await mentoringApi.blocks()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)

async function unblock(block: MentoringBlock) {
  if (busyId.value) return
  busyId.value = block.blockedUser.id
  try {
    await mentoringApi.unblock(block.blockedUser.id)
    blocks.value = blocks.value.filter((row) => row.id !== block.id)
    toast.add({
      title: `${block.blockedUser.fullName} is unblocked`,
      description: 'They can request you again, and both of you appear in each other’s discovery.',
      color: 'primary',
      icon: 'i-lucide-unlock',
    })
  } catch (error) {
    toast.add({
      title: 'Could not unblock',
      description: error instanceof ApiError ? error.message : 'Try again in a moment.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <div>
    <div v-if="loading" class="space-y-3" aria-busy="true" aria-live="polite">
      <SkeletonBlock :replies="2" />
    </div>

    <ErrorState v-else-if="failed" title="Your blocked students could not be loaded" message="Try again in a moment." @retry="load" />

    <template v-else>
      <div class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-card)]">
        <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">How blocking works</h2>
        <p class="mt-1.5 max-w-[68ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          Blocking is one way. It hides both of you from each other in mentoring discovery and cancels any open request between you.
          To report a problem in a program, open the space and use its report button; the report then appears under Reports.
        </p>
      </div>

      <EmptyState
        v-if="!blocks.length"
        class="mt-5"
        icon="i-lucide-user-check"
        title="No one is blocked"
        description="Students you block from mentoring appear here, and you can unblock them at any time."
      />

      <ul v-else class="mt-5 divide-y divide-[color:var(--line)] rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
        <li v-for="block in blocks" :key="block.id" class="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div class="flex min-w-0 items-center gap-3">
            <UserAvatar :name="block.blockedUser.fullName" :avatar-url="block.blockedUser.avatarUrl" :size="32" tone="ink" />
            <div class="min-w-0">
              <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ block.blockedUser.fullName }}</p>
              <p class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                Blocked <RelativeTime :value="block.createdAt" mode="relative" /><span class="sr-only"> on {{ formatCampusInstant(block.createdAt) }}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] active:scale-[0.97] disabled:opacity-60"
            :disabled="busyId === block.blockedUser.id"
            @click="unblock(block)"
          >
            <UIcon :name="busyId === block.blockedUser.id ? 'i-lucide-loader-circle' : 'i-lucide-unlock'" class="size-3.5" :class="busyId === block.blockedUser.id ? 'animate-spin' : ''" />
            Unblock
          </button>
        </li>
      </ul>
    </template>
  </div>
</template>
