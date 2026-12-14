import { api } from '@/lib/client'

/**
 * Mirrors `src/planner/*` on the backend one-to-one. Every derived field —
 * `daysUntilDue`, `isOverdue`, `editable`, session `status` labels — is rendered
 * as received (07-planner.md §0). Nothing here recomputes a rule.
 */

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH'
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'COMPLETED'
export type TaskSort = 'dueDate' | 'priority' | 'createdAt'
export type AgendaSourceType = 'TASK' | 'MENTORING_SESSION'

export interface PlannerTask {
  id: string
  sourceType: AgendaSourceType
  /** The owning workspace id for a derived session; `null` for a task. */
  sourceId: string | null
  title: string
  description: string | null
  /** Day key in Asia/Kuala_Lumpur. Never re-parsed into a browser Date. */
  dueDate: string | null
  /** `null` on derived session rows. */
  priority: TaskPriority | null
  /** A `TaskStatus` on tasks; a human label such as `Scheduled` on sessions. */
  status: string
  completedAt: string | null
  daysUntilDue: number | null
  isOverdue: boolean
  /** `false` on sessions: PATCH and DELETE would 404. */
  editable: boolean
  link: string | null
}

export interface TaskPage {
  data: PlannerTask[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

export interface AgendaPage {
  data: PlannerTask[]
  meta: { from: string; to: string; total: number; truncated: boolean }
}

export interface TaskListQuery {
  /** CSV of statuses — the backend splits on `,`, not on repeated keys. */
  status?: TaskStatus[]
  priority?: TaskPriority
  from?: string
  to?: string
  overdue?: boolean
  sort: TaskSort
  page?: number
  limit?: number
}

export interface CreateTaskPayload {
  title: string
  description?: string
  dueDate?: string | null
  priority?: TaskPriority
}

/** What `PATCH /planner/tasks/:id` accepts; the only added field is `status`. */
export type TaskPatch = {
  title?: string
  description?: string
  dueDate?: string | null
  priority?: TaskPriority
  status?: TaskStatus
}

/**
 * PATCH takes any subset. `dueDate: null` or `''` clears the deadline.
 * `description: ""` is deliberately NOT the way to clear it: the DTO's
 * `@IsOptional()` + `@Transform(trim)` treats an empty string as absent and the
 * old text stays. Clearing sends a single space, which trims to `""` server-side
 * and is written as `null`.
 */
export type UpdateTaskPayload = TaskPatch

/**
 * Builds a PATCH body for a task from the field drafts, sending only what
 * actually changed. Two contract details are encoded here once:
 *
 * - a cleared description sends one space, because `@IsOptional()` drops `""`
 *   and the old text would survive (see `UpdateTaskPayload`);
 * - a cleared deadline sends `null`, never `""`.
 */
export function buildTaskPatch(
  original: PlannerTask,
  draft: { title: string; description: string; priority: TaskPriority; dueDate: string },
): TaskPatch {
  const patch: TaskPatch = {}
  const title = draft.title.trim()
  if (title && title !== original.title) patch.title = title

  const description = draft.description.trim()
  if (description !== (original.description ?? '')) {
    patch.description = description === '' ? ' ' : description
  }

  if (draft.priority !== original.priority) patch.priority = draft.priority
  if ((draft.dueDate || null) !== original.dueDate) patch.dueDate = draft.dueDate || null
  return patch
}

/** DTO bounds from `src/planner/dto/planner.dto.ts`. Copied verbatim. */
export const PLANNER_LIMITS = {
  titleMin: 1,
  titleMax: 200,
  descriptionMax: 2_000,
  agendaDays: 62,
  agendaCap: 200,
  pageSize: 20,
} as const

export const TASK_PRIORITIES: { value: TaskPriority; label: string; rank: number }[] = [
  { value: 'HIGH', label: 'High', rank: 3 },
  { value: 'MEDIUM', label: 'Medium', rank: 2 },
  { value: 'LOW', label: 'Low', rank: 1 },
]

export const TASK_STATUSES: { value: TaskStatus; label: string }[] = [
  { value: 'TODO', label: 'To do' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'COMPLETED', label: 'Completed' },
]

export const TASK_SORTS: { value: TaskSort; label: string; hint: string }[] = [
  { value: 'dueDate', label: 'Deadline', hint: 'Soonest first; undated last' },
  { value: 'priority', label: 'Priority', hint: 'High first' },
  { value: 'createdAt', label: 'Added', hint: 'Newest first' },
]

/**
 * The legal next move from the current status (07-planner.md §Lifecycle). It is
 * read from `status` so the control can never offer a jump the server rejects.
 */
export function nextStatus(status: TaskStatus): { to: TaskStatus; label: string; icon: string } | null {
  if (status === 'TODO') return { to: 'IN_PROGRESS', label: 'Start', icon: 'i-lucide-play' }
  if (status === 'IN_PROGRESS') return { to: 'COMPLETED', label: 'Complete', icon: 'i-lucide-check' }
  return { to: 'TODO', label: 'Reopen', icon: 'i-lucide-rotate-ccw' }
}

/** The hint under a deadline. `daysUntilDue` is the server's number, not ours. */
export function dueHint(row: Pick<PlannerTask, 'dueDate' | 'daysUntilDue' | 'isOverdue' | 'status'>): string | null {
  if (!row.dueDate) return null
  if (row.status === 'COMPLETED') return 'Done'
  if (row.daysUntilDue === null) return null
  if (row.isOverdue) {
    const past = Math.abs(row.daysUntilDue)
    return past === 1 ? '1 day overdue' : `${past} days overdue`
  }
  if (row.daysUntilDue === 0) return 'Today'
  if (row.daysUntilDue === 1) return 'Tomorrow'
  return `In ${row.daysUntilDue} days`
}

export const plannerApi = {
  agenda: async (query: { from?: string; to?: string } = {}) =>
    api.get<AgendaPage>('/planner/agenda', { ...query }),

  list: async (query: TaskListQuery): Promise<TaskPage> =>
    api.get<TaskPage>('/planner/tasks', {
      status: query.status && query.status.length ? query.status.join(',') : undefined,
      priority: query.priority,
      from: query.from,
      to: query.to,
      overdue: query.overdue === true ? true : undefined,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
    }),

  detail: (id: string) => api.get<PlannerTask>(`/planner/tasks/${id}`),

  create: (payload: CreateTaskPayload) => api.post<PlannerTask>('/planner/tasks', payload),

  update: (id: string, payload: UpdateTaskPayload) => api.patch<PlannerTask>(`/planner/tasks/${id}`, payload),

  remove: (id: string) => api.del<void>(`/planner/tasks/${id}`),
}
