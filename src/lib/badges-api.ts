import { api } from '@/lib/client'
import type { BadgeAudience } from '@/lib/mentoring-api'

/**
 * Mirrors `backend-v2/src/badges` (the general badge system that replaced the
 * mentoring-only one on 2026-12-09; see backend-v2/docs/changes/2026-12-09-general-badges.md).
 *
 * The catalogue now carries `category` and `target`, and `/badges/progress`
 * gives the viewer's own count toward each count-based badge, so a locked card
 * can say "3 of 5" truthfully instead of only stating the rule.
 */

export type BadgeCategory = 'MENTORING' | 'DISCUSSIONS' | 'RESOURCES'

export interface BadgeDefinition {
  code: string
  category: BadgeCategory
  /** Mentoring only; null for every other category. */
  audience: BadgeAudience | null
  label: string
  description: string
  /** The threshold for count-based badges; null when the rule is not a single count. */
  target: number | null
}

export interface EarnedBadge {
  id?: string
  code: string
  category: BadgeCategory
  audience: BadgeAudience | null
  label: string
  description: string
  awardedAt: string
}

export interface BadgeProgress {
  code: string
  current: number
  target: number
  earned: boolean
}

export const badgesApi = {
  mine: () => api.get<EarnedBadge[]>('/badges'),
  catalogue: () => api.get<BadgeDefinition[]>('/badges/catalogue'),
  progress: () => api.get<BadgeProgress[]>('/badges/progress'),
}

/**
 * How each badge is earned, in words. The thresholds live on the server
 * (`badgeCodesFor` in mentoring.util.ts and `contentBadgeCodes` in
 * badge-counters.service.ts); `badges-api.spec.ts` pins every sentence's number
 * against them so a server change shows up as a failing test.
 */
export interface BadgeRule {
  /** The one sentence the card prints under the description. */
  requirement: string
  /** Where the work happens, as a link this page can offer. */
  next?: { label: string; to: string }
}

export const BADGE_RULES: Record<string, BadgeRule> = {
  MENTOR_FIRST_MENTEE: {
    requirement: 'Accept one mentoring request.',
    next: { label: 'Review incoming requests', to: '/mentoring/requests' },
  },
  MENTOR_TEN_SESSIONS: {
    requirement: 'Hold ten completed mentoring sessions.',
  },
  MENTOR_FIVE_COMPLETED: {
    requirement: 'Complete five mentoring programs.',
  },
  MENTOR_TOP_RATED: {
    requirement: 'Keep a rating of 4.5 or higher across at least three mentees.',
  },
  MENTEE_GOAL_ACHIEVED: {
    requirement: 'Achieve one goal in a mentoring program.',
  },
  MENTEE_CONSISTENT_LEARNER: {
    requirement: 'Complete five mentoring sessions as a mentee.',
  },
  MENTEE_FIRST_PROGRAM: {
    requirement: 'Complete one mentoring program as a mentee.',
    next: { label: 'Find a mentor', to: '/mentors' },
  },
  USEFUL_QUESTION: {
    requirement: 'Get one discussion to a score of +5 from other students. Your own vote does not count.',
    next: { label: 'Start a discussion', to: '/discussions/new' },
  },
  SHARED_RESOURCE: {
    requirement: 'Have five other students download one resource you uploaded.',
    next: { label: 'Upload a resource', to: '/resources/upload' },
  },
}

/** Sections of the page, in reading order. Mentoring splits by side. */
export type BadgeGroupKey = BadgeAudience | Exclude<BadgeCategory, 'MENTORING'>

export const BADGE_GROUP_LABEL: Record<BadgeGroupKey, string> = {
  MENTOR: 'Mentor badges',
  MENTEE: 'Mentee badges',
  DISCUSSIONS: 'Discussion badges',
  RESOURCES: 'Resource badges',
}

/** The same section in a single badge's caption. */
export const BADGE_GROUP_NOUN: Record<BadgeGroupKey, string> = {
  MENTOR: 'as a mentor',
  MENTEE: 'as a mentee',
  DISCUSSIONS: 'in discussions',
  RESOURCES: 'in the resource library',
}

const GROUP_ORDER: BadgeGroupKey[] = ['DISCUSSIONS', 'RESOURCES', 'MENTOR', 'MENTEE']

export function groupKeyOf(entry: Pick<BadgeDefinition, 'category' | 'audience'>): BadgeGroupKey {
  if (entry.category === 'MENTORING') return entry.audience ?? 'MENTEE'
  return entry.category
}

export interface BadgeGroup {
  key: BadgeGroupKey
  label: string
  entries: BadgeDefinition[]
}

/**
 * The catalogue in sections. Discussions and resources come first: every
 * student can work toward them, while mentoring badges only matter once you
 * mentor or are mentored. Server order is kept inside a section (easiest first).
 */
export function groupBadges(catalogue: readonly BadgeDefinition[]): BadgeGroup[] {
  const groups: BadgeGroup[] = []
  for (const key of GROUP_ORDER) {
    const entries = catalogue.filter((entry) => groupKeyOf(entry) === key)
    if (entries.length) groups.push({ key, label: BADGE_GROUP_LABEL[key], entries })
  }
  return groups
}

/** A rule for a code the page has not been taught yet reads as "not specified". */
export function ruleFor(code: string): BadgeRule | null {
  return BADGE_RULES[code] ?? null
}
