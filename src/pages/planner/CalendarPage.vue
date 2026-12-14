<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ErrorState from '@/components/common/ErrorState.vue'
import PlannerHeader from '@/components/planner/PlannerHeader.vue'
import QuickAdd from '@/components/planner/QuickAdd.vue'
import { ApiError } from '@/lib/http'
import { plannerApi, TASK_PRIORITIES, type PlannerTask, type TaskPriority } from '@/lib/planner-api'
import {
  addDays,
  addMonths,
  clampRange,
  dayLabel,
  dayNumber,
  isDayKey,
  klDayKey,
  monthGrid,
  monthKeyOf,
  monthTitle,
  shortDayLabel,
  startOfWeek,
  weekdayLabel,
  weekDays,
} from '@/lib/planner-date'

/**
 * 07-planner.md §Page 4 — the calendar. It reads `/planner/agenda` so mentoring
 * sessions share the grid with tasks; the agenda caps a request at 62 days, so
 * a six-week range is the largest this view ever asks for.
 *
 * Month and Week are both Google Calendar's reading: a ruled sheet with a
 * sticky weekday axis, one-line entries, "+N more" per cell, a mini month for
 * moving around, and a floating create button. No drag-to-reschedule: sessions
 * are rebooked in mentoring and tasks have no optimistic move endpoint.
 *
 * The agenda row does not carry a session's clock time, only its start day, so
 * the week grid draws a task as an all-day entry and never guesses a session's
 * hour. A session's exact time is one click away, in mentoring, which owns it.
 */
const route = useRoute()
const router = useRouter()

const today = klDayKey()

type View = 'month' | 'week'

function readQuery() {
  const rawView = typeof route.query.view === 'string' ? route.query.view : ''
  const rawDate = typeof route.query.date === 'string' && isDayKey(route.query.date) ? route.query.date : today
  const rawSel = typeof route.query.sel === 'string' && isDayKey(route.query.sel) ? route.query.sel : rawDate
  return { view: (rawView === 'week' ? 'week' : 'month') as View, date: rawDate, selected: rawSel }
}

const initial = readQuery()
const view = ref<View>(initial.view)
const cursor = ref(initial.date)
const selected = ref(initial.selected)

const rows = ref<PlannerTask[]>([])
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const message = ref('')
const truncated = ref(false)
const monthMenuOpen = ref(false)

const monthKey = computed(() => monthKeyOf(view.value === 'month' ? cursor.value : selected.value))

const range = computed(() => {
  if (view.value === 'week') {
    const start = startOfWeek(cursor.value)
    return clampRange(start, addDays(start, 6))
  }
  const grid = monthGrid(monthKey.value)
  const first = grid[0] ?? `${monthKey.value}-01`
  const last = grid[grid.length - 1] ?? first
  return clampRange(first, last)
})

const weekStart = computed(() => startOfWeek(cursor.value))
const weekDates = computed(() => weekDays(weekStart.value))

