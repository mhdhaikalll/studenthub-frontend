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
import { adminActionMessage, adminApi, type AdminResource, type PageMeta } from '@/lib/admin-api'
import { fileSize } from '@/lib/admin-format'
import { ApiError } from '@/lib/http'

/**
 * Every uploaded resource, hidden ones included. Hiding takes a file out of the
 * library, search and downloads but keeps the row and the stored file, so it
 * can be restored. Permanent deletion is a report decision (Reports desk), where
 * the reason and the reporter's account sit beside the choice.
 */
const PAGE = 20

const items = ref<AdminResource[]>([])

/** Ledger rows settle in once per page; the desk badges never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => item.id).join('|'))
reveal.follow(() => items.value)
const meta = ref<PageMeta | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')

const filters = reactive<{ search: string; hidden: 'true' | 'false' | ''; page: number }>({
  search: '',
  hidden: '',
  page: 1,
})
const searchDraft = ref('')
let searchTimer: ReturnType<typeof setTimeout> | null = null

useAdminCounts('/admin/resources', () => meta.value?.total)

const hasFilters = computed(() => Boolean(filters.search || filters.hidden))
const filterCount = computed(() => [filters.search, filters.hidden].filter(Boolean).length)

const visibilityOptions = [
  { value: '', label: 'All' },
  { value: 'false', label: 'Visible' },
  { value: 'true', label: 'Hidden' },
] as const

async function load() {
  if (!items.value.length) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    const page = await adminApi.resources({
      search: filters.search || undefined,
      isHidden: filters.hidden === '' ? undefined : filters.hidden === 'true',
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
          : 'The resource list could not be loaded. Try again.'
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
  Object.assign(filters, { search: '', hidden: '', page: 1 })
  void load()
}

function goToPage(page: number) {
  filters.page = page
  void load()
}

// ── Visibility ──────────────────────────────────────────────────────────────
const hideTarget = ref<AdminResource | null>(null)
const hideOpen = ref(false)
const hideNext = ref(true)
const hidePending = ref(false)
const hideError = ref('')

function askHide(resource: AdminResource) {
  hideTarget.value = resource
  hideNext.value = !resource.isHidden
  hideError.value = ''
  hideOpen.value = true
}

const hideConsequence = computed(() =>
  hideNext.value
    ? 'The resource leaves the library, search and downloads. The file and its record are kept, so you can restore it later.'
    : 'The resource returns to the library and can be downloaded again.',
)

async function confirmHide() {
  const resource = hideTarget.value
  if (!resource || hidePending.value) return
  hidePending.value = true
  hideError.value = ''
  try {
    await adminApi.moderateResource(resource.id, hideNext.value)
    hideOpen.value = false
    await load()
  } catch (error) {
    hideError.value = adminActionMessage(error, 'The resource could not be changed.')
  } finally {
    hidePending.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
})

const hiddenCount = computed(() => items.value.filter((item) => item.isHidden).length)

function fileKind(resource: AdminResource): string {
  const ext = resource.fileName.includes('.') ? resource.fileName.split('.').pop() : ''
  return (ext || resource.fileType).toUpperCase()
}

const headCell =
  'sticky top-0 z-10 whitespace-nowrap bg-[var(--surface-top)] px-3 py-2.5 text-left text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] text-[var(--ink-10)] first:pl-4 last:pr-4'
const cell = 'px-3 py-3 align-middle text-[length:var(--text-body)] leading-[var(--leading-body)] first:pl-4 last:pr-4'
const quietButton =
  'inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)] active:scale-[0.97] disabled:opacity-50'
</script>

<template>
  <div class="w-full">
    <AdminHeader
      title="Resources"
      summary="Every uploaded file, hidden ones included. Hide or restore a resource; reported files are decided from Reports."
    >
      <template #actions>
        <AdminStatusChip
          v-if="meta"
          tone="neutral"
          :label="`${meta.total} ${meta.total === 1 ? 'resource' : 'resources'}`"
          icon="i-lucide-library"
        />
      </template>
    </AdminHeader>

    <div class="space-y-4 pt-4">
      <AdminFilters
        v-model:search="searchDraft"
        search-placeholder="Search title, file name or course"
        search-label="Search resources"
        @update:search="onSearchInput"
      >
        <template #selects>
          <div role="group" aria-label="Filter by visibility" class="flex items-center rounded-full bg-[var(--ink-3)] p-1">
            <button
              v-for="option in visibilityOptions"
              :key="option.value"
              type="button"
              class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
              :class="
                filters.hidden === option.value
                  ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                  : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
              "
              :aria-pressed="filters.hidden === option.value"
              @click="filters.hidden = option.value; filters.page = 1; load()"
            >
              {{ option.label }}
            </button>
          </div>
        </template>
        <template #trailing>
          <span v-if="hiddenCount" class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            {{ hiddenCount }} hidden on this page
          </span>
          <button v-if="hasFilters" :class="quietButton" @click="clearAll">
            <UIcon name="i-lucide-x" class="size-3.5" />
            Clear {{ filterCount }}
          </button>
        </template>
      </AdminFilters>

      <ErrorState v-if="failed" title="The resource list could not be loaded" :message="failureMessage" @retry="load" />

      <template v-else>
        <div :class="refreshing ? 'opacity-60' : ''" class="transition-opacity duration-200">
          <AdminTable label="Resources" :loading="loading" :empty="!loading && !items.length">
            <template #head>
              <thead class="border-b border-[color:var(--line)]">
                <tr>
                  <th :class="headCell">Resource</th>
                  <th :class="headCell">Uploader</th>
                  <th :class="headCell">Course</th>
                  <th :class="[headCell, 'text-right']">Size</th>
                  <th :class="[headCell, 'text-right']">Downloads</th>
                  <th :class="headCell">Status</th>
                  <th :class="headCell">Uploaded</th>
                  <th :class="[headCell, 'text-right']"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
            </template>

            <tr
              v-for="resource in items"
              :key="resource.id"
              :ref="reveal.row"
              class="border-t border-[color:var(--line)] transition-colors duration-[var(--dur-hover)] hover:bg-[var(--ink-2)]"
              :class="resource.isHidden ? 'bg-[var(--ink-2)]/50' : ''"
            >
              <td :class="[cell, 'max-w-[26rem]']">
                <p class="truncate text-[var(--ink-12)]">{{ resource.title }}</p>
                <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  <span class="tnum">{{ fileKind(resource) }}</span> · {{ resource.fileName }}
                </p>
              </td>
              <td :class="cell">
                <div class="flex min-w-0 items-center gap-2.5">
                  <UserAvatar :name="resource.uploader.fullName" :size="24" tone="ink" />
                  <div class="min-w-0">
                    <p class="truncate text-[var(--ink-11)]">{{ resource.uploader.fullName }}</p>
                    <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ resource.uploader.email }}</p>
                  </div>
                </div>
              </td>
              <td :class="[cell, 'tnum uppercase text-[var(--ink-11)]']">{{ resource.courseCode || '—' }}</td>
              <td :class="[cell, 'tnum whitespace-nowrap text-right text-[var(--ink-11)]']">{{ fileSize(resource.fileSize) }}</td>
              <td :class="[cell, 'tnum text-right text-[var(--ink-11)]']">{{ resource._count.downloads }}</td>
              <td :class="cell">
                <div class="flex flex-wrap items-center gap-1.5">
                  <AdminStatusChip
                    :tone="resource.isHidden ? 'neutral' : 'success'"
                    :label="resource.isHidden ? 'Hidden' : 'Visible'"
                    :icon="resource.isHidden ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                  />
                  <RouterLink
                    v-if="resource.pendingReports"
                    to="/admin/reports"
                    class="rounded-full transition-opacity hover:opacity-80"
                    :aria-label="`${resource.pendingReports} pending ${resource.pendingReports === 1 ? 'report' : 'reports'}. Open Reports`"
                  >
                    <AdminStatusChip
                      tone="waiting"
                      :label="`${resource.pendingReports} ${resource.pendingReports === 1 ? 'report' : 'reports'}`"
                      icon="i-lucide-flag"
                    />
                  </RouterLink>
                </div>
              </td>
              <td :class="cell">
                <RelativeTime :value="resource.createdAt" mode="relative" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]" />
              </td>
              <td :class="[cell, 'text-right']">
                <div class="flex items-center justify-end gap-1">
                  <RouterLink
                    v-if="!resource.isHidden"
                    :to="`/resources/${resource.id}`"
                    :class="quietButton"
                    :aria-label="`Open ${resource.title} in the library`"
                  >
                    <UIcon name="i-lucide-external-link" class="size-3.5" />
                    Open
                  </RouterLink>
                  <button type="button" :class="quietButton" @click="askHide(resource)">
                    <UIcon :name="resource.isHidden ? 'i-lucide-eye' : 'i-lucide-eye-off'" class="size-3.5" />
                    {{ resource.isHidden ? 'Unhide' : 'Hide' }}
                  </button>
                </div>
              </td>
            </tr>

            <template #empty>
              <div class="py-10">
                <div v-if="hasFilters">
                  <EmptyState
                    icon="i-lucide-filter-x"
                    title="No resources match these filters"
                    description="Try a shorter search, or clear the filters to see every file."
                    action-label="Clear filters"
                    @action="clearAll"
                  />
                </div>
                <p v-else class="text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  No resources have been uploaded yet.
                </p>
              </div>
            </template>

            <template #footer>
              <div v-if="meta" class="border-t border-[color:var(--line)]">
                <AdminPager :meta="meta" noun="resources" :busy="refreshing" @change="goToPage" />
              </div>
            </template>
          </AdminTable>
        </div>

        <p class="flex items-start gap-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" />
          To delete a resource permanently, act on its report in Reports and choose “Delete permanently”. That removes
          the record and the stored file.
        </p>
      </template>
    </div>

    <AdminConfirmDialog
      v-model:open="hideOpen"
      :title="hideNext ? 'Hide this resource?' : 'Restore this resource?'"
      :body="hideTarget?.title ?? ''"
      :consequence="hideConsequence"
      :confirm-label="hideNext ? 'Hide resource' : 'Restore resource'"
      :tone="hideNext ? 'danger' : 'neutral'"
      :pending="hidePending"
      :error="hideError"
      @confirm="confirmHide"
    />
  </div>
</template>
