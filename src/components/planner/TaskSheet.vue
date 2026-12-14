<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError } from '@/lib/http'
import {
  buildTaskPatch,
  PLANNER_LIMITS,
  plannerApi,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type PlannerTask,
  type TaskPriority,
  type TaskStatus,
} from '@/lib/planner-api'
import { dayLabel } from '@/lib/planner-date'

/**
 * One task, seen as a sheet. The title is the heading and an editable field at
 * once, and it sits on one line with the control that moves it, so the name of
 * the task and the act of advancing it read as one row. Status is a single
 * button driven by the lifecycle (07-planner.md §Page 3): Start, Complete,
 * Reopen, never a dropdown of illegal jumps.
 */
const props = defineProps<{ task: PlannerTask }>()
const emit = defineEmits<{ updated: [task: PlannerTask] }>()

const router = useRouter()

const row = ref<PlannerTask>(props.task)
const busy = ref<'status' | 'save' | 'delete' | null>(null)
const error = ref('')
const confirmDelete = ref(false)
const menuOpen = ref(false)

const done = computed(() => row.value.status === 'COMPLETED')

const titleDraft = ref(props.task.title)
const descriptionDraft = ref(props.task.description ?? '')
const priorityDraft = ref<TaskPriority>(props.task.priority ?? 'MEDIUM')
const dueDraft = ref(props.task.dueDate ?? '')

const titleDirty = computed(() => titleDraft.value.trim() !== row.value.title)
const descriptionDirty = computed(() => (descriptionDraft.value.trim() || '') !== (row.value.description ?? ''))
const priorityDirty = computed(() => priorityDraft.value !== row.value.priority)
const dueDirty = computed(() => (dueDraft.value || null) !== row.value.dueDate)
const dirty = computed(() => titleDirty.value || descriptionDirty.value || priorityDirty.value || dueDirty.value)

const statusAction = computed(() => {
  if (row.value.status === 'TODO') return { to: 'IN_PROGRESS' as TaskStatus, label: 'Start', icon: 'i-lucide-play' }
  if (row.value.status === 'IN_PROGRESS') return { to: 'COMPLETED' as TaskStatus, label: 'Complete', icon: 'i-lucide-check' }
  return { to: 'TODO' as TaskStatus, label: 'Reopen', icon: 'i-lucide-rotate-ccw' }
})

const statusLabel = computed(() => TASK_STATUSES.find((s) => s.value === row.value.status)?.label ?? row.value.status)
const priorityLabel = computed(() => TASK_PRIORITIES.find((p) => p.value === row.value.priority)?.label ?? '—')

function applyStatus(next: TaskStatus) {
  if (busy.value) return
  busy.value = 'status'
  error.value = ''
  void plannerApi
    .update(row.value.id, { status: next })
    .then((updated) => {
      row.value = updated
      titleDraft.value = updated.title
      descriptionDraft.value = updated.description ?? ''
      priorityDraft.value = updated.priority ?? 'MEDIUM'
      dueDraft.value = updated.dueDate ?? ''
      emit('updated', updated)
    })
    .catch((caught) => {
      error.value =
        caught instanceof ApiError
          ? caught.status === 404
            ? 'This task no longer exists.'
            : caught.message
          : 'That change did not go through.'
    })
    .finally(() => {
      busy.value = null
    })
}

async function save() {
  if (!dirty.value || busy.value) return
  if (titleDraft.value.trim().length === 0) {
    error.value = 'A task needs a title.'
    return
  }
  busy.value = 'save'
  error.value = ''
  try {
    const patch = buildTaskPatch(row.value, {
      title: titleDraft.value,
      description: descriptionDraft.value,
      priority: priorityDraft.value,
      dueDate: dueDraft.value,
    })
    const updated = await plannerApi.update(row.value.id, patch)
    row.value = updated
    titleDraft.value = updated.title
    descriptionDraft.value = updated.description ?? ''
    priorityDraft.value = updated.priority ?? 'MEDIUM'
    dueDraft.value = updated.dueDate ?? ''
    emit('updated', updated)
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 404) {
      error.value = 'This task no longer exists.'
    } else if (caught instanceof ApiError && caught.status === 400) {
      error.value = caught.message
    } else {
      error.value = 'Could not save. Try again.'
    }
  } finally {
    busy.value = null
  }
}

function reset() {
  titleDraft.value = row.value.title
  descriptionDraft.value = row.value.description ?? ''
  priorityDraft.value = row.value.priority ?? 'MEDIUM'
  dueDraft.value = row.value.dueDate ?? ''
  error.value = ''
}

