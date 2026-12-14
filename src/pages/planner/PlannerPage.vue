<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SkeletonList from '@/components/common/SkeletonList.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PlannerHeader from '@/components/planner/PlannerHeader.vue'
import PlannerRow from '@/components/planner/PlannerRow.vue'
import { useItemReveal } from '@/composables/useMotion'
import QuickAdd from '@/components/planner/QuickAdd.vue'
import { ApiError } from '@/lib/http'
import { dueHint, plannerApi, type PlannerTask } from '@/lib/planner-api'
import { addDays, dayLabel, dayMonthTitle, isDayKey, klDayKey, monthKeyOf } from '@/lib/planner-date'

/**
 * 07-planner.md §Page 1 — the unified agenda. Tasks and mentoring sessions are
 * merged server-side at read time, so this page groups and renders, never
 * computes. The range lives in the URL; a refresh keeps the same window.
 */
const route = useRoute()
const router = useRouter()

const today = klDayKey()

interface Range {
  from: string
  to: string
}

function readRange(): Range {
  const rawFrom = typeof route.query.from === 'string' ? route.query.from : ''
  const rawTo = typeof route.query.to === 'string' ? route.query.to : ''
  const from = isDayKey(rawFrom) ? rawFrom : addDays(today, -7)
  const to = isDayKey(rawTo) ? rawTo : addDays(today, 30)
  return { from, to }
}

const range = ref<Range>(readRange())
const rows = ref<PlannerTask[]>([])
const truncated = ref(false)
const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const failureMessage = ref('')
const busyId = ref<string | null>(null)
const focusedDay = ref<string | null>(null)

const PRESETS = [
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'next', label: 'Next 30 days' },
] as const

type PresetKey = (typeof PRESETS)[number]['key']

function presetRange(key: PresetKey): Range {
  if (key === 'week') return { from: today, to: addDays(today, 6) }
  if (key === 'month') {
    const month = monthKeyOf(today)
    return { from: `${month}-01`, to: monthEnd(month) }
  }
  return { from: today, to: addDays(today, 30) }
}

const activePreset = computed<PresetKey | null>(() => {
  for (const preset of PRESETS) {
    const candidate = presetRange(preset.key)
    if (candidate.from === range.value.from && candidate.to === range.value.to) return preset.key
  }
  return null
})

function selectPreset(key: PresetKey) {
  const next = presetRange(key)
  void router.replace({ path: '/planner', query: { from: next.from, to: next.to } })
}

function shiftWindow(weeks: number) {
  const next = { from: addDays(range.value.from, weeks * 7), to: addDays(range.value.to, weeks * 7) }
  void router.replace({ path: '/planner', query: { from: next.from, to: next.to } })
}

function onFromInput(value: string) {
  if (!isDayKey(value)) return
  void router.replace({ path: '/planner', query: { from: value, to: range.value.to } })
}

function onToInput(value: string) {
  if (!isDayKey(value)) return
  void router.replace({ path: '/planner', query: { from: range.value.from, to: value } })
}

async function load() {
  if (rows.value.length === 0) loading.value = true
  else refreshing.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    const page = await plannerApi.agenda({ from: range.value.from, to: range.value.to })
    rows.value = page.data
    truncated.value = page.meta.truncated
  } catch (error) {
    failed.value = true
    rows.value = []
    failureMessage.value =
      error instanceof ApiError && error.status === 0
        ? error.message
        : error instanceof ApiError && error.status === 429
          ? 'Too many requests. Wait a moment and try again.'
          : 'The agenda could not be loaded. Try again.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function syncFromRoute() {
  const next = readRange()
  if (next.from === range.value.from && next.to === range.value.to) return
  range.value = next
  void load()
}

/**
 * A task the composer just created. If its deadline falls inside the visible
 * window it is merged straight away, so an added task appears at once; otherwise
 * the range is moved to include the new deadline rather than leaving the
 * visitor on a window where nothing happened.
 */
function onCreated(task: PlannerTask) {
  if (task.dueDate && (task.dueDate < range.value.from || task.dueDate > range.value.to)) {
    const next = { from: addDays(task.dueDate, -7), to: addDays(task.dueDate, 30) }
    void router.replace({ path: '/planner', query: { from: next.from, to: next.to } })
    return
  }
  if (!rows.value.some((row) => row.id === task.id)) {
    rows.value = [...rows.value, task].sort((a, b) => {
      if (!a.dueDate) return 1
      if (!b.dueDate) return -1
      return a.dueDate === b.dueDate ? a.title.localeCompare(b.title) : a.dueDate < b.dueDate ? -1 : 1
    })
  }
  void load()
}

watch(
  () => route.query,
  () => {
    if (route.name === 'planner') syncFromRoute()
  },
)

/**
 * Grouping is a render concern, not a rule: the server already ordered the
 * list. A day with nothing on it is not a group — an agenda of empty days is
 * noise, so the page shows the days that hold something plus today.
 */
