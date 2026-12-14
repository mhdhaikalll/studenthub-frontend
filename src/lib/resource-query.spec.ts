import { describe, expect, it } from 'vitest'
import {
  buildResourceQuery,
  clearResourceFilters,
  hasResourceFilter,
  readResourceQuery,
  type ResourceQueryState,
} from '@/lib/resource-query'

const state = (patch: Partial<ResourceQueryState> = {}): ResourceQueryState => ({
  q: '',
  category: '',
  courseCode: '',
  fileType: null,
  tag: null,
  uploader: '',
  sort: 'recent',
  page: 1,
  ...patch,
})

describe('readResourceQuery', () => {
  it('defaults to relevance for authenticated callers and recent for anonymous', () => {
    expect(readResourceQuery({}, true).sort).toBe('relevance')
    expect(readResourceQuery({}, false).sort).toBe('recent')
  })

  it('never lets an anonymous caller select relevance', () => {
    expect(readResourceQuery({ sort: 'relevance' }, false).sort).toBe('recent')
    expect(readResourceQuery({ sort: 'popular' }, false).sort).toBe('popular')
  })

  it('ignores a sort value the resources endpoint does not accept', () => {
    expect(readResourceQuery({ sort: 'top' }, true).sort).toBe('relevance')
    expect(readResourceQuery({ sort: 'discussed' }, false).sort).toBe('recent')
  })

  it('accepts only the four documented file types', () => {
    expect(readResourceQuery({ fileType: 'PDF' }, false).fileType).toBe('pdf')
    expect(readResourceQuery({ fileType: 'csv' }, false).fileType).toBe('csv')
    expect(readResourceQuery({ fileType: 'xlsx' }, false).fileType).toBeNull()
    expect(readResourceQuery({ fileType: 'txt' }, false).fileType).toBeNull()
    expect(readResourceQuery({ fileType: '' }, false).fileType).toBeNull()
  })

  it('normalizes a tag before it can reach the API', () => {
    expect(readResourceQuery({ tag: '#Data_Structures!!' }, false).tag).toBe('data-structures')
    expect(readResourceQuery({ tag: '###' }, false).tag).toBeNull()
  })

  it('caps text filters at their DTO bounds', () => {
    const parsed = readResourceQuery(
      { q: 'x'.repeat(400), category: 'c'.repeat(90), courseCode: 'C'.repeat(40), uploader: 'u'.repeat(80) },
      false,
    )
    expect(parsed.q).toHaveLength(200)
    expect(parsed.category).toHaveLength(60)
    expect(parsed.courseCode).toHaveLength(20)
    expect(parsed.uploader).toHaveLength(64)
  })

  it('clamps the page to a positive integer', () => {
    expect(readResourceQuery({ page: '0' }, false).page).toBe(1)
    expect(readResourceQuery({ page: 'nope' }, false).page).toBe(1)
    expect(readResourceQuery({ page: '3' }, false).page).toBe(3)
  })
})

describe('buildResourceQuery', () => {
  it('always sends sort explicitly so the tab matches the order', () => {
    expect(buildResourceQuery(state())).toEqual({ sort: 'recent' })
    expect(buildResourceQuery(state({ sort: 'relevance' }))).toEqual({ sort: 'relevance' })
  })

  it('serializes every set filter and drops page 1', () => {
    const query = buildResourceQuery(
      state({
        q: 'sql',
        category: 'Past papers',
        courseCode: 'CSC584',
        fileType: 'pdf',
        tag: 'database',
        uploader: 'u1',
        sort: 'popular',
        page: 2,
      }),
    )
    expect(query).toEqual({
      q: 'sql',
      category: 'Past papers',
      courseCode: 'CSC584',
      fileType: 'pdf',
      tag: 'database',
      uploader: 'u1',
      sort: 'popular',
      page: '2',
    })
  })
})

describe('clearResourceFilters', () => {
  it('keeps the sort so a reset does not silently change the order', () => {
    const cleared = clearResourceFilters(state({ q: 'x', fileType: 'pdf', tag: 'sql', sort: 'popular', page: 4 }))
    expect(cleared).toEqual(state({ sort: 'popular' }))
    expect(hasResourceFilter(cleared)).toBe(false)
  })
})
