<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useAdminCounts } from '@/composables/useAdminCounts'
import { useItemReveal } from '@/composables/useMotion'
import AdminCreateUserDrawer from '@/components/admin/AdminCreateUserDrawer.vue'
import AdminEditUserDrawer from '@/components/admin/AdminEditUserDrawer.vue'
import AdminFilters from '@/components/admin/AdminFilters.vue'
import AdminHeader from '@/components/admin/AdminHeader.vue'
import AdminPager from '@/components/admin/AdminPager.vue'
import AdminStatusChip from '@/components/admin/AdminStatusChip.vue'
import AdminTable from '@/components/admin/AdminTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { adminApi, type AdminUser, type PageMeta, type Role } from '@/lib/admin-api'
import { ApiError } from '@/lib/http'

/**
 * 13-admin.md §Page 2 — every account. The row opens one edit drawer: the two
 * fields the API actually accepts (role, verification) plus the record read-only.
 * Creating an account goes through the public registration route because there
 * is no admin create endpoint. Deletion (soft or permanent) lives in the same
 * drawer, behind a confirmation that states what is lost.
 */
const PAGE = 20

const items = ref<AdminUser[]>([])

/** Ledger rows settle in once per page; the desk badges never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => item.id).join('|'))
reveal.follow(() => items.value)
const meta = ref<PageMeta | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')

const filters = reactive<{
  search: string
  role: Role | ''
  verified: 'true' | 'false' | ''
  page: number
}>({ search: '', role: '', verified: '', page: 1 })

const searchDraft = ref('')
let searchTimer: ReturnType<typeof setTimeout> | null = null

useAdminCounts('/admin/users', () => meta.value?.total)

const hasFilters = computed(() => Boolean(filters.search || filters.role || filters.verified))
const filterCount = computed(() => [filters.search, filters.role, filters.verified].filter(Boolean).length)

const roleOptions = [
  { value: '', label: 'All roles' },
  { value: 'STUDENT', label: 'Students' },
  { value: 'ADMIN', label: 'Admins' },
] as const

const verifiedOptions = [
  { value: '', label: 'Any verification' },
  { value: 'true', label: 'Verified' },
  { value: 'false', label: 'Unverified' },
] as const

async function load() {
  if (!items.value.length) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    const page = await adminApi.users({
      search: filters.search || undefined,
      role: filters.role || undefined,
      isEmailVerified: filters.verified === '' ? undefined : filters.verified === 'true',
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
          : 'The user list could not be loaded. Try again.'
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
  Object.assign(filters, { search: '', role: '', verified: '', page: 1 })
  void load()
}

function goToPage(page: number) {
  filters.page = page
  void load()
}

// ── Create and edit ─────────────────────────────────────────────────────────
const createOpen = ref(false)
const editOpen = ref(false)
const editTarget = ref<AdminUser | null>(null)

function openEdit(user: AdminUser) {
  editTarget.value = user
  editOpen.value = true
}

/** The drawer returns the merged row; the list keeps its order and page. */
function onSaved(next: AdminUser) {
  const index = items.value.findIndex((item) => item.id === next.id)
  if (index >= 0) items.value[index] = next
}

/** Deleted accounts leave the list either way (soft-deleted rows are filtered server-side). */
function onDeleted(userId: string) {
  items.value = items.value.filter((item) => item.id !== userId)
  // Reload so the count, paging and the next row up are right; step back if this page emptied.
  if (!items.value.length && filters.page > 1) filters.page -= 1
  void load()
}

function onCreated() {
  // Newest-first: a new account belongs at the top of the list, so reload page 1.
  if (filters.page === 1 && !hasFilters.value) void load()
  else {
    filters.page = 1
    void load()
  }
}

function isSuspended(user: AdminUser): boolean {
  if (!user.suspendedUntil) return false
  return new Date(user.suspendedUntil).getTime() > Date.now()
}

const headCell =
  'sticky top-0 z-10 whitespace-nowrap bg-[var(--surface-top)] px-3 py-2.5 text-left text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] text-[var(--ink-10)] first:pl-4 last:pr-4'
const cell = 'px-3 py-3 align-middle text-[length:var(--text-body)] leading-[var(--leading-body)] first:pl-4 last:pr-4'

const quietButton =
  'inline-flex h-7 items-center rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40'


onMounted(load)
</script>

