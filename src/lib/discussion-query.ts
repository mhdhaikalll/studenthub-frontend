import { normalizeTag } from '@/composables/useTags'
import { DISCUSSION_SORTS, type DiscussionSort } from '@/lib/discussions-api'

export interface FeedQueryState {
  q: string
  category: string
  courseCode: string
  tag: string | null
  author: string
  sort: DiscussionSort
  page: number
}

export type RawQuery = Record<string, string | string[] | null | undefined>

const isSort = (value: string): value is DiscussionSort =>
  DISCUSSION_SORTS.some((option) => option.value === value)

function text(raw: RawQuery, key: string, max: number): string {
  const value = raw[key]
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

/**
 * 03-discussions.md §Page 1 — filter state lives in the URL. A malformed `tag`
 * would be a 400 from the API, so it is normalized before it is ever sent, and
 * an anonymous caller can never hold `relevance` (the server would refuse to
 * personalize without a token, so the tab would lie about the order).
 */
export function readFeedQuery(raw: RawQuery, authenticated: boolean): FeedQueryState {
  const sortRaw = typeof raw.sort === 'string' ? raw.sort : ''
  const requested: DiscussionSort = isSort(sortRaw) ? sortRaw : authenticated ? 'relevance' : 'recent'
  const sort: DiscussionSort = authenticated ? requested : requested === 'relevance' ? 'recent' : requested

  const tag = normalizeTag(typeof raw.tag === 'string' ? raw.tag : '')

  return {
    q: text(raw, 'q', 200),
    category: text(raw, 'category', 60),
    courseCode: text(raw, 'courseCode', 20),
    tag: tag || null,
    author: text(raw, 'author', 64),
    sort,
    page: Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1),
  }
}

/** Always writes `sort` explicitly so the visible tab matches the server order. */
export function buildFeedQuery(state: FeedQueryState): Record<string, string> {
  const query: Record<string, string> = {}
  if (state.q) query.q = state.q
  if (state.category) query.category = state.category
  if (state.courseCode) query.courseCode = state.courseCode
  if (state.tag) query.tag = state.tag
  if (state.author) query.author = state.author
  query.sort = state.sort
  if (state.page > 1) query.page = String(state.page)
  return query
}

/** Every filter except the one the caller asked to keep. */
export function clearFilters(state: FeedQueryState): FeedQueryState {
  return {
    q: '',
    category: '',
    courseCode: '',
    tag: null,
    author: '',
    sort: state.sort,
    page: 1,
  }
}

export function hasAnyFilter(state: FeedQueryState): boolean {
  return Boolean(state.q || state.category || state.courseCode || state.tag || state.author)
}
