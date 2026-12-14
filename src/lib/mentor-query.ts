import { normalizeTag } from '@/composables/useTags'
import {
  MENTOR_SORTS,
  type MentoringLevel,
  type MentorSort,
} from '@/lib/mentoring-api'

export interface MentorQueryState {
  search: string
  program: string
  year: number | null
  level: MentoringLevel | null
  expertise: string | null
  course: string
  minRating: number | null
  hasCapacity: boolean
  availableWeekday: number | null
  availableAfter: string
  availableBefore: string
  sort: MentorSort
  page: number
}

export type RawQuery = Record<string, string | string[] | null | undefined>

const LEVELS: MentoringLevel[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED']
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

const isSort = (value: string): value is MentorSort =>
  MENTOR_SORTS.some((option) => option.value === value)

function text(raw: RawQuery, key: string, max: number): string {
  const value = raw[key]
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

function int(raw: RawQuery, key: string): number | null {
  const value = raw[key]
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  return Number.parseInt(value, 10)
}

/**
 * 05-mentoring.md §Page 1 — filter state lives in the URL. Three rules are
 * enforced here because they are validation, not filtering: `year` 1–6, a
 * normalized `expertise` slug, and a weekday that `availableAfter`/`Before`
 * cannot exist without. `hasCapacity` forces the order to "Newest" because the
 * server ignores relevance on that path.
 */
export function readMentorQuery(raw: RawQuery, authenticated: boolean): MentorQueryState {
  const sortRaw = typeof raw.sort === 'string' ? raw.sort : ''
  let sort: MentorSort = isSort(sortRaw) ? sortRaw : authenticated ? 'relevance' : 'recent'
  if (!authenticated && sort === 'relevance') sort = 'recent'

  const year = int(raw, 'year')
  const minRating = int(raw, 'minRating')
  const weekday = int(raw, 'availableWeekday')
  const availableWeekday = weekday !== null && weekday >= 0 && weekday <= 6 ? weekday : null

  const levelRaw = typeof raw.level === 'string' ? raw.level.toUpperCase() : ''
  const level = LEVELS.includes(levelRaw as MentoringLevel) ? (levelRaw as MentoringLevel) : null

  const expertise = normalizeTag(typeof raw.expertise === 'string' ? raw.expertise : '') || null
  const afterRaw = typeof raw.availableAfter === 'string' ? raw.availableAfter : ''
  const beforeRaw = typeof raw.availableBefore === 'string' ? raw.availableBefore : ''

  const hasCapacity = raw.hasCapacity === 'true'
  // The capacity path returns newest-first; a "For you" tab would be a lie.
  if (hasCapacity) sort = 'recent'

  return {
    search: text(raw, 'search', 200),
    program: text(raw, 'program', 120),
    year: year !== null && year >= 1 && year <= 6 ? year : null,
    level,
    expertise,
    course: text(raw, 'course', 20).toUpperCase(),
    minRating: minRating !== null && minRating >= 1 && minRating <= 5 ? minRating : null,
    hasCapacity,
    availableWeekday,
    // Time bounds are meaningless without a weekday, and the API returns 400.
    availableAfter: availableWeekday !== null && TIME.test(afterRaw) ? afterRaw : '',
    availableBefore: availableWeekday !== null && TIME.test(beforeRaw) ? beforeRaw : '',
    sort,
    page: Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1),
  }
}

/** Always writes `sort` so the visible tab matches the server order. */
export function buildMentorQuery(state: MentorQueryState): Record<string, string> {
  const query: Record<string, string> = {}
  if (state.search) query.search = state.search
  if (state.program) query.program = state.program
  if (state.year !== null) query.year = String(state.year)
  if (state.level) query.level = state.level
  if (state.expertise) query.expertise = state.expertise
  if (state.course) query.course = state.course
  if (state.minRating !== null) query.minRating = String(state.minRating)
  if (state.hasCapacity) query.hasCapacity = 'true'
  if (state.availableWeekday !== null) {
    query.availableWeekday = String(state.availableWeekday)
    if (state.availableAfter) query.availableAfter = state.availableAfter
    if (state.availableBefore) query.availableBefore = state.availableBefore
  }
  query.sort = state.sort
  if (state.page > 1) query.page = String(state.page)
  return query
}

export function hasMentorFilter(state: MentorQueryState): boolean {
  return Boolean(
    state.search ||
      state.program ||
      state.year !== null ||
      state.level ||
      state.expertise ||
      state.course ||
      state.minRating !== null ||
      state.hasCapacity ||
      state.availableWeekday !== null,
  )
}

export function emptyMentorQuery(authenticated: boolean): MentorQueryState {
  return {
    search: '',
    program: '',
    year: null,
    level: null,
    expertise: null,
    course: '',
    minRating: null,
    hasCapacity: false,
    availableWeekday: null,
    availableAfter: '',
    availableBefore: '',
    sort: authenticated ? 'relevance' : 'recent',
    page: 1,
  }
}
