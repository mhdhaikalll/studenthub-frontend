import { api } from '@/lib/client'

/**
 * Mirrors `src/admin/**` and `src/reports/**` on the backend one-to-one
 * (13-admin.md §Page 1–6). Everything here is served-shaped: no derived fields,
 * no flags the API does not return, and no endpoint the controller does not
 * declare. Admin responses never carry password hashes, tokens or message
 * bodies, so none is typed or requested here.
 */

export type Role = 'STUDENT' | 'ADMIN'
export type ProbedStatus = 'up' | string

export type SystemLevel = 'operational' | 'degraded' | 'outage'
export type ProbeStatus = 'up' | 'slow' | 'down' | 'not-configured'

export interface Probe {
  key: 'database' | 'redis' | 'storage' | 'chat' | 'mail' | string
  label: string
  role: string
  /** A critical probe down makes the level `outage`; an important one `degraded`. */
  tier: 'critical' | 'important'
  status: ProbeStatus
  /** The error name when down, or the assistant's failing sub-checks. Never a message. */
  detail: string | null
  latencyMs: number | null
  slowAfterMs: number
  timeoutMs: number
  /** Set when the setup changes how "up" reads (mail captured by Mailpit). */
  note: string | null
}

export interface SystemHealth {
  /** Legacy: degraded only when the database fails. Prefer `level`. */
  status: 'ok' | 'degraded'
  level: SystemLevel
  probes: Probe[]
  checks: { database: ProbedStatus; redis: ProbedStatus; storage: ProbedStatus }
  uptimeSeconds: number
  nodeVersion: string
  memory: { rssMb: number; heapUsedMb: number }
  timezone: string
}

export interface QueueCounts {
  waiting?: number
  active?: number
  delayed?: number
  failed?: number
  completed?: number
}

export interface SystemMetrics {
  /** Milliseconds between scheduling an immediate callback and running it (>100ms = saturated). */
  eventLoopLagMs: number
  /** CPU since the previous call, across all cores (`11-admin` §Page 1). */
  cpuPercent: number
  /** null when BullMQ is not registered (no REDIS_URL, single-instance mode). */
  queue: QueueCounts | null
}

/** One Prometheus-backed part of the infra read: present, or absent with a reason. */
export type InfraSection<T> = { available: true; data: T } | { available: false; reason: string }

export interface DiskUsage {
  mountpoint: string
  sizeBytes: number
  availableBytes: number
  /** 0..1 */
  usedRatio: number
}

export interface HostSnapshot {
  cpuPercent: number | null
  cores: number | null
  load1: number | null
  load5: number | null
  load15: number | null
  memoryTotalBytes: number | null
  memoryAvailableBytes: number | null
  memoryUsedRatio: number | null
  uptimeSeconds: number | null
  disks: DiskUsage[]
}

export type ContainerState = 'running' | 'restarting' | 'missing'

export interface ContainerSnapshot {
  service: string
  state: ContainerState
  /** Profile-gated: missing is expected, not a fault. */
  optional: boolean
  uptimeSeconds: number | null
  /** Percent of one core. */
  cpuPercent: number | null
  memoryBytes: number | null
  memoryLimitBytes: number | null
  restarts1h: number
  restarts24h: number
}

export interface RouteStat {
  method: string
  route: string
  value: number
}

export interface TrafficSnapshot {
  windowMinutes: number
  requestsPerSecond: number | null
  /** Share of 5xx responses, 0..1. */
  errorRatio: number | null
  p95Seconds: number | null
  throttledPerMinute: number | null
  /** 5xx count in the last hour. */
  topErrorRoutes: RouteStat[]
  /** p95 seconds over 15 minutes. */
  slowestRoutes: RouteStat[]
}

export interface ScrapeTarget {
  job: string
  instance: string
  up: boolean
}

export interface InfraAlert {
  severity: 'warning' | 'critical'
  source: 'host' | 'containers' | 'traffic' | 'targets'
  message: string
}

