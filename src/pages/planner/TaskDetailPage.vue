<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import EmptyState from '@/components/common/EmptyState.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import PlannerHeader from '@/components/planner/PlannerHeader.vue'
import TaskSheet from '@/components/planner/TaskSheet.vue'
import { ApiError } from '@/lib/http'
import { plannerApi, type PlannerTask } from '@/lib/planner-api'
import { dayLabel } from '@/lib/planner-date'

/**
 * 07-planner.md §Page 3 — one task. A foreign or missing id is a 404, and a 404
 * is non-disclosure: the page says "not found", never "forbidden".
 */
const route = useRoute()
const id = computed(() => String(route.params.id ?? ''))

const task = ref<PlannerTask | null>(null)
const loading = ref(true)
const notFound = ref(false)
const failed = ref(false)
const message = ref('')

async function load() {
  loading.value = true
  notFound.value = false
  failed.value = false
  task.value = null
  message.value = ''
  if (!/^[0-9a-fA-F-]{36}$/.test(id.value)) {
    notFound.value = true
    loading.value = false
    return
  }
  try {
    task.value = await plannerApi.detail(id.value)
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      notFound.value = true
    } else {
      failed.value = true
      message.value =
        error instanceof ApiError && error.status === 0
          ? error.message
          : 'This task could not be loaded. Try again.'
    }
  } finally {
    loading.value = false
  }
}

watch(id, () => void load())
onMounted(load)

function onUpdated(updated: PlannerTask) {
  task.value = updated
}
</script>

<template>
  <div class="mx-auto w-full max-w-[56rem]">
    <PlannerHeader active="tasks" summary="One task, in full." />

    <nav class="mt-4 flex items-center gap-1.5 text-[length:var(--text-meta)] text-[var(--ink-11)]" aria-label="Breadcrumb">
      <RouterLink to="/planner/tasks" class="hover:text-[var(--ink-12)]">Tasks</RouterLink>
      <UIcon name="i-lucide-chevron-right" class="size-3" />
      <span class="truncate text-[var(--ink-12)]">{{ task?.title ?? 'Task' }}</span>
    </nav>

    <div v-if="loading" class="mt-5 space-y-3" aria-busy="true" aria-live="polite">
      <div class="rounded-[var(--radius-container)] bg-[var(--surface-top)] p-6 shadow-[var(--shadow-card)]">
        <div class="h-6 w-2/3 animate-pulse rounded-[4px] bg-[var(--ink-3)]"></div>
        <div class="mt-3 h-3 w-1/3 animate-pulse rounded-[3px] bg-[var(--ink-3)]"></div>
      </div>
      <div class="h-48 animate-pulse rounded-[var(--radius-container)] bg-[var(--ink-3)]"></div>
    </div>

    <div v-else-if="notFound" class="mt-8">
      <EmptyState
        icon="i-lucide-search-x"
        title="Task not found"
        description="It may have been deleted, or the link points at a task that is not yours."
        action-label="Back to tasks"
        @action="$router.push('/planner/tasks')"
      />
    </div>

    <ErrorState
      v-else-if="failed"
      class="py-10"
      title="This task could not be loaded"
      :message="message"
      @retry="load"
    />

    <template v-else-if="task">
      <div class="mt-5">
        <TaskSheet :key="task.id" :task="task" @updated="onUpdated" />
      </div>

      <dl class="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 rounded-[var(--radius-container)] bg-[var(--surface-top)] px-5 py-4 text-[length:var(--text-meta)] shadow-[var(--shadow-card)] sm:grid-cols-4">
        <div>
          <dt class="text-[var(--ink-11)]">Deadline</dt>
          <dd class="mt-0.5 text-[var(--ink-12)]">{{ task.dueDate ? dayLabel(task.dueDate) : 'None' }}</dd>
        </div>
        <div>
          <dt class="text-[var(--ink-11)]">Days until</dt>
          <dd class="tnum mt-0.5" :class="task.isOverdue ? 'text-[var(--signal)]' : 'text-[var(--ink-12)]'">
            {{ task.daysUntilDue ?? '—' }}
          </dd>
        </div>
        <div>
          <dt class="text-[var(--ink-11)]">Status</dt>
          <dd class="mt-0.5 text-[var(--ink-12)]">{{ task.status.replace('_', ' ') }}</dd>
        </div>
        <div>
          <dt class="text-[var(--ink-11)]">Reminder</dt>
          <dd class="mt-0.5 text-[var(--ink-12)]">{{ task.dueDate && task.status !== 'COMPLETED' ? 'On' : 'None' }}</dd>
        </div>
      </dl>
    </template>
  </div>
</template>
