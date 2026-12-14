<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ApiError } from '@/lib/http'
import { PLANNER_LIMITS, plannerApi, TASK_PRIORITIES, type PlannerTask, type TaskPriority } from '@/lib/planner-api'

/**
 * The quick-add dock (07-planner.md §Page 1). A title, an optional note, a day
 * and a priority in one small form. The entered day is the default for the
 * focused day, so a week view can add a task without leaving the page.
 *
 * It never recomputes a rule: the server trims, defaults the priority and
 * assigns the status. A 400 lands as an inline sentence under the field.
 */
const props = withDefaults(
  defineProps<{
    /** Prefilled deadline, as a KL day key. */
    day?: string | null
    /** Label of the day the composer is anchored to, e.g. "Fri 13 Nov". */
    dayLabel?: string | null
    placeholder?: string
  }>(),
  { day: null, dayLabel: null, placeholder: 'Add a task' },
)

const emitEvents = defineEmits<{ 'created': [task: PlannerTask] }>()

/** The template's `dayLabel` is this prop, so the comparison reads from the draft. */
const anchorLabel = computed(() => props.dayLabel)

const title = ref('')
const description = ref('')
const notesOpen = ref(false)
const notes = ref<HTMLTextAreaElement | null>(null)
const dueDate = ref<string>(props.day ?? '')
const priority = ref<TaskPriority>('MEDIUM')
const open = ref(false)
const busy = ref(false)
const error = ref('')
const input = ref<HTMLInputElement | null>(null)

watch(
  () => props.day,
  (value) => {
    if (value && !open.value) dueDate.value = value
  },
)

const canSubmit = computed(() => title.value.trim().length > 0 && title.value.trim().length <= PLANNER_LIMITS.titleMax)

function reveal() {
  open.value = true
  void nextTick(() => input.value?.focus())
}

async function submit() {
  if (busy.value || !canSubmit.value) return
  busy.value = true
  error.value = ''
  try {
    const note = description.value.trim()
    const created = await plannerApi.create({
      title: title.value.trim(),
      // An unticked note is omitted; a typed note is sent trimmed.
      ...(note ? { description: note } : {}),
      dueDate: dueDate.value || null,
      priority: priority.value,
    })
    title.value = ''
    description.value = ''
    notesOpen.value = false
    dueDate.value = props.day ?? ''
    open.value = false
    emitEvents('created', created)
  } catch (caught) {
    error.value =
      caught instanceof ApiError
        ? caught.status === 400
          ? caught.message
          : caught.status === 401
            ? 'Your session ended. Sign in again.'
            : caught.status === 429
              ? 'Too many requests. Wait a moment.'
              : caught.message
        : 'Could not add the task. Try again.'
  } finally {
    busy.value = false
  }
}

function toggleNotes() {
  notesOpen.value = !notesOpen.value
  if (notesOpen.value) void nextTick(() => notes.value?.focus())
}

function dismiss() {
  if (busy.value) return
  open.value = false
  title.value = ''
  description.value = ''
  notesOpen.value = false
  error.value = ''
}
</script>