<template>
  <div class="w-full">
    <AdminHeader
      title="Users"
      summary="Every account on the campus. Create an account, open one to change its access or delete it, or narrow the list."
    >
      <template #actions>
        <AdminStatusChip
          v-if="meta"
          tone="neutral"
          :label="`${meta.total} ${meta.total === 1 ? 'account' : 'accounts'}`"
          icon="i-lucide-users"
        />
        <button
          type="button"
          class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97]"
          @click="createOpen = true"
        >
          <UIcon name="i-lucide-user-plus" class="size-4" />
          Add user
        </button>
      </template>
    </AdminHeader>

    <div class="space-y-4 pt-4">
      <AdminFilters
        v-model:search="searchDraft"
        search-placeholder="Search name, email or student ID"
        search-label="Search users"
        @update:search="onSearchInput"
      >
        <template #selects>
          <div class="flex flex-wrap gap-2">
            <div role="group" aria-label="Filter by role" class="flex items-center rounded-full bg-[var(--ink-3)] p-1">
              <button
                v-for="option in roleOptions"
                :key="option.value"
                type="button"
                class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
                :class="
                  filters.role === option.value
                    ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                    : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
                "
                :aria-pressed="filters.role === option.value"
                @click="filters.role = option.value; filters.page = 1; load()"
              >
                {{ option.label }}
              </button>
            </div>
            <div role="group" aria-label="Filter by verification" class="flex items-center rounded-full bg-[var(--ink-3)] p-1">
              <button
                v-for="option in verifiedOptions"
                :key="option.value"
                type="button"
                class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
                :class="
                  filters.verified === option.value
                    ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                    : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
                "
                :aria-pressed="filters.verified === option.value"
                @click="filters.verified = option.value; filters.page = 1; load()"
              >
                {{ option.label }}
              </button>
            </div>
          </div>
        </template>
        <template #trailing>
          <button v-if="hasFilters" :class="quietButton" @click="clearAll">
            <UIcon name="i-lucide-x" class="mr-1 size-3.5" />
            Clear {{ filterCount }}
          </button>
        </template>
      </AdminFilters>

      <ErrorState
        v-if="failed"
        title="The user list could not be loaded"
        :message="failureMessage"
        @retry="load"
      />

      <template v-else>
        <div :class="refreshing ? 'opacity-60' : ''" class="transition-opacity duration-200">
          <AdminTable
            label="Users"
            :loading="loading"
            :empty="!loading && !items.length"
          >
            <template #head>
              <thead class="border-b border-[color:var(--line)]">
                <tr>
                  <th :class="headCell">Student</th>
                  <th :class="headCell">Programme</th>
                  <th :class="headCell">Year</th>
                  <th :class="headCell">Role</th>
                  <th :class="headCell">Verification</th>
                  <th :class="headCell">Points</th>
                  <th :class="[headCell, 'text-right']">Joined</th>
                  <th :class="[headCell, 'text-right']"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
            </template>

            <tr
              v-for="user in items"
              :key="user.id"
              :ref="reveal.row"
              class="border-t border-[color:var(--line)] transition-colors duration-[var(--dur-hover)] hover:bg-[var(--ink-2)]"
            >
              <td :class="cell">
                <div class="flex min-w-0 items-center gap-3">
                  <UserAvatar :name="user.fullName" :size="30" tone="ink" />
                  <div class="min-w-0">
                    <p class="flex items-center gap-2 truncate text-[var(--ink-12)]">
                      {{ user.fullName }}
                      <AdminStatusChip
                        v-if="isSuspended(user)"
                        tone="danger"
                        label="Suspended"
                        icon="i-lucide-ban"
                      />
                    </p>
                    <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ user.email }}</p>
                  </div>
                </div>
              </td>
              <td :class="[cell, 'min-w-[12rem]']">
                <p class="truncate text-[var(--ink-11)]">{{ user.program }}</p>
                <p class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ user.studentId }}</p>
              </td>
              <td :class="[cell, 'tnum text-[var(--ink-11)]']">{{ user.yearOfStudy }}</td>
              <td :class="cell">
                <AdminStatusChip
                  :tone="user.role === 'ADMIN' ? 'accent' : 'neutral'"
                  :label="user.role === 'ADMIN' ? 'Admin' : 'Student'"
                />
              </td>
              <td :class="cell">
                <AdminStatusChip
                  :tone="user.isEmailVerified ? 'success' : 'waiting'"
                  :label="user.isEmailVerified ? 'Verified' : 'Unverified'"
                  :icon="user.isEmailVerified ? 'i-lucide-badge-check' : 'i-lucide-mail'"
                />
              </td>
              <td :class="[cell, 'tnum text-[var(--ink-11)]']">{{ user.points }}</td>
              <td :class="[cell, 'text-right']">
                <RelativeTime :value="user.createdAt" mode="relative" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]" />
              </td>
              <td :class="[cell, 'text-right']">
                <button
                  type="button"
                  class="inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] border border-[color:var(--line)] px-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-12)] transition-[background-color,border-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:border-[var(--ink-8)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
                  :aria-label="`Edit ${user.fullName}`"
                  @click="openEdit(user)"
                >
                  <UIcon name="i-lucide-pencil" class="size-3.5" />
                  Edit
                </button>
              </td>
            </tr>

            <template #empty>
              <div class="py-10">
                <div v-if="hasFilters">
                  <EmptyState
                    icon="i-lucide-filter-x"
                    title="No accounts match these filters"
                    description="Try a shorter search, or clear the filters to see everyone."
                    action-label="Clear filters"
                    @action="clearAll"
                  />
                </div>
                <p v-else class="text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  No accounts exist yet.
                </p>
              </div>
            </template>

            <template #footer>
              <div v-if="meta" class="border-t border-[color:var(--line)]">
                <AdminPager :meta="meta" noun="accounts" :busy="refreshing" @change="goToPage" />
              </div>
            </template>
          </AdminTable>
        </div>

        <p class="flex items-start gap-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          <UIcon name="i-lucide-shield" class="mt-px size-3.5 shrink-0" />
          Passwords and tokens never leave the server. Deleting an account anonymises it and keeps its posts under
          “Deleted user”; permanent deletion also removes everything it owns. Admins must be demoted before deletion.
        </p>
      </template>
    </div>

    <AdminEditUserDrawer v-model:open="editOpen" :user="editTarget" @saved="onSaved" @deleted="onDeleted" />
    <AdminCreateUserDrawer v-model:open="createOpen" @created="onCreated" />
  </div>
</template>

