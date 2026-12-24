import { describe, expect, it } from 'vitest'
import { BADGE_RULES, groupBadges, groupKeyOf, ruleFor, type BadgeDefinition } from '@/lib/badges-api'

/**
 * The catalogue the server actually serves (backend-v2/src/badges/badges.catalogue.ts).
 * The page states a rule for every one of these; a missing rule would leave a
 * card that says nothing about how to earn it.
 */
const m = (code: string, audience: 'MENTOR' | 'MENTEE', label: string, target: number | null): BadgeDefinition => ({
  code,
  category: 'MENTORING',
  audience,
  label,
  description: label,
  target,
})

const CATALOGUE: BadgeDefinition[] = [
  m('MENTOR_FIRST_MENTEE', 'MENTOR', 'First mentee', 1),
  m('MENTOR_TEN_SESSIONS', 'MENTOR', 'Ten sessions', 10),
  m('MENTOR_FIVE_COMPLETED', 'MENTOR', 'Five programs', 5),
  m('MENTOR_TOP_RATED', 'MENTOR', 'Top rated', null),
  m('MENTEE_GOAL_ACHIEVED', 'MENTEE', 'Goal achieved', 1),
  m('MENTEE_CONSISTENT_LEARNER', 'MENTEE', 'Consistent learner', 5),
  m('MENTEE_FIRST_PROGRAM', 'MENTEE', 'First program', 1),
  {
    code: 'USEFUL_QUESTION',
    category: 'DISCUSSIONS',
    audience: null,
    label: 'Useful question',
    description: 'A discussion of yours reached +5 from other students',
    target: 5,
  },
  {
    code: 'SHARED_RESOURCE',
    category: 'RESOURCES',
    audience: null,
    label: 'Shared resource',
    description: 'A resource you shared was downloaded by 5 other students',
    target: 5,
  },
]

describe('badge rules', () => {
  it('has a stated rule for every badge the server can award', () => {
    for (const entry of CATALOGUE) {
      const rule = ruleFor(entry.code)
      expect(rule, `no rule for ${entry.code}`).not.toBeNull()
      expect(rule!.requirement.length).toBeGreaterThan(10)
    }
  })

  it('teaches no badge the server does not serve', () => {
    const codes = new Set(CATALOGUE.map((entry) => entry.code))
    for (const code of Object.keys(BADGE_RULES)) {
      expect(codes.has(code), `rule for unknown badge ${code}`).toBe(true)
    }
  })

  it('carries the server thresholds, not rounder ones', () => {
    // These numbers are badgeCodesFor: 1 accepted, 10 sessions, 5 programs,
    // ratingCount >= 3 with ratingAvg >= 4.5, 1 goal, 5 sessions, 1 program.
    const expected: Record<string, string[]> = {
      MENTOR_FIRST_MENTEE: ['one'],
      MENTOR_TEN_SESSIONS: ['ten'],
      MENTOR_FIVE_COMPLETED: ['five'],
      MENTOR_TOP_RATED: ['4.5', 'three'],
      MENTEE_GOAL_ACHIEVED: ['one goal'],
      MENTEE_CONSISTENT_LEARNER: ['five'],
      MENTEE_FIRST_PROGRAM: ['one mentoring program'],
      USEFUL_QUESTION: ['+5', 'other students'],
      SHARED_RESOURCE: ['five other students'],
    }
    const missing = Object.entries(expected).flatMap(([code, fragments]) =>
      fragments
        .filter((fragment) => !BADGE_RULES[code]?.requirement.includes(fragment))
        .map((fragment) => `${code}: ${fragment}`),
    )
    expect(missing).toEqual([])
  })

  it('points only at routes the product has', () => {
    const known = new Set(['/mentoring/requests', '/mentors', '/discussions/new', '/resources/upload'])
    const unknown = Object.values(BADGE_RULES)
      .flatMap((rule) => (rule.next ? [rule.next.to] : []))
      .filter((to) => !known.has(to))
    expect(unknown).toEqual([])
  })
})

describe('groupBadges', () => {
  it('orders discussions, resources, mentor, mentee and keeps server order inside each', () => {
    const groups = groupBadges(CATALOGUE)
    expect(groups.map((g) => g.key)).toEqual(['DISCUSSIONS', 'RESOURCES', 'MENTOR', 'MENTEE'])
    expect(groups[2]?.entries.map((e) => e.code)).toEqual([
      'MENTOR_FIRST_MENTEE',
      'MENTOR_TEN_SESSIONS',
      'MENTOR_FIVE_COMPLETED',
      'MENTOR_TOP_RATED',
    ])
  })

  it('omits an empty section rather than printing a heading with nothing under it', () => {
    const groups = groupBadges(CATALOGUE.filter((entry) => entry.audience === 'MENTEE'))
    expect(groups).toHaveLength(1)
    expect(groups[0]?.key).toBe('MENTEE')
  })

  it('renders nothing for an empty catalogue', () => {
    expect(groupBadges([])).toEqual([])
  })

  it('splits mentoring by side and other categories by category', () => {
    expect(groupKeyOf({ category: 'MENTORING', audience: 'MENTOR' })).toBe('MENTOR')
    expect(groupKeyOf({ category: 'RESOURCES', audience: null })).toBe('RESOURCES')
  })
})
