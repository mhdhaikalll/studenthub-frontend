<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import SkeletonList from '@/components/common/SkeletonList.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import PlannerHeader from '@/components/planner/PlannerHeader.vue'
import QuickAdd from '@/components/planner/QuickAdd.vue'
import { useItemReveal } from '@/composables/useMotion'
import StatusPill from '@/components/planner/StatusPill.vue'
import { ApiError } from '@/lib/http'
import { dueHint, PLANNER_LIMITS, plannerApi, TASK_PRIORITIES, TASK_SORTS, TASK_STATUSES, type PlannerTask } from '@/lib/planner-api'
import { isDayKey, klDayKey, shortDayLabel } from '@/lib/planner-date'
import {
  buildTaskQuery,
  hasTaskFilters,
  readTaskQuery,
  resolveFilters,
  taskQueryLabel,
  toggleStatus,
  type TaskQueryState,
} from '@/lib/planner-query'

/**
 * 07-planner.md §Page 2 — every task, filtered from the URL. The table is the
 * desktop reading; below `md` the same rows become cards. The order is the
 * server's: undated tasks sort last on `dueDate` and this page never re-sorts.
 */
const route = useRoute()
const router = useRouter()

const today = klDayKey()
const PAGE_SIZE = PLANNER_LIMITS.pageSize

const state = ref<TaskQueryState>(readTaskQuery({}, isDayKey))
const items = ref<PlannerTask[]>([])
const meta = ref<{ page: number; limit: number; total: number; totalPages: number } | null>(null)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')
const busyId = ref<string | null>(null)
const actionError = ref('')
/** The row waiting on the delete confirmation; nothing is removed before it. */
const pendingDelete = ref<PlannerTask | null>(null)
const deleting = ref(false)

const filtered = computed(() => hasTaskFilters(state.value))
const label = computed(() => taskQueryLabel(state.value))

function readRoute(): TaskQueryState {
  return readTaskQuery(route.query as Record<string, string | string[] | null | undefined>, isDayKey)
}

function write(patch: Partial<TaskQueryState>, resetPage = true) {
  const next: TaskQueryState = { ...state.value, ...patch }
  if (resetPage) next.page = 1
  void router.replace({ path: '/planner/tasks', query: buildTaskQuery(next) })
}

async function load() {
  if (items.value.length === 0) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    const page = await plannerApi.list({
      status: state.value.status.length ? state.value.status : undefined,
      priority: state.value.priority ?? undefined,
      overdue: state.value.overdue || undefined,
      from: state.value.from || undefined,
      to: state.value.to || undefined,
      sort: state.value.sort,
      page: state.value.page,
      limit: PAGE_SIZE,
    })
    items.value = page.data
    meta.value = page.meta
  } catch (error) {
    failed.value = true
    items.value = []
    meta.value = null
    failureMessage.value =
      error instanceof ApiError && error.status === 0
        ? error.message
        : error instanceof ApiError && error.status === 429
          ? 'Too many requests. Wait a moment and try again.'
          : 'Your tasks could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function syncFromRoute() {
  const next = readRoute()
  if (JSON.stringify(next) === JSON.stringify(state.value) && items.value.length) return
  state.value = next
  void load()
}

watch(
  () => route.query,
  () => {
    if (route.name === 'planner-tasks') syncFromRoute()
  },
)

function onStatus(value: (typeof TASK_STATUSES)[number]['value']) {
  const next = toggleStatus(state.value.status, value)
  // Choosing Completed while Overdue is on turns Overdue off, because the pair
  // is contradictory and the server would answer with nothing.
  if (next.includes('COMPLETED') && state.value.overdue) {
    write({ status: next, overdue: false })
    return
  }
  write({ status: next })
}

function onOverdue() {
  const resolved = resolveFilters({ status: state.value.status, overdue: !state.value.overdue })
  write({ ...resolved })
}

function clearAll() {
  write({ status: [], priority: null, overdue: false, from: '', to: '' })
}

function goToPage(page: number) {
  write({ page }, false)
}

/**
 * A created task is merged into the current page so the visitor sees it at
 * once. The reload then reconciles it with the server's order, which is the
 * only order this page trusts.
 */
function onCreated(task: PlannerTask) {
  if (!items.value.some((row) => row.id === task.id)) {
    items.value = [task, ...items.value]
    if (meta.value) meta.value = { ...meta.value, total: meta.value.total + 1 }
  }
  void load()
}

