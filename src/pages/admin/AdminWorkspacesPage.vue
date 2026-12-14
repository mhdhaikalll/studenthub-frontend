<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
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
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { adminActionMessage, adminApi, type AdminWorkspace, type PageMeta } from '@/lib/admin-api'
import { ApiError } from '@/lib/http'

/**
 * 13-admin.md §Page 5 — group lock. Locking blocks new messages while members,
 * roster and counts stay readable; message bodies are never exposed, so this
 * page has no "view messages" action. The id travels in the body, not the path.
 */
const PAGE = 20

const items = ref<AdminWorkspace[]>([])

/** Ledger rows settle in once per page; the desk badges never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => item.id).join('|'))
reveal.follow(() => items.value)
const meta = ref<PageMeta | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')

const filters = reactive<{ search: string; locked: 'true' | 'false' | ''; page: number }>({
  search: '',
  locked: '',
  page: 1,
})
const searchDraft = ref('')
let searchTimer: ReturnType<typeof setTimeout> | null = null

useAdminCounts('/admin/workspaces', () => meta.value?.total)

const hasFilters = computed(() => Boolean(filters.search || filters.locked))
const filterCount = computed(() => [filters.search, filters.locked].filter(Boolean).length)

const lockOptions = [
  { value: '', label: 'All' },
  { value: 'false', label: 'Open' },
  { value: 'true', label: 'Locked' },
] as const

async function load() {
  if (!items.value.length) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    const page = await adminApi.workspaces({
      search: filters.search || undefined,
      isLocked: filters.locked === '' ? undefined : filters.locked === 'true',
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
          : 'The group list could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function onSearchInput() {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    const next = searchDraft.value.trim().slice(0, 200)
    if (next === filters.search) return
    filters.search = next
    filters.page = 1
    void load()
  }, 320)
}

function clearAll() {
  if (searchTimer) clearTimeout(searchTimer)
  searchDraft.value = ''
  Object.assign(filters, { search: '', locked: '', page: 1 })
  void load()
}

function goToPage(page: number) {
  filters.page = page
  void load()
}

// ── Lock ────────────────────────────────────────────────────────────────────
const target = ref<AdminWorkspace | null>(null)
const dialogOpen = ref(false)
const nextLocked = ref(true)
const pending = ref(false)
const error = ref('')

function askToggle(workspace: AdminWorkspace) {
  target.value = workspace
  nextLocked.value = !workspace.isLocked
  error.value = ''
  dialogOpen.value = true
}

const consequence = computed(() =>
  nextLocked.value
    ? 'Members can still open the group, read the full history and see the roster, but no new messages are accepted. Nothing is deleted.'
    : 'Members can send messages again immediately. Messages that were refused while locked were never stored.',
)

async function confirmToggle() {
  const workspace = target.value
  if (!workspace || pending.value) return
  pending.value = true
  error.value = ''
  try {
    await adminApi.setWorkspaceLocked(workspace.id, nextLocked.value)
    dialogOpen.value = false
    await load()
  } catch (caught) {
    error.value = adminActionMessage(caught, 'The group could not be changed.')
  } finally {
    pending.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

const headCell =
  'sticky top-0 z-10 whitespace-nowrap bg-[var(--surface-top)] px-3 py-2.5 text-left text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] text-[var(--ink-10)] first:pl-4 last:pr-4'
const cell = 'px-3 py-3 align-middle text-[length:var(--text-body)] leading-[var(--leading-body)] first:pl-4 last:pr-4'
const quietButton =
  'inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)] active:scale-[0.97]'
</script>

<template>
  <div class="w-full">
    <AdminHeader
      title="Groups"
      summary="Lock or unlock group messaging. A locked group keeps its members and history readable."
    >
      <template #actions>
        <AdminStatusChip
          v-if="meta"
          tone="neutral"
          :label="`${meta.total} ${meta.total === 1 ? 'group' : 'groups'}`"
          icon="i-lucide-users"
        />
      </template>
    </AdminHeader>

    <div class="space-y-4 pt-4">
      <AdminFilters
        v-model:search="searchDraft"
        search-placeholder="Search name or description"
        search-label="Search groups"
        @update:search="onSearchInput"
      >
        <template #selects>
          <div role="group" aria-label="Filter by lock state" class="flex items-center rounded-full bg-[var(--ink-3)] p-1">
            <button
              v-for="option in lockOptions"
              :key="option.value"
              type="button"
              class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                filters.locked === option.value
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="filters.locked === option.value"
              @click="filters.locked = option.value; filters.page = 1; load()"
            >
              {{ option.label }}
            </button>
          </div>
        </template>
        <template #trailing>
          <button v-if="hasFilters" :class="quietButton" @click="clearAll">
            <UIcon name="i-lucide-x" class="size-3.5" />
            Clear {{ filterCount }}
          </button>
        </template>
      </AdminFilters>

      <ErrorState v-if="failed" title="The group list could not be loaded" :message="failureMessage" @retry="load" />

      <template v-else>
        <div :class="refreshing ? 'opacity-60' : ''" class="transition-opacity duration-200">
          <AdminTable label="Groups" :loading="loading" :empty="!loading && !items.length">
            <template #head>
              <thead class="border-b border-[color:var(--line)]">
                <tr>
                  <th :class="headCell">Group</th>
                  <th :class="headCell">Owner</th>
                  <th :class="headCell">Course</th>
                  <th :class="headCell">Visibility</th>
                  <th :class="headCell">Messaging</th>
                  <th :class="[headCell, 'text-right']">Members</th>
                  <th :class="[headCell, 'text-right']">Messages</th>
                  <th :class="headCell">Created</th>
                  <th :class="[headCell, 'text-right']"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
            </template>

            <tr
              v-for="group in items"
              :key="group.id"
              :ref="reveal.row"
              class="border-t border-[color:var(--line)] transition-colors duration-[var(--dur-hover)] hover:bg-[var(--ink-2)]"
            >
              <td :class="[cell, 'max-w-[20rem]']">
                <p class="truncate text-[var(--ink-12)]">{{ group.name }}</p>
                <p class="tnum truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ group.id }}</p>
              </td>
              <td :class="cell">
                <div class="flex min-w-0 items-center gap-2.5">
                  <UserAvatar :name="group.owner.fullName" :size="24" tone="ink" />
                  <div class="min-w-0">
                    <p class="truncate text-[var(--ink-11)]">{{ group.owner.fullName }}</p>
                    <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ group.owner.email }}</p>
                  </div>
                </div>
              </td>
              <td :class="[cell, 'tnum uppercase text-[var(--ink-11)]']">{{ group.courseCode || '—' }}</td>
              <td :class="cell">
                <AdminStatusChip
                  :tone="group.visibility === 'PUBLIC' ? 'neutral' : 'accent'"
                  :label="group.visibility === 'PUBLIC' ? 'Public' : 'Private'"
                  :icon="group.visibility === 'PUBLIC' ? 'i-lucide-globe' : 'i-lucide-lock'"
                />
              </td>
              <td :class="cell">
                <AdminStatusChip
                  :tone="group.isLocked ? 'danger' : 'success'"
                  :label="group.isLocked ? 'Locked' : 'Open'"
                  :icon="group.isLocked ? 'i-lucide-lock' : 'i-lucide-message-circle'"
                />
              </td>
              <td :class="[cell, 'tnum text-right text-[var(--ink-11)]']">{{ group._count.members }}</td>
              <td :class="[cell, 'tnum text-right text-[var(--ink-11)]']">{{ group._count.messages }}</td>
              <td :class="cell">
                <RelativeTime :value="group.createdAt" mode="relative" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]" />
              </td>
              <td :class="[cell, 'text-right']">
                <button type="button" :class="quietButton" @click="askToggle(group)">
                  <UIcon :name="group.isLocked ? 'i-lucide-lock-open' : 'i-lucide-lock'" class="size-3.5" />
                  {{ group.isLocked ? 'Unlock' : 'Lock' }}
                </button>
              </td>
            </tr>

            <template #empty>
              <div class="py-10">
                <div v-if="hasFilters">
                  <EmptyState
                    icon="i-lucide-filter-x"
                    title="No groups match these filters"
                    description="Try a shorter search, or clear the lock filter."
                    action-label="Clear filters"
                    @action="clearAll"
                  />
                </div>
                <p v-else class="text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  No groups exist yet.
                </p>
              </div>
            </template>

            <template #footer>
              <div v-if="meta" class="border-t border-[color:var(--line)]">
                <AdminPager :meta="meta" noun="groups" :busy="refreshing" @change="goToPage" />
              </div>
            </template>
          </AdminTable>
        </div>

        <p class="flex items-start gap-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          <UIcon name="i-lucide-shield" class="mt-px size-3.5 shrink-0" />
          Message bodies are never available to administrators. This page shows counts only and offers no way to open a
          conversation.
        </p>
      </template>
    </div>

    <AdminConfirmDialog
      v-model:open="dialogOpen"
      :title="nextLocked ? `Lock ${target?.name ?? 'this group'}?` : `Unlock ${target?.name ?? 'this group'}?`"
      :body="nextLocked ? 'New messages are refused by the server for every member.' : 'Messaging resumes for every member immediately.'"
      :consequence="consequence"
      :confirm-label="nextLocked ? 'Lock group' : 'Unlock group'"
      :tone="nextLocked ? 'danger' : 'neutral'"
      :pending="pending"
      :error="error"
      @confirm="confirmToggle"
    />
  </div>
</template>