const groups = computed(() => {
  const map = new Map<string, PlannerTask[]>()
  for (const row of rows.value) {
    const key = row.dueDate ?? ''
    const list = map.get(key) ?? []
    list.push(row)
    map.set(key, list)
  }
  // Undated tasks are genuinely part of the plan; they get one closing group.
  if (map.has('')) {
    map.set('', map.get('') ?? [])
  }
  const out = [...map.entries()]
    .filter(([key]) => key !== '')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, list]) => ({ key, list, undated: false }))
  if (map.has('')) out.push({ key: '', list: map.get('') ?? [], undated: true })
  return out
})

const isEmpty = computed(() => !loading.value && !failed.value && rows.value.length === 0)

const openCount = computed(() => rows.value.filter((row) => row.sourceType === 'TASK' && row.status !== 'COMPLETED').length)
const overdueCount = computed(() => rows.value.filter((row) => row.isOverdue).length)
const sessionCount = computed(() => rows.value.filter((row) => row.sourceType === 'MENTORING_SESSION').length)

function dayMeta(key: string) {
  if (key === today) return 'Today'
  if (key === addDays(today, 1)) return 'Tomorrow'
  return null
}

function defaultDay(): string {
  if (focusedDay.value) return focusedDay.value
  if (range.value.from <= today && today <= range.value.to) return today
  return range.value.from
}

const contextOf = (row: PlannerTask) => (row.sourceType === 'MENTORING_SESSION' ? row.description : null)

/** Completing from the agenda is optimistic: the tick lands now, the server confirms. */
async function toggle(row: PlannerTask) {
  if (!row.editable || busyId.value) return
  busyId.value = row.id
  const previous = rows.value
  const next = row.status === 'COMPLETED' ? 'TODO' : 'COMPLETED'
  rows.value = rows.value.map((item) => (item.id === row.id ? { ...item, status: next } : item))
  try {
    const updated = await plannerApi.update(row.id, { status: next })
    rows.value = rows.value.map((item) => (item.id === row.id ? updated : item))
  } catch (error) {
    rows.value = previous
    if (error instanceof ApiError && error.status === 404) {
      void load()
    }
  } finally {
    busyId.value = null
  }
}

/** The last day of the month a key belongs to  read from the UTC stand-in, not the zone. */
function monthEnd(month: string): string {
  const [year = 1970, index = 1] = month.split('-').map((part) => Number(part))
  return `${month}-${String(new Date(Date.UTC(year, index, 0)).getUTCDate()).padStart(2, '0')}`
}

/** Rows arrive once per new page of records; in-place changes never replay it. */
const reveal = useItemReveal(() => rows.value.map((row) => row.sourceType + ":" + row.id).join("|"))
reveal.follow(() => rows.value)

onMounted(() => {
  range.value = readRange()
  void load()
})
</script>

