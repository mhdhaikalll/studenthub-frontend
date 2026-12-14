<script setup lang="ts">
import { computed } from 'vue'
import { TASK_PRIORITIES, type TaskPriority } from '@/lib/planner-api'

/**
 * One row of the planner, wherever it appears: the agenda, a calendar cell, the
 * task table. A task carries a checkbox that advances its status; a derived
 * session carries a calendar glyph and an "Open in mentoring" link, because
 * `editable: false` means PATCH would 404 (07-planner.md §0).
 */
const props = withDefaults(
  defineProps<{
    row: {
      id: string
      sourceType: string
      title: string
      description: string | null
      dueDate: string | null
      priority: TaskPriority | null
      status: string
      isOverdue: boolean
      editable: boolean
      link: string | null
    }
    /** Shown under the title on the agenda: the workspace a session belongs to. */
    context?: string | null
    /** The "in 2 days" / "3 days overdue" line, passed in from the server's numbers. */
    hint?: string | null
    /** A right-hand time label, used by the calendar. */
    time?: string | null
    compact?: boolean
    busy?: boolean
  }>(),
  { context: null, hint: null, time: null, compact: false, busy: false },
)

const emit = defineEmits<{ toggle: [] }>()

const isTask = computed(() => props.row.sourceType === 'TASK')
const done = computed(() => props.row.status === 'COMPLETED')
const priority = computed(() => TASK_PRIORITIES.find((p) => p.value === props.row.priority) ?? null)
</script>

<template>
  <div
    class="group/row flex items-start gap-3 px-3 py-2.5 transition-colors duration-150"
    :class="done ? 'text-[var(--ink-10)]' : ''"
  >
    <!-- Task: the one inline verb. Session: a glyph, because it is not ours. -->
    <button
      v-if="isTask && row.editable"
      type="button"
      class="mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border transition-[background-color,border-color,scale] duration-150 ease-[var(--ease-out)] active:scale-95"
      :class="
        done
          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
          : row.isOverdue
            ? 'border-[var(--signal)] hover:bg-[var(--signal-wash)]'
            : 'border-[var(--ink-8)] hover:border-[var(--ink-11)]'
      "
      :disabled="busy"
      :aria-label="done ? `Reopen ${row.title}` : `Complete ${row.title}`"
      :aria-checked="done"
      role="checkbox"
      @click.stop="emit('toggle')"
    >
      <UIcon v-if="busy" name="i-lucide-loader-circle" class="size-3 animate-spin" />
      <UIcon v-else-if="done" name="i-lucide-check" class="size-3" />
    </button>
    <span
      v-else
      class="mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full bg-[var(--accent-wash)] text-[var(--accent-ink)]"
      aria-hidden="true"
    >
      <UIcon name="i-lucide-calendar-clock" class="size-3" />
    </span>

    <div class="min-w-0 flex-1">
      <RouterLink
        v-if="isTask"
        :to="`/planner/tasks/${row.id}`"
        class="block truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] hover:underline hover:decoration-[var(--ink-7)] hover:underline-offset-2"
        :class="done ? 'line-through decoration-[var(--ink-7)]' : ''"
      >
        {{ row.title }}
      </RouterLink>
      <a
        v-else-if="row.link"
        :href="row.link"
        class="block truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] hover:underline hover:decoration-[var(--ink-7)] hover:underline-offset-2"
      >
        {{ row.title }}
      </a>
      <span v-else class="block truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
        {{ row.title }}
      </span>

      <div
        v-if="!compact"
        class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
      >
        <span v-if="context" class="truncate">{{ context }}</span>
        <span v-if="context && priority" aria-hidden="true">·</span>
        <span v-if="priority" class="inline-flex items-center gap-1.5">
          <span
            class="size-1.5 rounded-full"
            :class="
              priority.value === 'HIGH'
                ? 'bg-[var(--signal)]'
                : priority.value === 'LOW'
                  ? 'bg-[var(--ink-8)]'
                  : 'bg-[var(--warn)]'
            "
            aria-hidden="true"
          ></span>
          {{ priority.label }}
        </span>
        <span v-if="hint" :class="row.isOverdue ? 'font-medium text-[var(--signal)]' : ''">{{ hint }}</span>
      </div>
    </div>

    <span v-if="time" class="tnum shrink-0 pt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      {{ time }}
    </span>

    <a
      v-if="!isTask && row.link && !compact"
      :href="row.link"
      class="flex shrink-0 items-center gap-1 pt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)] opacity-0 transition-opacity duration-150 focus-visible:opacity-100 group-hover/row:opacity-100 max-md:opacity-100"
    >
      Open
      <UIcon name="i-lucide-arrow-up-right" class="size-3" />
    </a>
  </div>
</template>