async function toggle(row: PlannerTask) {
  if (!row.editable || busyId.value) return
  busyId.value = row.id
  actionError.value = ''
  const nextStatus = row.status === 'COMPLETED' ? 'TODO' : 'COMPLETED'
  const previous = items.value
  items.value = items.value.map((item) => (item.id === row.id ? { ...item, status: nextStatus } : item))
  try {
    const updated = await plannerApi.update(row.id, { status: nextStatus })
    items.value = items.value.map((item) => (item.id === row.id ? updated : item))
    // Under a filtered view the row may no longer belong to the result set.
    if (filtered.value) void load()
  } catch (error) {
    items.value = previous
    if (error instanceof ApiError) {
      actionError.value =
        error.status === 404 ? 'That task no longer exists.' : error.status === 400 ? error.message : error.message
    } else {
      actionError.value = 'That change did not go through.'
    }
  } finally {
    busyId.value = null
  }
}

/**
 * Delete is per row — there is no bulk endpoint — and it confirms once, because
 * a removed task cannot be recovered. The row leaves the list only after the
 * server answers 204.
 */
async function confirmRemove() {
  const target = pendingDelete.value
  if (!target || deleting.value) return
  deleting.value = true
  actionError.value = ''
  try {
    await plannerApi.remove(target.id)
    pendingDelete.value = null
    if (meta.value) meta.value = { ...meta.value, total: Math.max(0, meta.value.total - 1) }
    // Refetch so the page keeps its length and the server's order.
    void load()
  } catch (error) {
    actionError.value =
      error instanceof ApiError
        ? error.status === 404
          ? 'That task no longer exists.'
          : error.message
        : 'Could not delete the task. Try again.'
  } finally {
    deleting.value = false
  }
}

const priorityOf = (priority: string | null) => TASK_PRIORITIES.find((p) => p.value === priority) ?? null

/**
 * A task added from a filtered list belongs in the window being looked at, so
 * the default deadline is today when today is inside the filter, else the
 * window's start. It is a default, not a restriction: the field is editable.
 */
const quickAddDay = computed(() => {
  const { from, to } = state.value
  if (!from && !to) return today
  const start = from || to
  const end = to || from
  if (start <= today && today <= end) return today
  return start || today
})

/** Rows arrive once per new page of records; in-place changes never replay it. */
const reveal = useItemReveal(() => items.value.map((item) => (item as { id?: string }).id ?? '').join('|'))
reveal.follow(() => items.value)

onMounted(() => {
  state.value = readRoute()
  void load()
})
</script>

