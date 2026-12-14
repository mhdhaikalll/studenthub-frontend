<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useAdminCounts } from '@/composables/useAdminCounts'
import { useItemReveal } from '@/composables/useMotion'
import AdminConfirmDialog from '@/components/admin/AdminConfirmDialog.vue'
import AdminFilters from '@/components/admin/AdminFilters.vue'
import AdminHeader from '@/components/admin/AdminHeader.vue'
import AdminPager from '@/components/admin/AdminPager.vue'
import AdminStatusChip from '@/components/admin/AdminStatusChip.vue'
import AdminTable from '@/components/admin/AdminTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { adminActionMessage, adminApi, type AdminMentor, type PageMeta } from '@/lib/admin-api'
import { ApiError } from '@/lib/http'
import { LEVEL_LABEL } from '@/lib/mentoring-status'

/**
 * 13-admin.md §Page 4 — mentor activation. Deactivating removes the mentor from
 * discovery and blocks new requests while keeping their history; reactivating
 * does not restore deleted capacity or reopen old requests. The id travels in
 * the body, not the path.
 */
const PAGE = 20

const items = ref<AdminMentor[]>([])

/** Ledger rows settle in once per page; the desk badges never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => item.id).join('|'))
reveal.follow(() => items.value)
const meta = ref<PageMeta | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')

const filters = reactive<{ active: 'true' | 'false' | ''; page: number }>({ active: '', page: 1 })

const activeOptions = [
  { value: '', label: 'All mentors' },
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Paused' },
] as const

useAdminCounts('/admin/mentors', () => meta.value?.total)

const hasFilters = computed(() => filters.active !== '')

async function load() {
  if (!items.value.length) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    const page = await adminApi.mentors({
      isActive: filters.active === '' ? undefined : filters.active === 'true',
      page: filters.page,
      limit: PAGE,
    })
    items.value = page.data
    meta.value = page.meta
  } catch (error) {
    failed.value = true
    items.value = []
    meta.value = null
    failureMessage.value =
      error instanceof ApiError && error.status === 429
        ? 'Too many requests. Wait a moment and try again.'
        : error instanceof ApiError && error.status === 0
          ? error.message
          : 'The mentor list could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function goToPage(page: number) {
  filters.page = page
  void load()
}

function reset() {
  filters.active = ''
  filters.page = 1
  void load()
}

// ── Activation ──────────────────────────────────────────────────────────────
const target = ref<AdminMentor | null>(null)
const dialogOpen = ref(false)
const nextActive = ref(true)
const pending = ref(false)
const error = ref('')

function askToggle(mentor: AdminMentor) {
  target.value = mentor
  nextActive.value = !mentor.isActive
  error.value = ''
  dialogOpen.value = true
}

const consequence = computed(() =>
  nextActive.value
    ? 'Their profile returns to discovery and they can take new requests again. Capacity that was removed and requests that were closed stay as they were.'
    : 'Their profile leaves discovery and no new requests can be sent. Existing mentoring spaces, sessions and history stay readable. This is the same effect as ACTIONED on a mentoring report.',
)

async function confirmToggle() {
  const mentor = target.value
  if (!mentor || pending.value) return
  pending.value = true
  error.value = ''
  try {
    await adminApi.setMentorActive(mentor.userId, nextActive.value)
    dialogOpen.value = false
    await load()
  } catch (caught) {
    error.value = adminActionMessage(caught, 'The mentor could not be changed.')
  } finally {
    pending.value = false
  }
}

function rating(mentor: AdminMentor): string {
  if (!mentor.ratingCount || mentor.ratingAvg === null) return '—'
  return mentor.ratingAvg.toFixed(1)
}

onMounted(load)


const headCell =
  'sticky top-0 z-10 whitespace-nowrap bg-[var(--surface-top)] px-3 py-2.5 text-left text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] text-[var(--ink-10)] first:pl-4 last:pr-4'
const cell = 'px-3 py-3 align-middle text-[length:var(--text-body)] leading-[var(--leading-body)] first:pl-4 last:pr-4'
const quietButton =
  'inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)] active:scale-[0.97]'
</script>

<template>
  <div class="w-full">
    <AdminHeader
      title="Mentors"
      summary="Activate or pause a mentor profile. Pausing removes them from discovery, never their record."
    >
      <template #actions>
        <AdminStatusChip
          v-if="meta"
          tone="neutral"
          :label="`${meta.total} ${meta.total === 1 ? 'profile' : 'profiles'}`"
          icon="i-lucide-heart-handshake"
        />
      </template>
    </AdminHeader>

    <div class="space-y-4 pt-4">
      <AdminFilters
        :search="''"
        :hide-search="true"
        search-placeholder=""
        search-label="Mentors"
      >
        <template #selects>
          <div role="group" aria-label="Filter mentors" class="flex items-center rounded-full bg-[var(--ink-3)] p-1">
            <button
              v-for="option in activeOptions"
              :key="option.value"
              type="button"
              class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                filters.active === option.value
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="filters.active === option.value"
              @click="filters.active = option.value; filters.page = 1; load()"
            >
              {{ option.label }}
            </button>
          </div>
        </template>
        <template #trailing>
          <button v-if="hasFilters" :class="quietButton" @click="reset">
            <UIcon name="i-lucide-x" class="size-3.5" />
            Clear
          </button>
        </template>
      </AdminFilters>

      <ErrorState v-if="failed" title="The mentor list could not be loaded" :message="failureMessage" @retry="load" />

      <template v-else>
        <div :class="refreshing ? 'opacity-60' : ''" class="transition-opacity duration-200">
          <AdminTable label="Mentors" :loading="loading" :empty="!loading && !items.length">
            <template #head>
              <thead class="border-b border-[color:var(--line)]">
                <tr>
                  <th :class="headCell">Mentor</th>
                  <th :class="headCell">Expertise</th>
                  <th :class="headCell">Level</th>
                  <th :class="headCell">Status</th>
                  <th :class="[headCell, 'text-right']">Rating</th>
                  <th :class="[headCell, 'text-right']">Sessions</th>
                  <th :class="[headCell, 'text-right']">Mentees</th>
                  <th :class="[headCell, 'text-right']"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
            </template>

            <tr
              v-for="mentor in items"
              :key="mentor.userId"
              :ref="reveal.row"
              class="border-t border-[color:var(--line)] transition-colors duration-[var(--dur-hover)] hover:bg-[var(--ink-2)]"
            >
              <td :class="cell">
                <div class="flex min-w-0 items-center gap-3">
                  <UserAvatar :name="mentor.user.fullName" :size="30" tone="ink" />
                  <div class="min-w-0">
                    <p class="truncate text-[var(--ink-12)]">{{ mentor.user.fullName }}</p>
                    <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ mentor.user.email }}</p>
                  </div>
                </div>
              </td>
              <td :class="[cell, 'max-w-[18rem]']">
                <ul v-if="mentor.expertise.length" class="flex flex-wrap gap-1">
                  <!-- Order is centrality from the server: never sort this list. -->
                  <li
                    v-for="tag in mentor.expertise.slice(0, 3)"
                    :key="tag"
                    class="rounded-[var(--radius-xs)] bg-[var(--ink-3)] px-1.5 py-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]"
                  >
                    #{{ tag }}
                  </li>
                  <li
                    v-if="mentor.expertise.length > 3"
                    class="tnum px-1 py-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
                  >
                    +{{ mentor.expertise.length - 3 }}
                  </li>
                </ul>
                <span v-else class="text-[var(--ink-10)]">—</span>
              </td>
              <td :class="[cell, 'text-[var(--ink-11)]']">{{ LEVEL_LABEL[mentor.level] }}</td>
              <td :class="cell">
                <AdminStatusChip
                  :tone="mentor.isActive ? 'success' : 'neutral'"
                  :label="mentor.isActive ? 'Active' : 'Paused'"
                  :icon="mentor.isActive ? 'i-lucide-circle-check' : 'i-lucide-pause'"
                />
              </td>
              <td :class="[cell, 'text-right']">
                <span class="tnum text-[var(--ink-12)]">{{ rating(mentor) }}</span>
                <span v-if="mentor.ratingCount" class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  ({{ mentor.ratingCount }})
                </span>
              </td>
              <td :class="[cell, 'tnum text-right text-[var(--ink-11)]']">{{ mentor.sessionsHeld }}</td>
              <td :class="[cell, 'tnum text-right text-[var(--ink-11)]']">{{ mentor.maxMentees }}</td>
              <td :class="[cell, 'text-right']">
                <button type="button" :class="quietButton" @click="askToggle(mentor)">
                  <UIcon :name="mentor.isActive ? 'i-lucide-pause' : 'i-lucide-play'" class="size-3.5" />
                  {{ mentor.isActive ? 'Pause' : 'Reactivate' }}
                </button>
              </td>
            </tr>

            <template #empty>
              <div class="py-10">
                <div v-if="hasFilters">
                  <EmptyState
                    icon="i-lucide-filter-x"
                    title="No mentors match this filter"
                    description="Every mentor on this page is in the other state."
                    action-label="Show all mentors"
                    @action="reset"
                  />
                </div>
                <p v-else class="text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  No mentor profiles exist yet.
                </p>
              </div>
            </template>

            <template #footer>
              <div v-if="meta" class="border-t border-[color:var(--line)]">
                <AdminPager :meta="meta" noun="mentors" :busy="refreshing" @change="goToPage" />
              </div>
            </template>
          </AdminTable>
        </div>
      </template>
    </div>

    <AdminConfirmDialog
      v-model:open="dialogOpen"
      :title="nextActive ? `Reactivate ${target?.user.fullName ?? 'this mentor'}?` : `Pause ${target?.user.fullName ?? 'this mentor'}?`"
      :body="nextActive ? 'The profile returns to the mentor directory.' : 'The profile leaves the directory until it is reactivated.'"
      :consequence="consequence"
      :confirm-label="nextActive ? 'Reactivate' : 'Pause profile'"
      :tone="nextActive ? 'neutral' : 'danger'"
      :pending="pending"
      :error="error"
      @confirm="confirmToggle"
    />
  </div>
</template>