export interface SystemInfra {
  /** False when Prometheus is not configured or not reachable. */
  available: boolean
  reason: 'not-configured' | 'unreachable' | 'query-failed' | null
  sampledAt: string
  host: InfraSection<HostSnapshot>
  containers: InfraSection<ContainerSnapshot[]>
  traffic: InfraSection<TrafficSnapshot>
  targets: ScrapeTarget[]
  /** Threshold breaches, critical first. */
  alerts: InfraAlert[]
}

export interface BuildInfo {
  version: string
  gitSha: string
  buildTime: string | null
  imageTag: string
  nodeVersion: string
  startedAt: string
}

export interface MigrationStatus {
  available: boolean
  latest: string | null
  latestAppliedAt: string | null
  applied: number
  failed: string[]
  /** null when the image does not ship its migrations folder. */
  pending: string[] | null
}

export interface BackupStatus {
  configured: boolean
  lastRunAt: string | null
  lastResult: 'ok' | 'failed' | null
  failedStep: string | null
  lastSuccessAt: string | null
  sizeBytes: number | null
  durationSeconds: number | null
  ageHours: number | null
  maxAgeHours: number
  stale: boolean
}

export interface SystemInfo {
  build: BuildInfo
  migrations: MigrationStatus
  backup: BackupStatus
}

export interface AdminUser {
  id: string
  email: string
  fullName: string
  studentId: string
  program: string
  yearOfStudy: number
  role: Role
  isEmailVerified: boolean
  points: number
  suspendedUntil: string | null
  createdAt: string
}

export type DeleteMode = 'soft' | 'hard'

export interface DeleteUserResult {
  id: string
  mode: DeleteMode
  deleted: true
  /** Hard delete only: storage keys that could not be removed. */
  orphanedFiles?: string[]
}

export interface AdminDiscussion {
  id: string
  title: string
  category: string
  courseCode: string | null
  isHidden: boolean
  score: number
  commentCount: number
  createdAt: string
  author: { id: string; fullName: string; email: string }
}

export interface AdminComment {
  id: string
  content: string
  isHidden: boolean
  createdAt: string
  author: { id: string; fullName: string; email: string }
}

export interface AdminResource {
  id: string
  title: string
  fileName: string
  fileType: string
  fileSize: number
  category: string
  courseCode: string | null
  isHidden: boolean
  createdAt: string
  uploader: { id: string; fullName: string; email: string }
  _count: { downloads: number; bookmarks: number }
  /** Open (PENDING) reports filed against this resource. */
  pendingReports: number
}

export type MentoringLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'

export interface AdminMentor {
  id: string
  userId: string
  expertise: string[]
  level: MentoringLevel
  isActive: boolean
  maxMentees: number
  ratingAvg: number | null
  ratingCount: number
  sessionsHeld: number
  user: { id: string; fullName: string; email: string }
}

export type WorkspaceVisibility = 'PUBLIC' | 'PRIVATE'

export interface AdminWorkspace {
  id: string
  name: string
  courseCode: string | null
  visibility: WorkspaceVisibility
  isLocked: boolean
  createdAt: string
  owner: { id: string; fullName: string; email: string }
  _count: { members: number; messages: number }
}

export type ReportTargetType = 'DISCUSSION' | 'RESOURCE' | 'WORKSPACE' | 'MENTORING'
export type ReportStatus = 'PENDING' | 'REVIEWED' | 'DISMISSED' | 'ACTIONED'
export type ReportReason =
  | 'HARASSMENT'
  | 'NO_SHOW'
  | 'INAPPROPRIATE_CONTENT'
  | 'ABUSE'
  | 'SPAM'
  | 'PLAGIARISM'
  | 'OTHER'

