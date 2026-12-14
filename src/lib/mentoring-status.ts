import type { MentoringLevel, MentorCard, RequestStatus, SessionStatus } from '@/lib/mentoring-api'

/**
 * The one status vocabulary of this module. 00-foundation.md §2 fixes the
 * meaning: green success, amber in progress, red declined, neutral stopped.
 * A chip is a tinted pill with an icon; it never becomes a coloured border.
 */
export type StatusTone = 'success' | 'waiting' | 'danger' | 'neutral'

interface StatusSpec {
  label: string
  tone: StatusTone
  icon: string
}

const TONES: Record<StatusTone, string> = {
  success: 'bg-[var(--accent-wash)] text-[var(--accent-ink)]',
  waiting: 'bg-[var(--warn-wash)] text-[var(--warn-ink)]',
  danger: 'bg-[var(--signal-wash)] text-[var(--signal)]',
  neutral: 'bg-[var(--root-ink-3)] text-[var(--ink-11)]',
}

export function statusToneClass(tone: StatusTone): string {
  return TONES[tone]
}

export const REQUEST_STATUS: Record<RequestStatus, StatusSpec> = {
  PENDING: { label: 'Pending', tone: 'waiting', icon: 'i-lucide-hourglass' },
  ACCEPTED: { label: 'Accepted', tone: 'success', icon: 'i-lucide-check' },
  REJECTED: { label: 'Declined', tone: 'danger', icon: 'i-lucide-x' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral', icon: 'i-lucide-ban' },
  COMPLETED: { label: 'Completed', tone: 'success', icon: 'i-lucide-flag' },
  EXPIRED: { label: 'Expired', tone: 'neutral', icon: 'i-lucide-timer-off' },
}

export const SESSION_STATUS: Record<SessionStatus, StatusSpec> = {
  PROPOSED: { label: 'Awaiting confirmation', tone: 'waiting', icon: 'i-lucide-hourglass' },
  SCHEDULED: { label: 'Scheduled', tone: 'success', icon: 'i-lucide-calendar-check' },
  COMPLETED: { label: 'Held', tone: 'success', icon: 'i-lucide-check-check' },
  DECLINED: { label: 'Declined', tone: 'danger', icon: 'i-lucide-x' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral', icon: 'i-lucide-ban' },
  EXPIRED: { label: 'Expired', tone: 'neutral', icon: 'i-lucide-timer-off' },
}

export const SPACE_STATUS: Record<'ACTIVE' | 'COMPLETED', StatusSpec> = {
  ACTIVE: { label: 'Active', tone: 'success', icon: 'i-lucide-activity' },
  COMPLETED: { label: 'Completed', tone: 'neutral', icon: 'i-lucide-flag' },
}

export const REPORT_STATUS: Record<'PENDING' | 'REVIEWED' | 'DISMISSED' | 'ACTIONED', StatusSpec> = {
  PENDING: { label: 'Pending review', tone: 'waiting', icon: 'i-lucide-hourglass' },
  REVIEWED: { label: 'Reviewed', tone: 'success', icon: 'i-lucide-eye' },
  DISMISSED: { label: 'Dismissed', tone: 'neutral', icon: 'i-lucide-ban' },
  ACTIONED: { label: 'Actioned', tone: 'danger', icon: 'i-lucide-gavel' },
}

export const LEVEL_LABEL: Record<MentoringLevel, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
}

/** A chip is only as loud as its meaning allows; a rating is data, not a state. */
export const SESSION_MODE_LABEL = { ONLINE: 'Online', IN_PERSON: 'In person' } as const

/**
 * What one number means, stated where it is read (05-mentoring.md §Page 2).
 * These strings are the tooltips; the values themselves are never recomputed.
 */
export const TRUST_TOOLTIPS = {
  sessionsHeld: 'Sessions this mentor marked as held. Each held session counts once.',
  completedMentorships: 'Programs that ran to a closing summary with this mentor.',
  rating: 'Average of every review left on this mentor’s sessions and programs.',
  responseHours: 'Average hours between a request arriving and this mentor answering it.',
} as const

/** The person on the other side of a request or a space. */
export function counterpart(row: {
  role: 'MENTOR' | 'MENTEE'
  mentor: { id: string; fullName: string; avatarUrl: string | null }
  mentee: { id: string; fullName: string; avatarUrl: string | null }
}) {
  return row.role === 'MENTOR' ? row.mentee : row.mentor
}

/** `matchScore` is rendered as a chip threshold, never as a percentage bar. */
export function isStrongMatch(mentor: Pick<MentorCard, 'matchScore'>): boolean {
  return (mentor.matchScore ?? 0) >= 0.85
}


