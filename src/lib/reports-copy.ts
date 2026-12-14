import type { ReportReason, ReportStatus, ReportTargetType } from '@/lib/reports-api'

/**
 * The words this module says. 12-reports.md §2 fixes the status copy, and §3
 * fixes what may not be said: no timeline (there is no SLA) and never the
 * specific moderation action before it is set.
 */

export interface StatusCopy {
  /** The short chip. */
  label: string
  /** The meaning in a sentence, where there is room for one. */
  meaning: string
  tone: 'waiting' | 'success' | 'neutral' | 'danger'
  icon: string
}

export const REPORT_STATUS_COPY: Record<ReportStatus, StatusCopy> = {
  PENDING: {
    label: 'Waiting for review',
    meaning: 'It is in the admins’ queue. Nothing happens to it until one of them reads it.',
    tone: 'waiting',
    icon: 'i-lucide-hourglass',
  },
  REVIEWED: {
    label: 'Reviewed by an admin',
    meaning: 'An admin has read it. Any note they leave appears below.',
    tone: 'success',
    icon: 'i-lucide-eye',
  },
  DISMISSED: {
    label: 'Reviewed — no action taken',
    meaning: 'An admin read it and found nothing that breaks the campus rules.',
    tone: 'neutral',
    icon: 'i-lucide-ban',
  },
  ACTIONED: {
    label: 'Action taken',
    meaning: 'An admin acted on it. The specific action stays with the admins.',
    tone: 'danger',
    icon: 'i-lucide-gavel',
  },
}

export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  HARASSMENT: 'Harassment',
  NO_SHOW: 'Did not show up',
  INAPPROPRIATE_CONTENT: 'Inappropriate content',
  ABUSE: 'Abuse',
  SPAM: 'Spam or advertising',
  PLAGIARISM: 'Plagiarism or stolen work',
  OTHER: 'Something else',
}

export interface TargetCopy {
  /** The chip: "Discussion", "Mentoring space". */
  label: string
  /** The route a target opens at, when the route is a real one. */
  path: (id: string) => string
  icon: string
}

/**
 * Only two of the four targets have a page of their own that a reporter can
 * reopen: a mentoring space (participant-only, so the server answers 404 for a
 * foreign id) and a workspace's settings leaf. A discussion or a resource may
 * have been hidden by the very action the report triggered, so their rows are
 * stated without a link rather than promising a journey that may 404.
 */
export const REPORT_TARGET_COPY: Record<ReportTargetType, TargetCopy> = {
  DISCUSSION: { label: 'Discussion', path: (id) => `/discussions/${id}`, icon: 'i-lucide-message-square' },
  RESOURCE: { label: 'Resource', path: (id) => `/resources/${id}`, icon: 'i-lucide-file-text' },
  WORKSPACE: { label: 'Group', path: (id) => `/workspaces/${id}`, icon: 'i-lucide-users' },
  MENTORING: { label: 'Mentoring space', path: (id) => `/mentoring/spaces/${id}`, icon: 'i-lucide-sparkles' },
}

/**
 * A resolved report is read-only: nothing on the row can be withdrawn, because
 * no withdrawal endpoint exists (12-reports.md §2).
 */
export function isResolved(status: ReportStatus): boolean {
  return status !== 'PENDING'
}