<template>
  <div class="mx-auto w-full max-w-[76rem]">
    <PlannerHeader active="tasks" summary="One list of everything you have written down.">
      <template #actions>
        <RouterLink
          to="/planner/calendar"
          class="hidden h-[var(--control-h)] items-center gap-1.5 rounded-[var(--radius-control)] border border-[color:var(--line)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] transition-colors hover:bg-[var(--ink-2)] sm:inline-flex"
        >
          <UIcon name="i-lucide-calendar-days" class="size-3.5" />
          Calendar
        </RouterLink>
      </template>
    </PlannerHeader>

    <!-- Filter strip: status chips, priority, overdue, window, sort. -->
    <div class="mt-5 space-y-3">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Status">
          <button
            v-for="status in TASK_STATUSES"
            :key="status.value"
            type="button"
            class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color] duration-150"
            :class="
              state.status.includes(status.value)
                ? 'bg-[var(--ink-12)] text-[var(--canvas)]'
                : 'bg-[var(--ink-3)] text-[var(--ink-11)] hover:bg-[var(--ink-4)] hover:text-[var(--ink-12)]'
            "
            :aria-pressed="state.status.includes(status.value)"
            @click="onStatus(status.value)"
          >
            {{ status.label }}
          </button>
          <button
            type="button"
            class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color] duration-150"
            :class="state.overdue ? 'bg-[var(--signal-wash)] text-[var(--signal)]' : 'bg-[var(--ink-3)] text-[var(--ink-11)] hover:bg-[var(--ink-4)] hover:text-[var(--ink-12)]'"
            :aria-pressed="state.overdue"
            @click="onOverdue()"
          >
            Overdue only
          </button>
        </div>

        <span class="hidden h-4 w-px bg-[var(--rule)] sm:block" aria-hidden="true"></span>

        <div class="flex items-center gap-1" role="group" aria-label="Priority">
          <button
            v-for="priority in TASK_PRIORITIES"
            :key="priority.value"
            type="button"
            class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color] duration-150"
            :class="state.priority === priority.value ? 'bg-[var(--ink-12)] text-[var(--canvas)]' : 'text-[var(--ink-10)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)]'"
            :aria-pressed="state.priority === priority.value"
            @click="write({ priority: state.priority === priority.value ? null : priority.value })"
          >
            {{ priority.label }}
          </button>
        </div>

        <div class="ml-auto flex items-center gap-2">
          <label class="sr-only" for="sort">Sort</label>
          <select
            id="sort"
            :value="state.sort"
            class="h-[var(--control-h-pill)] rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-2 pr-6 text-[length:var(--text-meta)] text-[var(--ink-12)] outline-none focus:shadow-[0_0_0_2px_var(--focus-ring)]"
            @change="write({ sort: ($event.target as HTMLSelectElement).value as TaskQueryState['sort'] })"
          >
            <option v-for="sort in TASK_SORTS" :key="sort.value" :value="sort.value">{{ sort.label }}</option>
          </select>
          <button
            v-if="filtered"
            type="button"
            class="h-[var(--control-h-pill)] rounded-full px-2.5 text-[length:var(--text-meta)] text-[var(--ink-10)] hover:bg-[var(--ink-3)] hover:text-[var(--ink-12)]"
            @click="clearAll"
          >
            Clear
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-[length:var(--text-meta)] text-[var(--ink-10)]">
        <span class="flex items-center gap-1.5">
          <UIcon name="i-lucide-calendar-range" class="size-3.5" />
          <label for="tasks-from" class="sr-only">Deadline from</label>
          <input
            id="tasks-from"
            type="date"
            :value="state.from"
            class="h-7 rounded-[var(--radius-xs)] bg-[var(--ink-3)] px-1.5 text-[length:var(--text-meta)] text-[var(--ink-12)] [color-scheme:inherit]"
            @change="write({ from: ($event.target as HTMLInputElement).value })"
          />
          <span aria-hidden="true">–</span>
          <label for="tasks-to" class="sr-only">Deadline to</label>
          <input
            id="tasks-to"
            type="date"
            :value="state.to"
            class="h-7 rounded-[var(--radius-xs)] bg-[var(--ink-3)] px-1.5 text-[length:var(--text-meta)] text-[var(--ink-12)] [color-scheme:inherit]"
            @change="write({ to: ($event.target as HTMLInputElement).value })"
          />
        </span>
        <span aria-hidden="true">·</span>
        <span>{{ label }}</span>
        <span v-if="meta" class="tnum ml-auto">{{ meta.total }} {{ meta.total === 1 ? 'task' : 'tasks' }}</span>
      </div>
    </div>

    <p
      v-if="actionError"
      class="mt-4 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2 text-[length:var(--text-body)] text-[var(--signal)]"
      role="alert"
    >
      <UIcon name="i-lucide-circle-alert" class="mt-0.5 size-4 shrink-0" />
      {{ actionError }}
    </p>

    <!-- Loading -->
    <div v-if="loading" class="mt-4" aria-busy="true" aria-live="polite">
      <SkeletonList :rows="6" variant="ruled" leading="circle" />
    </div>

    <ErrorState
      v-else-if="failed"
      class="py-10"
      title="Your tasks could not be loaded"
      :message="failureMessage"
      @retry="load"
    />

    <div v-else-if="items.length === 0" class="mt-4">
      <EmptyState
        v-if="filtered"
        icon="i-lucide-filter-x"
        title="No tasks match"
        description="The statuses, priority and window you picked leave nothing. Widen them to see your tasks again."
        action-label="Clear filters"
        @action="clearAll"
      />
      <EmptyState
        v-else
        icon="i-lucide-list-plus"
        title="Add your first task"
        description="A task is a title, a deadline and a priority. It shows up on the agenda and the calendar as soon as you add it."
      />
    </div>

    <template v-else>
      <div class="mt-4 transition-opacity duration-200" :class="refreshing ? 'opacity-60' : ''">
        <!-- Desktop table -->
        <table class="hidden w-full overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)] md:table">
          <thead>
            <tr class="border-b border-[color:var(--line)] text-left">
              <th class="w-10 py-2.5 pl-4" scope="col"><span class="sr-only">Done</span></th>
              <th class="py-2.5 pr-3 text-[length:var(--text-meta)] font-medium uppercase tracking-[0.08em] text-[var(--ink-11)]" scope="col">Task</th>
              <th class="w-28 py-2.5 pr-3 text-[length:var(--text-meta)] font-medium uppercase tracking-[0.08em] text-[var(--ink-11)]" scope="col">Priority</th>
              <th class="w-32 py-2.5 pr-3 text-[length:var(--text-meta)] font-medium uppercase tracking-[0.08em] text-[var(--ink-11)]" scope="col">Status</th>
              <th class="w-40 py-2.5 pr-3 text-[length:var(--text-meta)] font-medium uppercase tracking-[0.08em] text-[var(--ink-11)]" scope="col">Deadline</th>
              <th class="w-12 py-2.5 pr-3" scope="col"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in items"
              :key="row.id"
              :ref="reveal.row"
              class="group border-b border-[color:var(--line)] transition-colors last:border-0 hover:bg-[var(--ink-1)]"
            >
              <td class="py-3 pl-4 align-top">
                <button
                  type="button"
                  class="mt-0.5 grid size-[18px] place-items-center rounded-full border transition-[background-color,border-color,scale] duration-150 active:scale-95"
                  :class="
                    row.status === 'COMPLETED'
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                      : row.isOverdue
                        ? 'border-[var(--signal)] hover:bg-[var(--signal-wash)]'
                        : 'border-[var(--ink-8)] hover:border-[var(--ink-11)]'
                  "
                  role="checkbox"
                  :aria-checked="row.status === 'COMPLETED'"
                  :aria-label="row.status === 'COMPLETED' ? `Reopen ${row.title}` : `Complete ${row.title}`"
                  :disabled="busyId === row.id"
                  @click="toggle(row)"
                >
                  <UIcon v-if="busyId === row.id" name="i-lucide-loader-circle" class="size-3 animate-spin" />
                  <UIcon v-else-if="row.status === 'COMPLETED'" name="i-lucide-check" class="size-3" />
                </button>
              </td>
              <!-- The title shares the checkbox's line, so the row reads as one control. -->
              <td class="min-w-0 py-3 pr-3">
                <div class="flex min-w-0 items-start gap-2.5">
                  <RouterLink
                    :to="`/planner/tasks/${row.id}`"
                    class="block min-w-0 truncate text-[length:var(--text-body)] leading-[18px] text-[var(--ink-12)] group-hover:underline group-hover:decoration-[var(--ink-7)] group-hover:underline-offset-2"
                    :class="row.status === 'COMPLETED' ? 'text-[var(--ink-11)] line-through decoration-[var(--ink-7)]' : ''"
                  >
                    {{ row.title }}
                  </RouterLink>
                </div>
                <p v-if="row.description" class="mt-0.5 truncate pl-0 text-[length:var(--text-meta)] text-[var(--ink-11)]">
                  {{ row.description }}
                </p>
              </td>
              <td class="py-3 pr-3 align-top">
                <span v-if="priorityOf(row.priority)" class="inline-flex items-center gap-1.5 text-[length:var(--text-meta)] text-[var(--ink-11)]">
                  <span
                    class="size-1.5 rounded-full"
                    :class="
                      row.priority === 'HIGH' ? 'bg-[var(--signal)]' : row.priority === 'LOW' ? 'bg-[var(--ink-8)]' : 'bg-[var(--warn)]'
                    "
                  ></span>
                  {{ priorityOf(row.priority)?.label }}
                </span>
                <span v-else class="text-[length:var(--text-meta)] text-[var(--ink-11)]">None</span>
              </td>
              <td class="py-3 pr-3 align-top"><StatusPill :row="row" /></td>
              <td class="py-3 pr-4 align-top">
                <span v-if="row.dueDate" class="tnum text-[length:var(--text-meta)] text-[var(--ink-12)]">{{ shortDayLabel(row.dueDate) }}</span>
                <span v-else class="text-[length:var(--text-meta)] text-[var(--ink-11)]">No deadline</span>
                <span
                  v-if="dueHint(row)"
                  class="mt-0.5 block text-[length:var(--text-meta)]"
                  :class="row.isOverdue ? 'font-medium text-[var(--signal)]' : 'text-[var(--ink-10)]'"
                >
                  {{ dueHint(row) }}
                </span>
              </td>
              <td class="py-3 pr-3 align-top">
                <button
                  type="button"
                  class="grid size-7 place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] transition-colors hover:bg-[var(--signal-wash)] hover:text-[var(--signal)] focus-visible:text-[var(--signal)]"
                  :aria-label="`Delete ${row.title}`"
                  @click="pendingDelete = row"
                >
                  <UIcon name="i-lucide-trash-2" class="size-3.5" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>

        <!-- Phone cards -->
        <ul class="divide-y divide-[color:var(--line)] overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)] md:hidden">
          <li v-for="row in items" :key="row.id" :ref="reveal.row" class="flex items-start gap-2.5 px-3.5 py-3">
            <button
              type="button"
              class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-[background-color,border-color,scale] duration-150 active:scale-95"
              :class="
                row.status === 'COMPLETED'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                  : row.isOverdue
                    ? 'border-[var(--signal)]'
                    : 'border-[var(--ink-8)]'
              "
              role="checkbox"
              :aria-checked="row.status === 'COMPLETED'"
              :aria-label="row.status === 'COMPLETED' ? `Reopen ${row.title}` : `Complete ${row.title}`"
              :disabled="busyId === row.id"
              @click="toggle(row)"
            >
              <UIcon v-if="row.status === 'COMPLETED'" name="i-lucide-check" class="size-3" />
            </button>
            <div class="min-w-0 flex-1">
              <RouterLink
                :to="`/planner/tasks/${row.id}`"
                class="block text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]"
                :class="row.status === 'COMPLETED' ? 'line-through text-[var(--ink-10)] decoration-[var(--ink-7)]' : ''"
              >
                {{ row.title }}
              </RouterLink>
              <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--text-meta)] text-[var(--ink-10)]">
                <StatusPill :row="row" />
                <span v-if="row.dueDate" class="tnum">{{ shortDayLabel(row.dueDate) }}</span>
                <span v-else>No deadline</span>
                <span v-if="dueHint(row)" :class="row.isOverdue ? 'text-[var(--signal)]' : ''">· {{ dueHint(row) }}</span>
              </div>
            </div>
            <button
              type="button"
              class="mt-1 grid size-7 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] transition-colors hover:bg-[var(--signal-wash)] hover:text-[var(--signal)]"
              :aria-label="`Delete ${row.title}`"
              @click="pendingDelete = row"
            >
              <UIcon name="i-lucide-trash-2" class="size-3.5" />
            </button>
          </li>
        </ul>
      </div>

      <PaginationBar
        v-if="meta && meta.totalPages > 1"
        class="mt-5"
        :meta="meta"
        :model-value="state.page"
        label="Task pages"
        @update:model-value="goToPage"
      />
    </template>

    <div class="mt-6">
      <QuickAdd
        :day="quickAddDay"
        :day-label="shortDayLabel(quickAddDay)"
        placeholder="Add a task"
        @created="onCreated"
      />
    </div>

    <!-- Delete: one row at a time, confirmed once, because it cannot be undone. -->
    <Teleport to="body">
      <div v-if="pendingDelete" class="fixed inset-0 z-[60] flex items-center justify-center p-4">
        <div class="absolute inset-0 bg-[var(--rail)]/40 backdrop-blur-[2px]" @click="pendingDelete = null"></div>
        <div
          class="relative w-full max-w-[26rem] rounded-[var(--radius-sheet)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-modal)]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-task-title"
        >
          <h2 id="delete-task-title" class="text-[length:var(--text-title)] font-semibold leading-[var(--leading-title)] text-[var(--ink-12)]">
            Delete this task?
          </h2>
          <p class="mt-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            “{{ pendingDelete.title }}” will be removed from your planner. This cannot be undone.
          </p>
          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              class="h-[var(--control-h)] rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]"
              :disabled="deleting"
              @click="pendingDelete = null"
            >
              Keep it
            </button>
            <button
              type="button"
              class="inline-flex h-[var(--control-h)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--signal)] px-4 text-[length:var(--text-body)] text-white transition-[scale] duration-150 active:scale-[0.97] disabled:opacity-60"
              :disabled="deleting"
              @click="confirmRemove"
            >
              <UIcon v-if="deleting" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
              Delete
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>