<template>
  <div class="rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
    <!-- Collapsed: one quiet row that says what it does. -->
    <button
      v-if="!open"
      type="button"
      class="flex w-full items-center gap-2.5 px-3 text-left"
      :style="{ height: 'var(--row-h)' }"
      @click="reveal"
    >
      <span class="grid size-[18px] place-items-center rounded-full border border-dashed border-[var(--ink-8)] text-[var(--ink-10)]">
        <UIcon name="i-lucide-plus" class="size-3" />
      </span>
      <span class="text-[length:var(--text-body)] text-[var(--ink-10)]">{{ placeholder }}</span>
      <kbd
        v-if="anchorLabel"
        class="ml-auto hidden rounded-[var(--radius-xs)] bg-[var(--ink-3)] px-1.5 py-0.5 text-[length:var(--text-meta)] text-[var(--ink-11)] sm:block"
      >
        {{ anchorLabel }}
      </kbd>
    </button>

    <form v-else class="p-2" @submit.prevent="submit">
      <div class="flex items-center gap-2">
        <span class="grid size-[18px] shrink-0 place-items-center rounded-full border border-[var(--ink-8)] text-[var(--ink-10)]">
          <UIcon name="i-lucide-plus" class="size-3" />
        </span>
        <input
          ref="input"
          v-model="title"
          :maxlength="PLANNER_LIMITS.titleMax"
          type="text"
          :placeholder="placeholder"
          :aria-label="placeholder"
          class="h-8 min-w-0 flex-1 rounded-[var(--radius-control)] border-0 bg-transparent px-1 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none placeholder:text-[var(--ink-11)] focus:bg-[var(--ink-2)]"
          @keydown.esc.prevent="dismiss"
        />
      </div>

      <div class="mt-1.5 pl-7">
        <button
          v-if="!notesOpen"
          type="button"
          class="flex items-center gap-1.5 text-[length:var(--text-meta)] text-[var(--ink-11)] transition-colors hover:text-[var(--ink-12)]"
          @click="toggleNotes"
        >
          <UIcon name="i-lucide-align-left" class="size-3" />
          Add a note
        </button>
        <div v-else>
          <label for="quick-add-note" class="sr-only">Description</label>
          <textarea
            id="quick-add-note"
            ref="notes"
            v-model="description"
            rows="2"
            :maxlength="PLANNER_LIMITS.descriptionMax"
            placeholder="What does done look like?"
            class="w-full resize-none rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-2.5 py-1.5 text-[length:var(--text-field)] leading-relaxed text-[var(--ink-12)] outline-none placeholder:text-[var(--ink-11)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)]"
            @keydown.esc.prevent="dismiss"
          ></textarea>
        </div>
      </div>

      <div class="mt-2 flex flex-wrap items-center gap-2 pl-7">
        <label class="flex h-7 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-2 text-[length:var(--text-meta)] text-[var(--ink-11)]">
          <UIcon name="i-lucide-calendar" class="size-3" />
          <span class="sr-only">Deadline</span>
          <input
            v-model="dueDate"
            type="date"
            class="bg-transparent text-[length:var(--text-meta)] text-[var(--ink-12)] outline-none [color-scheme:inherit]"
          />
        </label>

        <div class="flex rounded-full bg-[var(--ink-3)] p-0.5" role="group" aria-label="Priority">
          <button
            v-for="option in TASK_PRIORITIES.slice().reverse()"
            :key="option.value"
            type="button"
            class="h-6 rounded-full px-2.5 text-[length:var(--text-meta)] leading-none transition-colors duration-150"
            :class="priority === option.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
            :aria-pressed="priority === option.value"
            @click="priority = option.value"
          >
            {{ option.label }}
          </button>
        </div>

        <div class="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            class="h-7 rounded-[var(--radius-control)] px-2.5 text-[length:var(--text-meta)] text-[var(--ink-11)] transition-colors hover:bg-[var(--ink-3)]"
            @click="dismiss"
          >
            Cancel
          </button>
          <button
            type="submit"
            class="inline-flex h-7 items-center gap-1 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3 text-[length:var(--text-meta)] text-[var(--primary-fg)] transition-[background-color,scale] duration-150 ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] disabled:opacity-50"
            :disabled="!canSubmit || busy"
          >
            <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-3 animate-spin" />
            Add
          </button>
        </div>
      </div>

      <p v-if="dueDate && anchorLabel" class="mt-1.5 pl-7 text-[length:var(--text-meta)] text-[var(--ink-11)]">
        Due {{ anchorLabel }}
      </p>
      <p v-if="error" class="mt-1.5 pl-7 text-[length:var(--text-meta)] text-[var(--signal)]" role="alert">{{ error }}</p>
    </form>
  </div>
</template>