async function remove() {
  busy.value = 'delete'
  error.value = ''
  try {
    await plannerApi.remove(row.value.id)
    confirmDelete.value = false
    void router.push('/planner/tasks')
  } catch (caught) {
    error.value = caught instanceof ApiError ? caught.message : 'Could not delete the task.'
    busy.value = null
  }
}
</script>

<template>
  <article class="rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
    <!-- Header: title, status and actions on one line; the meta sits under it. -->
    <div class="border-b border-[color:var(--line)] px-5 py-4 sm:px-6">
      <div class="flex items-center gap-3">
        <textarea
          v-model="titleDraft"
          rows="1"
          :maxlength="PLANNER_LIMITS.titleMax"
          aria-label="Task title"
          class="min-w-0 flex-1 resize-none self-center bg-transparent text-[length:var(--text-section)] font-semibold leading-[var(--leading-section)] tracking-[var(--tracking-label)] text-[var(--ink-12)] outline-none placeholder:text-[var(--ink-11)] focus:bg-[var(--ink-2)] focus:px-1"
          :class="done ? 'line-through decoration-[var(--ink-7)]' : ''"
          @keydown.enter.prevent="save"
        ></textarea>

        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            class="inline-flex h-[var(--control-h)] items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] transition-[background-color,scale] duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
            :class="
              row.status === 'IN_PROGRESS'
                ? 'bg-[var(--primary-bg)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] hover:bg-[var(--primary-hover)]'
                : 'border border-[color:var(--line)] text-[var(--ink-12)] hover:bg-[var(--ink-2)]'
            "
            :disabled="busy !== null"
            @click="applyStatus(statusAction.to)"
          >
            <UIcon v-if="busy === 'status'" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            <UIcon v-else :name="statusAction.icon" class="size-3.5" />
            <span class="hidden sm:inline">{{ statusAction.label }}</span>
            <span class="sr-only sm:hidden">{{ statusAction.label }}</span>
          </button>

          <div class="relative">
            <button
              type="button"
              class="grid size-[var(--control-h)] place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
              aria-label="More actions"
              :aria-expanded="menuOpen"
              @click="menuOpen = !menuOpen"
            >
              <UIcon name="i-lucide-ellipsis" class="size-4" />
            </button>
            <template v-if="menuOpen">
              <div class="fixed inset-0 z-30" @click="menuOpen = false"></div>
              <div class="absolute right-0 top-full z-40 mt-1 w-48 rounded-[var(--radius-control)] bg-[var(--canvas)] p-1 shadow-[var(--shadow-menu)]">
                <button
                  type="button"
                  class="flex h-8 w-full items-center gap-2 rounded-[var(--radius-sm)] px-2.5 text-left text-[length:var(--text-body)] text-[var(--signal)] transition-colors hover:bg-[var(--signal-wash)]"
                  @click="(menuOpen = false), (confirmDelete = true)"
                >
                  <UIcon name="i-lucide-trash-2" class="size-3.5" />
                  Delete task
                </button>
              </div>
            </template>
          </div>
        </div>
      </div>

      <p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        <span>{{ statusLabel }}</span>
        <span aria-hidden="true">·</span>
        <span>{{ priorityLabel }} priority</span>
        <template v-if="row.completedAt">
          <span aria-hidden="true">·</span>
          <span>Completed {{ dayLabel(row.completedAt.slice(0, 10)) }}</span>
        </template>
      </p>
    </div>

    <!-- Fields: what the task is about and when it is owed. -->
    <div class="grid gap-x-6 gap-y-5 px-5 py-5 sm:px-6 md:grid-cols-[minmax(0,1fr)_15rem]">
      <div class="min-w-0">
        <label for="task-description" class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.1em] text-[var(--ink-11)]">
          Description
        </label>
        <textarea
          id="task-description"
          v-model="descriptionDraft"
          rows="6"
          :maxlength="PLANNER_LIMITS.descriptionMax"
          placeholder="What does done look like?"
          class="mt-2 w-full resize-y rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 py-2.5 text-[length:var(--text-field)] leading-relaxed text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] duration-150 placeholder:text-[var(--ink-11)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
        ></textarea>
        <p class="mt-1 text-right text-[length:var(--text-meta)] text-[var(--ink-11)]">
          <span class="tnum">{{ descriptionDraft.length }}</span> / {{ PLANNER_LIMITS.descriptionMax }}
        </p>
      </div>

      <dl class="space-y-4">
        <div>
          <dt class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.1em] text-[var(--ink-11)]">Deadline</dt>
          <dd class="mt-2 flex items-center gap-2">
            <input
              v-model="dueDraft"
              type="date"
              class="h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-2.5 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none [color-scheme:inherit] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
              aria-label="Deadline"
            />
            <button
              v-if="dueDraft"
              type="button"
              class="grid size-[var(--control-h)] shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--ink-11)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
              aria-label="Clear deadline"
              @click="dueDraft = ''"
            >
              <UIcon name="i-lucide-x" class="size-3.5" />
            </button>
          </dd>
          <dd v-if="row.dueDate" class="mt-2 flex items-center gap-2 text-[length:var(--text-meta)] text-[var(--ink-11)]">
            <UIcon :name="row.isOverdue ? 'i-lucide-alarm-clock' : 'i-lucide-calendar'" class="size-3.5" />
            <span :class="row.isOverdue ? 'font-medium text-[var(--signal)]' : ''">
              {{ dayLabel(row.dueDate) }}
              <template v-if="row.isOverdue">— overdue</template>
            </span>
          </dd>
        </div>

        <div>
          <dt class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.1em] text-[var(--ink-11)]">Priority</dt>
          <dd class="mt-2">
            <div class="flex rounded-[var(--radius-control)] bg-[var(--ink-3)] p-0.5" role="group" aria-label="Priority">
              <button
                v-for="option in TASK_PRIORITIES"
                :key="option.value"
                type="button"
                class="h-7 flex-1 rounded-[var(--radius-sm)] text-[length:var(--text-meta)] leading-none transition-colors duration-150"
                :class="priorityDraft === option.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
                :aria-pressed="priorityDraft === option.value"
                @click="priorityDraft = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </dd>
        </div>
      </dl>
    </div>

    <p v-if="error" class="mx-5 mb-4 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--signal-wash)] px-3 py-2 text-[length:var(--text-body)] text-[var(--signal)] sm:mx-6" role="alert">
      <UIcon name="i-lucide-circle-alert" class="mt-0.5 size-4 shrink-0" />
      {{ error }}
    </p>

    <!-- Save row: only present when there is something to save. -->
    <div
      v-if="dirty"
      class="flex flex-wrap items-center justify-end gap-2 border-t border-[color:var(--line)] px-5 py-3 sm:px-6"
    >
      <button
        type="button"
        class="h-[var(--control-h)] rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]"
        :disabled="busy !== null"
        @click="reset"
      >
        Discard
      </button>
      <button
        type="button"
        class="inline-flex h-[var(--control-h)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-4 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[background-color,scale] duration-150 ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] disabled:opacity-60"
        :disabled="busy !== null"
        @click="save"
      >
        <UIcon v-if="busy === 'save'" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
        Save changes
      </button>
    </div>

    <p class="border-t border-[color:var(--line)] px-5 py-3 text-[length:var(--text-meta)] text-[var(--ink-11)] sm:px-6">
      Moving a deadline resets its reminder, so this task will be announced again the day before.
    </p>
  </article>

  <!-- Delete: the one destructive act, confirmed once. -->
  <Teleport to="body">
    <div v-if="confirmDelete" class="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-[var(--rail)]/40 backdrop-blur-[2px]" @click="confirmDelete = false"></div>
      <div class="relative w-full max-w-[26rem] rounded-[var(--radius-sheet)] bg-[var(--surface-top)] p-5 shadow-[var(--shadow-modal)]" role="dialog" aria-modal="true" aria-labelledby="delete-title">
        <h2 id="delete-title" class="text-[length:var(--text-title)] font-semibold leading-[var(--leading-title)] text-[var(--ink-12)]">
          Delete this task?
        </h2>
        <p class="mt-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          "{{ row.title }}" will be removed from your planner. This cannot be undone.
        </p>
        <div class="mt-5 flex justify-end gap-2">
          <button
            type="button"
            class="h-[var(--control-h)] rounded-[var(--radius-control)] px-3 text-[length:var(--text-body)] text-[var(--ink-11)] hover:bg-[var(--ink-2)]"
            :disabled="busy === 'delete'"
            @click="confirmDelete = false"
          >
            Keep it
          </button>
          <button
            type="button"
            class="inline-flex h-[var(--control-h)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--signal)] px-4 text-[length:var(--text-body)] text-white transition-[scale] duration-150 active:scale-[0.97] disabled:opacity-60"
            :disabled="busy === 'delete'"
            @click="remove"
          >
            <UIcon v-if="busy === 'delete'" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            Delete
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
