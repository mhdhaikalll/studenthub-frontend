import type { ReportStatus, ReportTargetType } from '@/lib/reports-api'

export type ReportView = 'all' | 'open' | 'closed'

export const REPORT_VIEWS: { value: ReportView; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Waiting' },
  { value: 'closed', label: 'Resolved' },
]

/**
 * The URL is the state (as on the discussion feed): a view and a target filter
 * survive back/forward, a reload and a link sent to a friend.
 *
 * `open` and `closed` are views, not statuses: the endpoint accepts one status
 * at a time, so the page fetches the unfiltered list for them and keeps the
 * already-fetched page rather than pretending an unsupported query exists.
 */
export function readReportView(raw: unknown): ReportView {
  return raw === 'open' || raw === 'closed' ? raw : 'all'
}

export function readTargetFilter(raw: unknown): ReportTargetType | null {
  const types: ReportTargetType[] = ['DISCUSSION', 'RESOURCE', 'WORKSPACE', 'MENTORING']
  return typeof raw === 'string' && (types as string[]).includes(raw) ? (raw as ReportTargetType) : null
}

/**
 * The `status` param for a view. `open` and `closed` send nothing — the API has
 * no "not pending" filter — so the request stays inside the DTO.
 */
export function statusParam(view: ReportView): ReportStatus | undefined {
  return view === 'open' ? 'PENDING' : undefined
}

/** True when a row belongs on the page for the current view. */
export function matchesView(status: ReportStatus, view: ReportView): boolean {
  if (view === 'open') return status === 'PENDING'
  if (view === 'closed') return status !== 'PENDING'
  return true
}

/** The query object the endpoint accepts; unknown keys would be a 400. */
export function reportQuery(state: {
  view: ReportView
  targetType: ReportTargetType | null
  page: number
  limit: number
}): { status?: ReportStatus; targetType?: ReportTargetType; page: number; limit: number } {
  return {
    status: statusParam(state.view),
    ...(state.targetType ? { targetType: state.targetType } : {}),
    page: state.page,
    limit: state.limit,
  }
}

/** Whether the page claims an exact count: only when nothing is filtered. */
export function hasReportFilters(state: { view: ReportView; targetType: ReportTargetType | null }): boolean {
  return state.view !== 'all' || state.targetType !== null
}