export interface AdminReport {
  id: string
  targetType: ReportTargetType
  targetId: string
  targetUserId: string
  reporterId: string
  reason: ReportReason
  details: string
  status: ReportStatus
  adminNote: string | null
  actionTaken: string | null
  reviewedAt: string | null
  reviewedById: string | null
  createdAt: string
  reporter: { fullName: string }
  targetUser: { fullName: string; email: string }
  /**
   * Content reports only, for discussions and resources: the reported item as it
   * is now. `deleted` means it no longer exists. Absent for other targets and
   * on mentoring reports.
   */
  target?: { title: string | null; isHidden: boolean; deleted: boolean } | null
}

export interface DecideReportPayload {
  status: 'REVIEWED' | 'DISMISSED' | 'ACTIONED'
  adminNote?: string
  /** Only valid with ACTIONED; 1–3650 days. */
  suspendDays?: number
  /** Only with ACTIONED on a discussion or resource: delete it instead of hiding. Irreversible. */
  deleteContent?: boolean
}

export interface PageMeta {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface Paged<T> {
  data: T[]
  meta: PageMeta
}

const DEFAULT_LIMIT = 20
const LIMIT_MAX = 100

const cleanText = (value: string | undefined) => value?.trim() ?? ''

export const adminApi = {
  // ── /admin (dashboard) ────────────────────────────────────────────────
  health: () => api.get<SystemHealth>('/admin/system-health'),
  metrics: () => api.get<SystemMetrics>('/admin/system-metrics'),
  infra: () => api.get<SystemInfra>('/admin/system-infra'),
  info: () => api.get<SystemInfo>('/admin/system-info'),

  // ── /admin/users ──────────────────────────────────────────────────────
  users: (query: { search?: string; role?: Role; isEmailVerified?: boolean; page?: number; limit?: number }) =>
    api.get<Paged<AdminUser>>('/admin/users', {
      search: cleanText(query.search) || undefined,
      role: query.role,
      isEmailVerified: query.isEmailVerified,
      page: query.page ?? 1,
      limit: clampLimit(query.limit),
    }),
  updateUser: (userId: string, body: { role?: Role; isEmailVerified?: boolean }) =>
    api.patch<AdminUser>(`/admin/users/${encodeURIComponent(userId)}`, body),
  /**
   * `soft` anonymises and locks the account but keeps its content under a
   * "Deleted user" placeholder; `hard` removes the row and everything that
   * cascades from it. The server refuses deleting yourself or an admin.
   */
  deleteUser: (userId: string, mode: DeleteMode) =>
    api.del<DeleteUserResult>(`/admin/users/${encodeURIComponent(userId)}`, undefined, { mode }),
  /**
   * Account creation has no admin route: the only way to create a user is the
   * public register endpoint, which sets the password itself (no chosen
   * password is sent), starts a verification token and returns `SafeUser` with
   * no access token. A created account therefore cannot sign in until it
   * verifies, and the administrator is never holding someone else's password.
   */
  createUser: (body: { email: string; password: string; fullName: string; studentId: string; program: string; yearOfStudy: number }) =>
    api.post<{ id: string; email: string; fullName: string }>('/auth/register', body),

  // ── /admin/discussions ────────────────────────────────────────────────
  discussions: (query: { search?: string; isHidden?: boolean; page?: number; limit?: number }) =>
    api.get<Paged<AdminDiscussion>>('/admin/discussions', {
      search: cleanText(query.search) || undefined,
      isHidden: query.isHidden,
      page: query.page ?? 1,
      limit: clampLimit(query.limit),
    }),
  moderateDiscussion: (discussionId: string, isHidden: boolean) =>
    api.patch<AdminDiscussion>(`/admin/discussions/${encodeURIComponent(discussionId)}`, { isHidden }),
  comments: (discussionId: string) =>
    api.get<AdminComment[]>(`/admin/discussions/${encodeURIComponent(discussionId)}/comments`),
  moderateComment: (discussionId: string, commentId: string, isHidden: boolean) =>
    api.patch<AdminComment>(
      `/admin/discussions/${encodeURIComponent(discussionId)}/comments/${encodeURIComponent(commentId)}`,
      { isHidden },
    ),

  // ── /admin/resources ──────────────────────────────────────────────────
  resources: (query: { search?: string; isHidden?: boolean; page?: number; limit?: number }) =>
    api.get<Paged<AdminResource>>('/admin/resources', {
      search: cleanText(query.search) || undefined,
      isHidden: query.isHidden,
      page: query.page ?? 1,
      limit: clampLimit(query.limit),
    }),
  moderateResource: (resourceId: string, isHidden: boolean) =>
    api.patch<{ id: string; isHidden: boolean }>(`/admin/resources/${encodeURIComponent(resourceId)}`, { isHidden }),

  // ── /admin/mentors (id in body) ───────────────────────────────────────
  mentors: (query: { isActive?: boolean; page?: number; limit?: number }) =>
    api.get<Paged<AdminMentor>>('/admin/mentors', {
      isActive: query.isActive,
      page: query.page ?? 1,
      limit: clampLimit(query.limit),
    }),
  setMentorActive: (userId: string, isActive: boolean) =>
    api.patch<{ id: string; userId: string; isActive: boolean }>('/admin/mentors', { userId, isActive }),

  // ── /admin/workspaces (id in body) ────────────────────────────────────
  workspaces: (query: { search?: string; isLocked?: boolean; page?: number; limit?: number }) =>
    api.get<Paged<AdminWorkspace>>('/admin/workspaces', {
      search: cleanText(query.search) || undefined,
      isLocked: query.isLocked,
      page: query.page ?? 1,
      limit: clampLimit(query.limit),
    }),
  setWorkspaceLocked: (id: string, isLocked: boolean) =>
    api.patch<{ id: string; name: string; isLocked: boolean }>('/admin/workspaces', { id, isLocked }),

  // ── /admin/reports + /admin/mentoring/reports ─────────────────────────
  reports: (query: { status?: ReportStatus; targetType?: ReportTargetType; page?: number; limit?: number }) =>
    api.get<Paged<AdminReport>>('/admin/reports', {
      status: query.status,
      targetType: query.targetType,
      page: query.page ?? 1,
      limit: clampLimit(query.limit),
    }),
  decideReport: (id: string, body: DecideReportPayload) =>
    api.patch<{ id: string; status: ReportStatus; actionTaken: string | null }>(
      `/admin/reports/${encodeURIComponent(id)}`,
      body,
    ),
  mentoringReports: (query: { status?: ReportStatus; page?: number; limit?: number }) =>
    api.get<Paged<AdminReport>>('/admin/mentoring/reports', {
      status: query.status,
      page: query.page ?? 1,
      limit: clampLimit(query.limit),
    }),
  decideMentoringReport: (id: string, body: Omit<DecideReportPayload, 'suspendDays'>) =>
    api.patch<{ id: string; status: ReportStatus }>(`/admin/mentoring/reports/${encodeURIComponent(id)}`, body),
} as const

function clampLimit(limit: number | undefined): number {
  if (!limit) return DEFAULT_LIMIT
  return Math.min(LIMIT_MAX, Math.max(1, Math.trunc(limit)))
}

/** Why an admin action failed, in the words the contract fixes. */
export function adminActionMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback
  const status = (error as { status?: number }).status
  const message = (error as { message?: string }).message
  if (status === 0) return 'The server could not be reached. Check your connection and try again.'
  if (status === 403) return 'This session is no longer allowed to administer. Sign out and back in.'
  if (status === 404) return 'That record no longer exists.'
  if (status === 429) return 'Too many requests. Wait a moment before trying again.'
  if (status === 400 && message) return message
  if (status === 409 && message) return message
  if (status === 500 || status === 502 || status === 503) return 'The server failed this request. Try again.'
  return message || fallback
}
