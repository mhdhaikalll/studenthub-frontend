import { describe, expect, it } from 'vitest'
import {
  buildFeedQuery,
  clearFilters,
  hasAnyFilter,
  readFeedQuery,
  type FeedQueryState,
} from '@/lib/discussion-query'

const state = (patch: Partial<FeedQueryState> = {}): FeedQueryState => ({
  q: '',
  category: '',
  courseCode: '',
  tag: null,
  author: '',
  sort: 'recent',
  page: 1,
  ...patch,
})

describe('readFeedQuery', () => {
  it('defaults to relevance for authenticated callers and recent for anonymous', () => {
    expect(readFeedQuery({}, true).sort).toBe('relevance')
    expect(readFeedQuery({}, false).sort).toBe('recent')
  })

  it('never lets an anonymous caller select relevance', () => {
    expect(readFeedQuery({ sort: 'relevance' }, false).sort).toBe('recent')
    expect(readFeedQuery({ sort: 'top' }, false).sort).toBe('top')
  })

  it('ignores an unknown sort value', () => {
    expect(readFeedQuery({ sort: 'popular' }, true).sort).toBe('relevance')
    expect(readFeedQuery({ sort: 'popular' }, false).sort).toBe('recent')
  })

  it('normalizes a tag before it can reach the API', () => {
    expect(readFeedQuery({ tag: '#Machine_Learning!!' }, false).tag).toBe('machine-learning')
    expect(readFeedQuery({ tag: '###' }, false).tag).toBeNull()
  })

  it('caps text filters at their DTO bounds', () => {
    const parsed = readFeedQuery(
      { q: 'x'.repeat(400), category: 'c'.repeat(90), courseCode: 'C'.repeat(40), author: 'a'.repeat(80) },
      false,
    )
    expect(parsed.q).toHaveLength(200)
    expect(parsed.category).toHaveLength(60)
    expect(parsed.courseCode).toHaveLength(20)
    expect(parsed.author).toHaveLength(64)
  })

  it('clamps the page to a positive integer', () => {
    expect(readFeedQuery({ page: '0' }, false).page).toBe(1)
    expect(readFeedQuery({ page: '-3' }, false).page).toBe(1)
    expect(readFeedQuery({ page: 'nope' }, false).page).toBe(1)
    expect(readFeedQuery({ page: '4' }, false).page).toBe(4)
  })
})

describe('buildFeedQuery', () => {
  it('always sends sort explicitly so the tab matches the order', () => {
    expect(buildFeedQuery(state())).toEqual({ sort: 'recent' })
    expect(buildFeedQuery(state({ sort: 'relevance' }))).toEqual({ sort: 'relevance' })
  })

  it('drops empty filters and page 1', () => {
    const query = buildFeedQuery(state({ q: '', tag: null, page: 1 }))
    expect(Object.keys(query)).toEqual(['sort'])
  })

  it('serializes every set filter', () => {
    const query = buildFeedQuery(
      state({ q: 'monorepo', category: 'Coursework', courseCode: 'CSC584', tag: 'nest', author: 'u1', sort: 'top', page: 3 }),
    )
    expect(query).toEqual({
      q: 'monorepo',
      category: 'Coursework',
      courseCode: 'CSC584',
      tag: 'nest',
      author: 'u1',
      sort: 'top',
      page: '3',
    })
  })
})

describe('clearFilters', () => {
  it('keeps the sort so resetting does not silently change the order', () => {
    const cleared = clearFilters(state({ q: 'x', tag: 'nest', sort: 'top', page: 4 }))
    expect(cleared).toEqual(state({ sort: 'top' }))
    expect(hasAnyFilter(cleared)).toBe(false)
  })

  it('reports whether any filter is active', () => {
    expect(hasAnyFilter(state())).toBe(false)
    expect(hasAnyFilter(state({ tag: 'nest' }))).toBe(true)
    expect(hasAnyFilter(state({ author: 'u1' }))).toBe(true)
  })
})