<template>
  <div class="mx-auto w-full max-w-[76rem]">
    <PlannerHeader
      active="agenda"
      summary="Everything you owe and every session booked."
    >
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

    <!-- Range: presets, an exact window, and the week stepper. -->
    <div class="mt-5 flex flex-wrap items-center gap-2">
      <div class="flex rounded-full bg-[var(--ink-3)] p-1" role="group" aria-label="Date range">
        <button
          v-for="preset in PRESETS"
          :key="preset.key"
          type="button"
          class="h-[var(--control-h-pill)] rounded-full px-3 text-[length:var(--text-meta)] leading-none transition-[background-color,color] duration-150"
          :class="activePreset === preset.key ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
          :aria-pressed="activePreset === preset.key"
          @click="selectPreset(preset.key)"
        >
          {{ preset.label }}
        </button>
      </div>

      <div class="flex items-center rounded-[var(--radius-control)] border border-[color:var(--line)]">
        <button
          type="button"
          class="grid size-[var(--control-h)] place-items-center rounded-l-[var(--radius-control)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]"
          aria-label="Previous week"
          @click="shiftWindow(-1)"
        >
          <UIcon name="i-lucide-chevron-left" class="size-4" />
        </button>
        <span class="tnum px-2 text-[length:var(--text-meta)] text-[var(--ink-11)]">
          {{ dayLabel(range.from) }} to {{ dayLabel(range.to) }}
        </span>
        <button
          type="button"
          class="grid size-[var(--control-h)] place-items-center rounded-r-[var(--radius-control)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]"
          aria-label="Next week"
          @click="shiftWindow(1)"
        >
          <UIcon name="i-lucide-chevron-right" class="size-4" />
        </button>
      </div>

      <div class="flex items-center gap-1.5 text-[length:var(--text-meta)] text-[var(--ink-10)]">
        <label class="sr-only" for="range-from">From</label>
        <input
          id="range-from"
          type="date"
          :value="range.from"
          :aria-label="`From ${range.from}`"
          class="h-[var(--control-h)] rounded-[var(--radius-control)] border border-[color:var(--line)] bg-transparent px-2 text-[length:var(--text-meta)] text-[var(--ink-12)] [color-scheme:inherit]"
          @change="onFromInput(($event.target as HTMLInputElement).value)"
        />
        <span aria-hidden="true">→</span>
        <label class="sr-only" for="range-to">To</label>
        <input
          id="range-to"
          type="date"
          :value="range.to"
          :aria-label="`To ${range.to}`"
          class="h-[var(--control-h)] rounded-[var(--radius-control)] border border-[color:var(--line)] bg-transparent px-2 text-[length:var(--text-meta)] text-[var(--ink-12)] [color-scheme:inherit]"
          @change="onToInput(($event.target as HTMLInputElement).value)"
        />
      </div>

      <button
        v-if="activePreset !== 'next'"
        type="button"
        class="ml-auto h-[var(--control-h)] rounded-[var(--radius-control)] px-2.5 text-[length:var(--text-meta)] text-[var(--ink-10)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
        @click="selectPreset('next')"
      >
        Jump to today
      </button>
    </div>

    <p
      v-if="truncated"
      class="mt-4 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--warn-wash)] px-3 py-2 text-[length:var(--text-body)] text-[var(--warn-ink)]"
      role="status"
    >
      <UIcon name="i-lucide-scissors" class="mt-0.5 size-4 shrink-0" />
      Showing the first 200 items; narrow the date range to see them all.
    </p>

    <div class="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <section class="min-w-0">
        <!-- Loading skeleton -->
        <div v-if="loading" aria-busy="true" aria-live="polite">
          <SkeletonList :rows="6" variant="ruled" leading="circle" />
        </div>


        <ErrorState
          v-else-if="failed"
          title="The agenda could not be loaded"
          :message="failureMessage"
          @retry="load"
        />

        <div v-else-if="isEmpty">
          <EmptyState
            icon="i-lucide-calendar-check"
            title="Nothing on the agenda"
            description="Add a task below, or widen the date range. Mentoring sessions appear here automatically once they are booked."
          />
        </div>

        <div v-else class="space-y-7 transition-opacity duration-200" :class="refreshing ? 'opacity-60' : ''">
          <section v-for="group in groups" :key="group.key || 'undated'" class="agenda-day">
            <h2 class="flex items-baseline gap-2.5">
              <span class="text-[length:var(--text-title)] font-semibold leading-[var(--leading-title)] text-[var(--ink-12)]">
                {{ group.undated ? 'No deadline' : dayLabel(group.key) }}
              </span>
              <span v-if="group.undated" class="text-[length:var(--text-meta)] text-[var(--ink-10)]">Undated tasks</span>
              <span
                v-else-if="dayMeta(group.key)"
                class="rounded-full px-2 py-0.5 text-[length:var(--text-meta)] leading-none"
                :class="group.key === today ? 'bg-[var(--accent-wash)] text-[var(--accent-ink)]' : 'bg-[var(--ink-3)] text-[var(--ink-11)]'"
              >
                {{ dayMeta(group.key) }}
              </span>
              <span class="tnum ml-auto text-[length:var(--text-meta)] text-[var(--ink-11)]">
                {{ group.list.length }} {{ group.list.length === 1 ? 'item' : 'items' }}
              </span>
            </h2>

            <ul class="mt-2 divide-y divide-[color:var(--line)] overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
              <li v-for="row in group.list" :key="`${row.sourceType}-${row.id}`" :ref="reveal.row">
                <PlannerRow
                  :row="row"
                  :context="contextOf(row)"
                  :hint="dueHint(row)"
                  :busy="busyId === row.id"
                  @toggle="toggle(row)"
                />
              </li>
            </ul>
          </section>
        </div>
      </section>

      <!-- The rail: the window's facts, the quick add, and what is coming. -->
      <aside class="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
          <p class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.1em] text-[var(--ink-11)]">In this window</p>
          <dl class="mt-3 space-y-2.5">
            <div class="flex items-baseline justify-between">
              <dt class="text-[length:var(--text-body)] text-[var(--ink-11)]">Open tasks</dt>
              <dd class="tnum text-[length:var(--text-title)] text-[var(--ink-12)]">{{ openCount }}</dd>
            </div>
            <div class="flex items-baseline justify-between">
              <dt class="text-[length:var(--text-body)] text-[var(--ink-11)]">Overdue</dt>
              <dd class="tnum text-[length:var(--text-title)]" :class="overdueCount ? 'text-[var(--signal)]' : 'text-[var(--ink-12)]'">
                {{ overdueCount }}
              </dd>
            </div>
            <div class="flex items-baseline justify-between">
              <dt class="text-[length:var(--text-body)] text-[var(--ink-11)]">Sessions</dt>
              <dd class="tnum text-[length:var(--text-title)] text-[var(--ink-12)]">{{ sessionCount }}</dd>
            </div>
          </dl>
          <p class="mt-3 border-t border-[color:var(--line)] pt-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            {{ dayMonthTitle(range.from) }} to {{ dayMonthTitle(range.to) }}
          </p>
        </div>

        <QuickAdd
          :day="defaultDay()"
          :day-label="focusedDay ? dayLabel(focusedDay) : 'Today'"
          placeholder="Add a task"
          @created="onCreated"
        />
      </aside>
    </div>
  </div>
</template>

<style scoped>
/* The agenda is a ruled sheet: each day is a section, never a card inside a card. */
.agenda-day + .agenda-day {
  position: relative;
}
</style>