function writeQuery(patch: { view?: View; date?: string; sel?: string }) {
  const next = { view: view.value, date: cursor.value, sel: selected.value, ...patch }
  const query: Record<string, string> = {}
  if (next.view !== 'month') query.view = next.view
  if (next.date !== today) query.date = next.date
  if (next.sel !== next.date) query.sel = next.sel
  void router.replace({ path: '/planner/calendar', query })
}
async function load() {
  if (rows.value.length === 0) loading.value = true
  else refreshing.value = true
  failed.value = false
  message.value = ''
  try {
    const page = await plannerApi.agenda({ from: range.value.from, to: range.value.to })
    rows.value = page.data
    truncated.value = page.meta.truncated
  } catch (error) {
    failed.value = true
    rows.value = []
    message.value =
      error instanceof ApiError && error.status === 0
        ? error.message
        : error instanceof ApiError && error.status === 429
          ? 'Too many requests. Wait a moment and try again.'
          : 'The calendar could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

/**
 * A task created from the day rail appears in its cell immediately. A deadline
 * outside the visible grid moves the grid to that day rather than dropping the
 * new task off-screen.
 */
function onCreated(task: PlannerTask) {
  if (task.dueDate && task.dueDate >= range.value.from && task.dueDate <= range.value.to) {
    if (!rows.value.some((row) => row.id === task.id)) rows.value = [...rows.value, task]
    selected.value = task.dueDate
    writeQuery({ date: cursor.value, sel: task.dueDate })
    void load()
  } else if (task.dueDate) {
    cursor.value = task.dueDate
    selected.value = task.dueDate
    writeQuery({ date: task.dueDate, sel: task.dueDate })
  } else {
    void load()
  }
}

const byDay = computed(() => {
  const map = new Map<string, PlannerTask[]>()
  for (const row of rows.value) {
    if (!row.dueDate) continue
    const list = map.get(row.dueDate) ?? []
    list.push(row)
    map.set(row.dueDate, list)
  }
  // The server ordered the agenda; the cell keeps that order.
  return map
})

function itemsOn(key: string): PlannerTask[] {
  return byDay.value.get(key) ?? []
}

function open(row: PlannerTask) {
  if (row.sourceType === 'TASK') {
    void router.push(`/planner/tasks/${row.id}`)
    return
  }
  if (row.link) void router.push(row.link)
}

function isToday(key: string) {
  return key === today
}

function pickDay(key: string) {
  cursor.value = key
  selected.value = key
  writeQuery({ date: key, sel: key })
}

function step(direction: -1 | 1) {
  if (view.value === 'month') {
    const next = addMonths(monthKey.value, direction)
    const day = `${next}-${dayNumber(cursor.value).padStart(2, '0')}`
    cursor.value = isDayKey(day) ? day : `${next}-01`
  } else {
    cursor.value = addDays(cursor.value, direction * 7)
  }
  selected.value = cursor.value
  writeQuery({ date: cursor.value, sel: cursor.value })
}

function goToday() {
  cursor.value = today
  selected.value = today
  writeQuery({ date: today, sel: today })
}

function setView(next: View) {
  view.value = next
  if (next === 'week') cursor.value = selected.value
  writeQuery({ view: next, date: cursor.value, sel: selected.value })
}

const title = computed(() =>
  view.value === 'month' ? monthTitle(monthKey.value) : `${shortDayLabel(weekStart.value)} – ${shortDayLabel(addDays(weekStart.value, 6))}`,
)

/** The mini month's grid: the same 42 cells, one month at a time. */
const miniCells = computed(() => monthGrid(monthKey.value))
const miniMonth = computed(() => monthKey.value)

function stepMini(direction: -1 | 1) {
  const next = addMonths(miniMonth.value, direction)
  cursor.value = `${next}-01`
  selected.value = `${next}-01`
  writeQuery({ date: cursor.value, sel: selected.value })
}

const selectedItems = computed(() => itemsOn(selected.value))
const selectedLabel = computed(() => dayLabel(selected.value))

/** Undated tasks are not on the grid but still exist; say so rather than hide them. */
watch(
  () => range.value.from + range.value.to,
  () => void load(),
)

watch(
  () => route.query,
  () => {
    if (route.name !== 'planner-calendar') return
    const next = readQuery()
    if (next.view === view.value && next.date === cursor.value && next.selected === selected.value) return
    view.value = next.view
    cursor.value = next.date
    selected.value = next.selected
  },
)

const CELL_PREVIEW = 3

function preview(key: string) {
  return itemsOn(key).slice(0, CELL_PREVIEW)
}

function extra(key: string) {
  return Math.max(0, itemsOn(key).length - CELL_PREVIEW)
}

const dotClass = (row: PlannerTask) => {
  if (row.sourceType === 'MENTORING_SESSION') return 'bg-[var(--accent)]'
  if (row.status === 'COMPLETED') return 'bg-[var(--ink-7)]'
  if (row.isOverdue) return 'bg-[var(--signal)]'
  const priority: TaskPriority | null = row.priority
  if (priority === 'HIGH') return 'bg-[var(--signal)]'
  if (priority === 'LOW') return 'bg-[var(--ink-8)]'
  return 'bg-[var(--warn)]'
}

const priorityOf = (priority: string | null) => TASK_PRIORITIES.find((p) => p.value === priority) ?? null

onMounted(load)
</script>

<template>
  <div class="mx-auto w-full max-w-[84rem]">
    <PlannerHeader active="calendar" summary="Tasks and booked sessions on one grid.">
      <template #actions>
        <RouterLink
          to="/planner"
          class="hidden h-[var(--control-h)] items-center gap-1.5 rounded-[var(--radius-control)] border border-[color:var(--line)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] transition-colors hover:bg-[var(--ink-2)] sm:inline-flex"
        >
          <UIcon name="i-lucide-list-todo" class="size-3.5" />
          Agenda
        </RouterLink>
      </template>
    </PlannerHeader>

    <!-- Calendar bar: navigation, title, view switch. -->
    <div class="mt-5 flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="h-[var(--control-h)] rounded-[var(--radius-control)] border border-[color:var(--line)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] transition-colors hover:bg-[var(--ink-2)]"
        @click="goToday"
      >
        Today
      </button>
      <div class="flex items-center">
        <button
          type="button"
          class="grid size-[var(--control-h)] place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]"
          :aria-label="view === 'month' ? 'Previous month' : 'Previous week'"
          @click="step(-1)"
        >
          <UIcon name="i-lucide-chevron-left" class="size-4" />
        </button>
        <button
          type="button"
          class="grid size-[var(--control-h)] place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]"
          :aria-label="view === 'month' ? 'Next month' : 'Next week'"
          @click="step(1)"
        >
          <UIcon name="i-lucide-chevron-right" class="size-4" />
        </button>
      </div>

      <button
        type="button"
        class="flex items-baseline gap-1.5 rounded-[var(--radius-control)] px-2 py-1 hover:bg-[var(--ink-2)]"
        :aria-expanded="monthMenuOpen"
        @click="monthMenuOpen = !monthMenuOpen"
      >
        <span class="text-[length:var(--text-section)] leading-[var(--leading-section)] tracking-[var(--tracking-label)] text-[var(--ink-12)]">
          {{ title }}
        </span>
        <UIcon name="i-lucide-chevron-down" class="size-4 self-center text-[var(--ink-10)]" />
      </button>

      <div class="relative">
        <div v-if="monthMenuOpen">
          <div class="fixed inset-0 z-30" @click="monthMenuOpen = false"></div>
          <div class="absolute left-0 top-full z-40 mt-1 w-64 rounded-[var(--radius-control)] bg-[var(--canvas)] p-3 shadow-[var(--shadow-menu)]">
            <div class="flex items-center justify-between">
              <button
                type="button"
                class="grid size-7 place-items-center rounded-[var(--radius-sm)] text-[var(--ink-11)] hover:bg-[var(--ink-3)]"
                aria-label="Previous month"
                @click="stepMini(-1)"
              >
                <UIcon name="i-lucide-chevron-left" class="size-3.5" />
              </button>
              <span class="text-[length:var(--text-body)] text-[var(--ink-12)]">{{ monthTitle(miniMonth) }}</span>
              <button
                type="button"
                class="grid size-7 place-items-center rounded-[var(--radius-sm)] text-[var(--ink-11)] hover:bg-[var(--ink-3)]"
                aria-label="Next month"
                @click="stepMini(1)"
              >
                <UIcon name="i-lucide-chevron-right" class="size-3.5" />
              </button>
            </div>
            <div class="mt-2 grid grid-cols-7 gap-0.5">
              <span
                v-for="day in miniCells.slice(0, 7)"
                :key="`mini-w-${day}`"
                class="grid h-6 place-items-center text-[length:var(--text-meta)] text-[var(--ink-11)]"
              >
                {{ weekdayLabel(day, 'narrow') }}
              </span>
              <button
                v-for="day in miniCells"
                :key="`mini-${day}`"
                type="button"
                class="tnum grid h-7 place-items-center rounded-full text-[length:var(--text-meta)] transition-colors"
                :class="[
                  monthKeyOf(day) !== miniMonth ? 'text-[var(--ink-8)]' : 'text-[var(--ink-12)]',
                  isToday(day) && selected === day
                    ? 'bg-[var(--primary-bg)] text-[var(--primary-fg)]'
                    : isToday(day)
                      ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]'
                      : selected === day
                        ? 'bg-[var(--ink-4)] text-[var(--ink-12)]'
                        : 'hover:bg-[var(--ink-3)]',
                ]"
                @click="pickDay(day), (monthMenuOpen = false)"
              >
                {{ dayNumber(day) }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="ml-auto flex items-center gap-3">
        <p v-if="truncated" class="hidden text-[length:var(--text-meta)] text-[var(--warn-ink)] lg:block">
          First 200 items shown
        </p>
        <div class="flex rounded-full bg-[var(--ink-3)] p-1" role="group" aria-label="Calendar view">
          <button
            type="button"
            class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-colors duration-150"
            :class="view === 'month' ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
            :aria-pressed="view === 'month'"
            @click="setView('month')"
          >
            Month
          </button>
          <button
            type="button"
            class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-colors duration-150"
            :class="view === 'week' ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
            :aria-pressed="view === 'week'"
            @click="setView('week')"
          >
            Week
          </button>
        </div>
      </div>
    </div>

    <!-- Loading -->
    <div
      v-if="loading"
      class="mt-4 overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]"
      aria-busy="true"
      aria-live="polite"
    >
      <div class="grid grid-cols-7 border-b border-[color:var(--line)]">
        <div v-for="n in 7" :key="n" class="px-3 py-2"><div class="h-3 w-10 animate-pulse rounded-[3px] bg-[var(--ink-3)]"></div></div>
      </div>
      <div v-for="week in 5" :key="week" class="grid grid-cols-7">
        <div v-for="day in 7" :key="day" class="h-24 border-b border-r border-[color:var(--line)] p-2">
          <div class="h-3 w-5 animate-pulse rounded-[3px] bg-[var(--ink-3)]"></div>
        </div>
      </div>
    </div>

    <ErrorState
      v-else-if="failed"
      class="py-10"
      title="The calendar could not be loaded"
      :message="message"
      @retry="load"
    />

    <div v-else class="mt-4 grid gap-4 transition-opacity duration-200 xl:grid-cols-[minmax(0,1fr)_18rem]" :class="refreshing ? 'opacity-60' : ''">
      <!-- ── Month ─────────────────────────────────────────────────────── -->
      <div v-if="view === 'month'" class="overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
        <div class="grid grid-cols-7 border-b border-[color:var(--line)]">
          <div
            v-for="day in miniCells.slice(0, 7)"
            :key="`head-${day}`"
            class="py-1.5 text-center text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.06em] text-[var(--ink-11)]"
          >
            <span class="hidden sm:inline">{{ weekdayLabel(day) }}</span>
            <span class="sm:hidden">{{ weekdayLabel(day, 'narrow') }}</span>
          </div>
        </div>

        <div class="grid grid-cols-7">
          <button
            v-for="day in monthGrid(monthKey)"
            :key="day"
            type="button"
            class="group/cell relative flex min-h-[6.5rem] flex-col border-r border-[color:var(--line)] px-0.5 pb-1 text-left align-top transition-colors last:border-r-0 md:min-h-[7.5rem]"
            :class="[
              monthKeyOf(day) !== monthKey ? 'bg-[var(--ink-1)]' : 'bg-[var(--surface-top)]',
              selected === day ? 'z-10 ring-[1.5px] ring-inset ring-[var(--accent)]' : 'hover:bg-[var(--ink-1)]',
            ]"
            :aria-label="`${dayLabel(day)}, ${itemsOn(day).length} items`"
            :aria-pressed="selected === day"
            @click="pickDay(day)"
          >
            <span
              class="flex items-center justify-between gap-1 border-b border-[color:var(--line)] px-1 py-1"
              :class="monthKeyOf(day) !== monthKey ? 'border-transparent' : ''"
            >
              <span
                class="tnum grid size-6 place-items-center rounded-full text-[length:var(--text-meta)]"
                :class="[
                  isToday(day) ? 'bg-[var(--primary-bg)] text-[var(--primary-fg)]' : '',
                  monthKeyOf(day) !== monthKey ? 'text-[var(--ink-11)]' : 'text-[var(--ink-12)]',
                ]"
              >
                {{ dayNumber(day) }}
              </span>
              <span v-if="itemsOn(day).length" class="tnum text-[length:var(--text-meta)] text-[var(--ink-11)]">
                {{ itemsOn(day).length }}
              </span>
            </span>

            <ul class="mt-1 min-w-0 space-y-px">
              <li
                v-for="row in preview(day)"
                :key="row.id"
                class="flex min-w-0 items-center gap-1.5 rounded-[var(--radius-xs)] px-1 py-0.5 text-[length:var(--text-meta)] leading-4 text-[var(--ink-12)] transition-colors hover:bg-[var(--ink-3)]"
                :class="row.status === 'COMPLETED' && row.sourceType === 'TASK' ? 'text-[var(--ink-11)] line-through' : ''"
                @click.stop="open(row)"
              >
                <span class="size-1.5 shrink-0 rounded-full" :class="dotClass(row)" aria-hidden="true"></span>
                <span class="truncate">{{ row.title }}</span>
                <UIcon v-if="row.sourceType === 'MENTORING_SESSION'" name="i-lucide-clock" class="ml-auto size-2.5 shrink-0 text-[var(--accent-ink)]" />
              </li>
            </ul>

            <button
              v-if="extra(day) > 0"
              type="button"
              class="mt-0.5 self-start rounded-[var(--radius-xs)] px-1 text-[length:var(--text-meta)] leading-4 text-[var(--ink-11)] hover:bg-[var(--ink-3)]"
              @click.stop="pickDay(day)"
            >
              +{{ extra(day) }} more
            </button>
          </button>
        </div>
      </div>

      <!-- ── Week ──────────────────────────────────────────────────────── -->
      <div v-else class="overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
        <div class="grid grid-cols-[2.5rem_repeat(7,minmax(0,1fr))] border-b border-[color:var(--line)]">
          <div></div>
          <button
            v-for="day in weekDates"
            :key="`w-${day}`"
            type="button"
            class="flex flex-col items-center gap-0.5 border-l border-[color:var(--line)] py-1.5 transition-colors first:border-l-0 hover:bg-[var(--ink-1)]"
            :class="selected === day ? 'bg-[var(--accent-wash)]' : ''"
            @click="pickDay(day)"
          >
            <span class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.06em] text-[var(--ink-11)]">{{ weekdayLabel(day) }}</span>
            <span
              class="tnum grid size-7 place-items-center rounded-full text-[length:var(--text-body)]"
              :class="isToday(day) ? 'bg-[var(--primary-bg)] text-[var(--primary-fg)]' : 'text-[var(--ink-12)]'"
            >
              {{ dayNumber(day) }}
            </span>
          </button>
        </div>

        <!-- The week's items, one lane per day. No hour axis: a deadline is a
             day and a session's clock time lives in mentoring, which owns it. -->
        <div class="relative grid grid-cols-[2.5rem_repeat(7,minmax(0,1fr))]">
          <div class="py-2 pr-1 text-right text-[length:var(--text-meta)] leading-4 text-[var(--ink-11)]">All day</div>
          <div
            v-for="day in weekDates"
            :key="`col-${day}`"
            class="min-h-[14rem] space-y-1 border-l border-[color:var(--line)] p-1 first:border-l-0"
            :class="selected === day ? 'bg-[var(--accent-wash)]/40' : ''"
          >
            <button
              v-for="row in itemsOn(day)"
              :key="row.id"
              type="button"
              class="flex w-full items-start gap-1 rounded-[var(--radius-xs)] px-1 py-0.5 text-left text-[length:var(--text-meta)] leading-4 text-[var(--ink-12)] transition-colors hover:bg-[var(--ink-2)]"
              :class="row.status === 'COMPLETED' && row.sourceType === 'TASK' ? 'text-[var(--ink-11)] line-through' : ''"
              @click="open(row)"
            >
              <span class="mt-1 size-1.5 shrink-0 rounded-full" :class="dotClass(row)" aria-hidden="true"></span>
              <span class="min-w-0">{{ row.title }}</span>
            </button>
            <p v-if="!itemsOn(day).length" class="px-1 py-0.5 text-[length:var(--text-meta)] text-[var(--ink-11)]">—</p>
          </div>
        </div>
      </div>

      <!-- ── Selected day rail ─────────────────────────────────────────── -->
      <aside class="order-first xl:order-none xl:sticky xl:top-20 xl:self-start">
        <div class="rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
          <div class="flex items-baseline justify-between border-b border-[color:var(--line)] px-4 py-3">
            <div>
              <p class="text-[length:var(--text-body)] text-[var(--ink-12)]">{{ selectedLabel }}</p>
              <p class="text-[length:var(--text-meta)] text-[var(--ink-10)]">
                {{ selectedItems.length }} {{ selectedItems.length === 1 ? 'item' : 'items' }}
              </p>
            </div>
            <button
              v-if="selected !== today"
              type="button"
              class="text-[length:var(--text-meta)] text-[var(--accent-ink)] hover:underline"
              @click="pickDay(today)"
            >
              Today
            </button>
          </div>

          <ul v-if="selectedItems.length" class="divide-y divide-[color:var(--line)]">
            <li
              v-for="row in selectedItems"
              :key="row.id"
              class="group flex items-start gap-2.5 px-4 py-2.5 transition-colors hover:bg-[var(--ink-1)]"
            >
              <span class="mt-1.5 size-2 shrink-0 rounded-full" :class="dotClass(row)" aria-hidden="true"></span>
              <div class="min-w-0 flex-1">
                <button type="button" class="block w-full truncate text-left text-[length:var(--text-body)] text-[var(--ink-12)]" @click="open(row)">
                  {{ row.title }}
                </button>
                <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[length:var(--text-meta)] text-[var(--ink-10)]">
                  <span v-if="row.sourceType === 'MENTORING_SESSION'">Session</span>
                  <span v-else-if="priorityOf(row.priority)">{{ priorityOf(row.priority)?.label }}</span>
                  <span v-else>Task</span>
                  <span v-if="row.status !== 'TODO' && row.sourceType === 'TASK'" aria-hidden="true">·</span>
                  <span v-if="row.status !== 'TODO' && row.sourceType === 'TASK'">
                    {{ row.status === 'COMPLETED' ? 'Completed' : 'In progress' }}
                  </span>
                  <span v-if="row.isOverdue" class="font-medium text-[var(--signal)]">· Overdue</span>
                </p>
              </div>
            </li>
          </ul>

          <p v-else class="px-4 py-6 text-center text-[length:var(--text-meta)] text-[var(--ink-10)]">
            Nothing scheduled.
          </p>

          <div class="border-t border-[color:var(--line)] p-2">
            <QuickAdd :day="selected" :day-label="shortDayLabel(selected)" placeholder="Add a task on this day" @created="onCreated" />
          </div>
        </div>

        <p class="mt-3 px-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          Tasks carry a deadline day and sessions their start day. Reschedule a session in mentoring; drag on the grid is not offered.
        </p>
      </aside>
    </div>

    <div v-if="!loading && !failed" class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[length:var(--text-meta)] text-[var(--ink-10)]">
      <span class="flex items-center gap-1.5"><span class="size-2 rounded-full bg-[var(--warn)]"></span>Task</span>
      <span class="flex items-center gap-1.5"><span class="size-2 rounded-full bg-[var(--accent)]"></span>Mentoring session</span>
      <span class="flex items-center gap-1.5"><span class="size-2 rounded-full bg-[var(--signal)]"></span>Overdue or high</span>
      <span class="flex items-center gap-1.5"><span class="size-2 rounded-full bg-[var(--ink-7)]"></span>Completed</span>
      <RouterLink to="/planner/tasks" class="ml-auto hover:text-[var(--ink-12)]">Tasks without a deadline →</RouterLink>
    </div>
  </div>
</template>
