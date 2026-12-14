import { api } from '@/lib/client'

/**
 * Mirrors `src/reports/dto/report.dto.ts` one-to-one (12-reports.md §1–2).
 * One endpoint files every module's report; the owner is derived server-side and
 * `targetUserId` is never sent.
 */

export type ReportTargetType = 'DISCUSSION' | 'RESOURCE' | 'WORKSPACE' | 'MENTORING'

export type ReportReason =
  | 'HARASSMENT'
  | 'NO_SHOW'
  | 'INAPPROPRIATE_CONTENT'
  | 'ABUSE'
  | 'SPAM'
  | 'PLAGIARISM'
  | 'OTHER'

export type ReportStatus = 'PENDING' | 'REVIEWED' | 'DISMISSED' | 'ACTIONED'

export interface CreateReportPayload {
  targetType: ReportTargetType
  targetId: string
  contextId?: string
  reason: ReportReason
  details: string
}

/**
 * `GET /reports` returns the raw report row: the relations the client may see
 * (the reporter is always the caller) and the admin's verdict, null until the
 * review lands.
 */
export interface FiledReport {
  id: string
  reporterId: string
  targetType: ReportTargetType
  targetId: string
  targetUserId: string
  contextId: string | null
  reason: ReportReason
  details: string
  status: ReportStatus
  reviewedById: string | null
  reviewedAt: string | null
  adminNote: string | null
  actionTaken: string | null
  createdAt: string
  updatedAt: string
}

export interface ReportPageQuery {
  status?: ReportStatus
  targetType?: ReportTargetType
  page?: number
  limit?: number
}

/** 00-foundation.md §6 — one page size per list type; the endpoint caps at 100. */
export const REPORT_PAGE_SIZE = 20

export const REPORT_LIMITS = {
  detailsMin: 10,
  detailsMax: 2_000,
} as const

/** Reasons offered for content reports; the reason itself is server-validated. */
export const CONTENT_REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'INAPPROPRIATE_CONTENT', label: 'Inappropriate content' },
  { value: 'PLAGIARISM', label: 'Plagiarism or stolen work' },
  { value: 'SPAM', label: 'Spam or advertising' },
  { value: 'HARASSMENT', label: 'Harassment' },
  { value: 'ABUSE', label: 'Abuse' },
  { value: 'OTHER', label: 'Something else' },
]

export const REPORT_STATUSES: ReportStatus[] = ['PENDING', 'REVIEWED', 'DISMISSED', 'ACTIONED']

export const REPORT_TARGET_TYPES: ReportTargetType[] = ['DISCUSSION', 'RESOURCE', 'WORKSPACE', 'MENTORING']

function readTargetType(value: unknown): ReportTargetType | null {
  return typeof value === 'string' && (REPORT_TARGET_TYPES as string[]).includes(value)
    ? (value as ReportTargetType)
    : null
}

function readStatus(value: unknown): ReportStatus | null {
  return typeof value === 'string' && (REPORT_STATUSES as string[]).includes(value)
    ? (value as ReportStatus)
    : null
}

const REASONS: ReportReason[] = [
  'HARASSMENT',
  'NO_SHOW',
  'INAPPROPRIATE_CONTENT',
  'ABUSE',
  'SPAM',
  'PLAGIARISM',
  'OTHER',
]

function readReason(value: unknown): ReportReason | null {
  return typeof value === 'string' && (REASONS as string[]).includes(value)
    ? (value as ReportReason)
    : null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * A row is rendered only when the fields the page promises are real. A record
 * whose type or status this client does not know is dropped rather than drawn
 * with a guess — the page states facts, it does not invent one.
 */
export function readReport(raw: unknown): FiledReport | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  const targetType = readTargetType(row.targetType)
  const status = readStatus(row.status)
  const reason = readReason(row.reason)
  if (!targetType || !status || !reason) return null
  if (typeof row.id !== 'string' || typeof row.targetId !== 'string') return null
  if (typeof row.details !== 'string' || typeof row.createdAt !== 'string') return null

  return {
    id: row.id,
    reporterId: typeof row.reporterId === 'string' ? row.reporterId : '',
    targetType,
    targetId: row.targetId,
    targetUserId: typeof row.targetUserId === 'string' ? row.targetUserId : '',
    contextId: text(row.contextId),
    reason,
    details: row.details,
    status,
    reviewedById: text(row.reviewedById),
    reviewedAt: text(row.reviewedAt),
    adminNote: text(row.adminNote),
    actionTaken: text(row.actionTaken),
    createdAt: row.createdAt,
    updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : row.createdAt,
  }
}

export interface ReportPage {
  data: FiledReport[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

/** Reads the offset envelope, keeping only rows it can draw. */
export function readReportPage(raw: unknown): ReportPage | null {
  if (!raw || typeof raw !== 'object') return null
  const body = raw as Record<string, unknown>
  if (!Array.isArray(body.data)) return null
  const meta = body.meta as Record<string, unknown> | undefined
  const page = typeof meta?.page === 'number' ? meta.page : 1
  const limit = typeof meta?.limit === 'number' ? meta.limit : REPORT_PAGE_SIZE
  const total = typeof meta?.total === 'number' ? meta.total : body.data.length
  const totalPages = typeof meta?.totalPages === 'number' ? meta.totalPages : Math.ceil(total / limit)

  return {
    data: body.data.map(readReport).filter((row): row is FiledReport => row !== null),
    meta: { page, limit, total, totalPages },
  }
}

export const reportsApi = {
  create: (payload: CreateReportPayload) => api.post<void>('/reports', payload),
  /** Newest first. Both filters are the server's own; nothing is filtered here. */
  mine: (query: ReportPageQuery = {}) =>
    api.get<unknown>('/reports', {
      status: query.status,
      targetType: query.targetType,
      page: query.page,
      limit: query.limit,
    }),
}
