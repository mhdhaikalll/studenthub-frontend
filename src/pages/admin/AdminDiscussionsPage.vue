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
import { adminActionMessage, adminApi, type AdminComment, type AdminDiscussion, type PageMeta } from '@/lib/admin-api'
import { ApiError } from '@/lib/http'

/**
 * 13-admin.md §Page 3 — discussion and comment moderation. Hiding removes a
 * thread from every feed but keeps its history, and hiding a comment makes the
 * server recompute the parent's `commentCount`, so the row is refetched after
 * every toggle. Comments, hidden ones included, are read oldest first.
 */
const PAGE = 20

const items = ref<AdminDiscussion[]>([])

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

useAdminCounts('/admin/discussions', () => meta.value?.total)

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
    const page = await adminApi.discussions({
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
          : 'The discussion list could not be loaded. Try again.'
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

// ── Topic visibility ────────────────────────────────────────────────────────
const hideTarget = ref<AdminDiscussion | null>(null)
const hideOpen = ref(false)
const hideNext = ref(true)
const hidePending = ref(false)
const hideError = ref('')

function askHide(topic: AdminDiscussion) {
  hideTarget.value = topic
  hideNext.value = !topic.isHidden
  hideError.value = ''
  hideOpen.value = true
}

const hideConsequence = computed(() =>
  hideNext.value
    ? 'Hidden discussions disappear from all feeds and search but are not deleted. Authors keep the thread; anyone with the link sees not-found.'
    : 'The thread returns to every feed at its original creation order. Its comments come back with it.',
)

async function confirmHide() {
  const topic = hideTarget.value
  if (!topic || hidePending.value) return
  hidePending.value = true
  hideError.value = ''
  try {
    await adminApi.moderateDiscussion(topic.id, hideNext.value)
    hideOpen.value = false
    await load()
    if (panel.value?.id === topic.id) await reloadComments()
  } catch (error) {
    hideError.value = adminActionMessage(error, 'The thread could not be changed.')
  } finally {
    hidePending.value = false
  }
}

// ── Comments panel ──────────────────────────────────────────────────────────
const panel = ref<AdminDiscussion | null>(null)
const comments = ref<AdminComment[]>([])
const commentsLoading = ref(false)
const commentsFailed = ref(false)
const commentsError = ref('')
const commentBusyId = ref<string | null>(null)

async function openPanel(topic: AdminDiscussion) {
  panel.value = topic
  await reloadComments()
}

async function reloadComments() {
  const topic = panel.value
  if (!topic) return
  commentsLoading.value = true
  commentsFailed.value = false
  commentsError.value = ''
  try {
    comments.value = await adminApi.comments(topic.id)
  } catch (error) {
    commentsFailed.value = true
    comments.value = []
    commentsError.value = adminActionMessage(error, 'The comments could not be loaded.')
  } finally {
    commentsLoading.value = false
  }
}

function closePanel() {
  panel.value = null
  comments.value = []
}

async function toggleComment(comment: AdminComment) {
  const topic = panel.value
  if (!topic || commentBusyId.value) return
  commentBusyId.value = comment.id
  commentsError.value = ''
  try {
    const next = await adminApi.moderateComment(topic.id, comment.id, !comment.isHidden)
    const index = comments.value.findIndex((entry) => entry.id === comment.id)
    if (index >= 0) comments.value[index] = { ...comments.value[index]!, ...next }
    // commentCount is recomputed server-side; refetch so the row matches.
    await load()
    const fresh = items.value.find((entry) => entry.id === topic.id)
    if (fresh) panel.value = fresh
  } catch (error) {
    commentsError.value = adminActionMessage(error, 'The comment could not be changed.')
  } finally {
    commentBusyId.value = null
  }
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && panel.value) closePanel()
}
onMounted(() => {
  void load()
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
  document.removeEventListener('keydown', onKey)
})

const hiddenCount = computed(() => items.value.filter((item) => item.isHidden).length)

const headCell =
  'sticky top-0 z-10 whitespace-nowrap bg-[var(--surface-top)] px-3 py-2.5 text-left text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] text-[var(--ink-10)] first:pl-4 last:pr-4'
const cell = 'px-3 py-3 align-middle text-[length:var(--text-body)] leading-[var(--leading-body)] first:pl-4 last:pr-4'
const quietButton =
  'inline-flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)] active:scale-[0.97] disabled:opacity-50'
</script>

<template>
  <div class="w-full">
    <AdminHeader
      title="Discussions"
      summary="Hide or restore threads and individual comments. Hidden content keeps its history."
    >
      <template #actions>
        <AdminStatusChip
          v-if="meta"
          tone="neutral"
          :label="`${meta.total} ${meta.total === 1 ? 'thread' : 'threads'}`"
          icon="i-lucide-messages-square"
        />
      </template>
    </AdminHeader>

    <div class="space-y-4 pt-4">
      <AdminFilters
        v-model:search="searchDraft"
        search-placeholder="Search titles and bodies"
        search-label="Search discussions"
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

      <ErrorState v-if="failed" title="The discussion list could not be loaded" :message="failureMessage" @retry="load" />

      <template v-else>
        <div :class="refreshing ? 'opacity-60' : ''" class="transition-opacity duration-200">
          <AdminTable label="Discussions" :loading="loading" :empty="!loading && !items.length">
            <template #head>
              <thead class="border-b border-[color:var(--line)]">
                <tr>
                  <th :class="headCell">Thread</th>
                  <th :class="headCell">Author</th>
                  <th :class="headCell">Course</th>
                  <th :class="[headCell, 'text-right']">Score</th>
                  <th :class="[headCell, 'text-right']">Comments</th>
                  <th :class="headCell">Status</th>
                  <th :class="headCell">Posted</th>
                  <th :class="[headCell, 'text-right']"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
            </template>

            <tr
              v-for="topic in items"
              :key="topic.id"
              :ref="reveal.row"
              class="border-t border-[color:var(--line)] transition-colors duration-[var(--dur-hover)] hover:bg-[var(--ink-2)]"
              :class="topic.isHidden ? 'bg-[var(--ink-2)]/50' : ''"
            >
              <td :class="[cell, 'max-w-[26rem]']">
                <p class="truncate text-[var(--ink-12)]">{{ topic.title }}</p>
                <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ topic.category }}</p>
              </td>
              <td :class="cell">
                <div class="flex min-w-0 items-center gap-2.5">
                  <UserAvatar :name="topic.author.fullName" :size="24" tone="ink" />
                  <div class="min-w-0">
                    <p class="truncate text-[var(--ink-11)]">{{ topic.author.fullName }}</p>
                    <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ topic.author.email }}</p>
                  </div>
                </div>
              </td>
              <td :class="[cell, 'tnum uppercase text-[var(--ink-11)]']">{{ topic.courseCode || '—' }}</td>
              <td :class="[cell, 'tnum text-right text-[var(--ink-11)]']">{{ topic.score }}</td>
              <td :class="[cell, 'tnum text-right text-[var(--ink-11)]']">{{ topic.commentCount }}</td>
              <td :class="cell">
                <AdminStatusChip
                  :tone="topic.isHidden ? 'neutral' : 'success'"
                  :label="topic.isHidden ? 'Hidden' : 'Visible'"
                  :icon="topic.isHidden ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                />
              </td>
              <td :class="cell">
                <RelativeTime :value="topic.createdAt" mode="relative" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]" />
              </td>
              <td :class="[cell, 'text-right']">
                <div class="flex items-center justify-end gap-1">
                  <button type="button" :class="quietButton" @click="openPanel(topic)">
                    <UIcon name="i-lucide-message-square-text" class="size-3.5" />
                    Comments
                  </button>
                  <button type="button" :class="quietButton" @click="askHide(topic)">
                    <UIcon :name="topic.isHidden ? 'i-lucide-eye' : 'i-lucide-eye-off'" class="size-3.5" />
                    {{ topic.isHidden ? 'Unhide' : 'Hide' }}
                  </button>
                </div>
              </td>
            </tr>

            <template #empty>
              <div class="py-10">
                <div v-if="hasFilters">
                  <EmptyState
                    icon="i-lucide-filter-x"
                    title="No threads match these filters"
                    description="The filter is hiding everything on this page."
                    action-label="Clear filters"
                    @action="clearAll"
                  />
                </div>
                <p v-else class="text-center text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                  No discussions have been posted yet.
                </p>
              </div>
            </template>

            <template #footer>
              <div v-if="meta" class="border-t border-[color:var(--line)]">
                <AdminPager :meta="meta" noun="threads" :busy="refreshing" @change="goToPage" />
              </div>
            </template>
          </AdminTable>
        </div>
      </template>
    </div>

    <!-- Comments drawer: every comment, hidden included, oldest first -->
    <Teleport to="body">
      <div v-if="panel" class="fixed inset-0 z-50 flex justify-end">
        <div class="absolute inset-0 bg-[var(--rail)]/45 backdrop-blur-[2px]" @click="closePanel"></div>
        <aside
          class="relative flex h-full w-full max-w-[34rem] flex-col border-l border-[color:var(--line)] bg-[var(--surface-top)] shadow-[var(--shadow-modal)]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="comments-title"
        >
          <header class="shrink-0 border-b border-[color:var(--line)] px-5 py-4">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">Comments</p>
                <h2 id="comments-title" class="mt-0.5 line-clamp-2 text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">
                  {{ panel.title }}
                </h2>
              </div>
              <button
                type="button"
                class="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)]"
                aria-label="Close comments"
                @click="closePanel"
              >
                <UIcon name="i-lucide-x" class="size-4" />
              </button>
            </div>
            <p class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              <span class="tnum">{{ comments.length }} {{ comments.length === 1 ? 'comment' : 'comments' }}</span>
              <span aria-hidden="true">·</span>
              <span>Oldest first</span>
              <span aria-hidden="true">·</span>
              <span>Hidden comments stay listed here</span>
            </p>
          </header>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div v-if="commentsLoading" class="space-y-3" aria-busy="true">
              <div v-for="n in 4" :key="n" class="space-y-2 rounded-[var(--radius-container)] bg-[var(--ink-2)] p-3">
                <div class="sk h-3 w-1/3" />
                <div class="sk h-3 w-full" />
                <div class="sk h-3 w-2/3" />
              </div>
            </div>

            <div v-else-if="commentsFailed" class="rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3.5 py-3">
              <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]">{{ commentsError }}</p>
              <button type="button" class="mt-2 text-[length:var(--text-meta)] font-medium text-[var(--signal)] underline underline-offset-2" @click="reloadComments">
                Try again
              </button>
            </div>

            <div v-else-if="!comments.length" class="py-14 text-center">
              <span class="mx-auto grid size-9 place-items-center rounded-full bg-[var(--ink-3)]">
                <UIcon name="i-lucide-message-square" class="size-4 text-[var(--ink-11)]" />
              </span>
              <p class="mt-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">No comments yet</p>
              <p class="mx-auto mt-1 max-w-[36ch] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                This thread has not been answered. There is nothing to moderate here.
              </p>
            </div>

            <ol v-else class="space-y-3">
              <li
                v-for="comment in comments"
                :key="comment.id"
                class="rounded-[var(--radius-container)] border px-3.5 py-3"
                :class="comment.isHidden ? 'border-dashed border-[var(--ink-7)] bg-[var(--ink-2)]' : 'border-[color:var(--line)]'"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="flex min-w-0 items-center gap-2.5">
                    <UserAvatar :name="comment.author.fullName" :size="24" tone="ink" />
                    <div class="min-w-0">
                      <p class="truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ comment.author.fullName }}</p>
                      <p class="truncate text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
                        {{ comment.author.email }} ·
                        <RelativeTime :value="comment.createdAt" mode="relative" />
                      </p>
                    </div>
                  </div>
                  <AdminStatusChip v-if="comment.isHidden" tone="neutral" label="Hidden" icon="i-lucide-eye-off" />
                </div>
                <p
                  class="mt-2.5 whitespace-pre-line break-words text-[length:var(--text-body)] leading-[var(--leading-body)]"
                  :class="comment.isHidden ? 'text-[var(--ink-10)]' : 'text-[var(--ink-11)]'"
                >
                  {{ comment.content }}
                </p>
                <div class="mt-2.5">
                  <button
                    type="button"
                    :class="quietButton"
                    :disabled="commentBusyId === comment.id"
                    @click="toggleComment(comment)"
                  >
                    <UIcon
                      :name="commentBusyId === comment.id ? 'i-lucide-loader-circle' : comment.isHidden ? 'i-lucide-eye' : 'i-lucide-eye-off'"
                      class="size-3.5"
                      :class="commentBusyId === comment.id ? 'animate-spin' : ''"
                    />
                    {{ comment.isHidden ? 'Restore comment' : 'Hide comment' }}
                  </button>
                </div>
              </li>
            </ol>

            <p v-if="commentsError && !commentsFailed" role="alert" class="mt-3 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--signal)]">
              {{ commentsError }}
            </p>
          </div>

          <footer class="shrink-0 border-t border-[color:var(--line)] px-5 py-3">
            <p class="flex items-start gap-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" />
              Hiding a comment removes it from the thread and updates the thread's comment count in the same step.
            </p>
          </footer>
        </aside>
      </div>
    </Teleport>

    <AdminConfirmDialog
      v-model:open="hideOpen"
      :title="hideNext ? 'Hide this discussion?' : 'Restore this discussion?'"
      :body="hideTarget?.title ?? ''"
      :consequence="hideConsequence"
      :confirm-label="hideNext ? 'Hide discussion' : 'Restore discussion'"
      :tone="hideNext ? 'danger' : 'neutral'"
      :pending="hidePending"
      :error="hideError"
      @confirm="confirmHide"
    />
  </div>
</template>

