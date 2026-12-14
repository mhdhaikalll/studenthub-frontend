type RawQuery = Record<string, string | string[] | null | undefined>

export interface TaskQueryState {
  status: TaskStatus[]
  priority: TaskPriority | null
  overdue: boolean
  from: string
  to: string
  sort: TaskSort
  page: number
}

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'COMPLETED'
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH'
export type TaskSort = 'dueDate' | 'priority' | 'createdAt'

const STATUSES: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'COMPLETED']
const PRIORITIES: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH']
const SORTS: TaskSort[] = ['dueDate', 'priority', 'createdAt']

const STATUS_ORDER: Record<TaskStatus, number> = { TODO: 0, IN_PROGRESS: 1, COMPLETED: 2 }

function text(raw: RawQuery, key: string): string {
  const value = raw[key]
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * 07-planner.md §Page 2 — the URL is the only writer of filter state.
 *
 * Two filters are deliberately mutually exclusive: `overdue=true` keeps only
 * non-completed tasks, so asking for `status=COMPLETED&overdue=true` is a
 * contradiction the server answers with nothing. Reading the URL and writing
 * it both enforce that, so the chips can never show a state that yields zero.
 */
export function readTaskQuery(raw: RawQuery, isDayKey: (value: string) => boolean): TaskQueryState {
  const statusCsv = text(raw, 'status')
  const status = statusCsv
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry): entry is TaskStatus => STATUSES.includes(entry as TaskStatus))

  const overdue = text(raw, 'overdue') === 'true'
  const filteredStatus = overdue ? status.filter((entry) => entry !== 'COMPLETED') : status

  const priorityRaw = text(raw, 'priority')
  const sortRaw = text(raw, 'sort')

  const from = text(raw, 'from')
  const to = text(raw, 'to')

  return {
    status: [...new Set(filteredStatus)].sort((a, b) => STATUS_ORDER[a] - STATUS_ORDER[b]),
    priority: PRIORITIES.includes(priorityRaw as TaskPriority) ? (priorityRaw as TaskPriority) : null,
    overdue,
    // An invalid day would be a 400 on the endpoint, so it is dropped, not forwarded.
    from: isDayKey(from) ? from : '',
    to: isDayKey(to) ? to : '',
    sort: SORTS.includes(sortRaw as TaskSort) ? (sortRaw as TaskSort) : 'dueDate',
    page: Math.max(1, Number.parseInt(text(raw, 'page') || '1', 10) || 1),
  }
}

/** Always writes `sort`, so the visible tab matches the server's order. */
export function buildTaskQuery(state: TaskQueryState): Record<string, string> {
  const query: Record<string, string> = {}
  if (state.status.length) query.status = state.status.join(',')
  if (state.priority) query.priority = state.priority
  if (state.overdue) query.overdue = 'true'
  if (state.from) query.from = state.from
  if (state.to) query.to = state.to
  query.sort = state.sort
  if (state.page > 1) query.page = String(state.page)
  return query
}

/**
 * Choosing one filter can make another illegal. Overdue excludes completed;
 * choosing Completed while overdue is on turns overdue off. Returning the
 * resolved pair keeps that rule in one place instead of in every chip handler.
 */
export function resolveFilters(
  next: Pick<TaskQueryState, 'status' | 'overdue'>,
): Pick<TaskQueryState, 'status' | 'overdue'> {
  if (!next.overdue) return next
  const status = next.status.filter((entry) => entry !== 'COMPLETED')
  return { status, overdue: true }
}

export function hasTaskFilters(state: TaskQueryState): boolean {
  return state.status.length > 0 || state.priority !== null || state.overdue || Boolean(state.from) || Boolean(state.to)
}

/** Toggle one status in the CSV, preserving the order the server documents. */
export function toggleStatus(status: TaskStatus[], value: TaskStatus): TaskStatus[] {
  const set = new Set(status)
  if (set.has(value)) set.delete(value)
  else set.add(value)
  return STATUSES.filter((entry) => set.has(entry))
}

/** The chip strip's caption; kept here so the page and its tests agree on wording. */
export function taskQueryLabel(state: TaskQueryState): string {
  if (!hasTaskFilters(state)) return 'All tasks'
  const parts: string[] = []
  if (state.overdue) parts.push('Overdue')
  else if (state.status.length) parts.push(state.status.map((s) => s.replace('_', ' ').toLowerCase()).join(', '))
  if (state.priority) parts.push(`${state.priority.toLowerCase()} priority`)
  return parts.join(' · ')
}
