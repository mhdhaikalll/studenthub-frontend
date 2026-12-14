import { describe, expect, it } from 'vitest'
import {
  buildWorkspaceQuery,
  channelNumber,
  describeActivity,
  emptyWorkspaceQuery,
  hasWorkspaceFilter,
  readWorkspaceQuery,
} from '@/lib/workspace-query'

describe('readWorkspaceQuery', () => {
  it('defaults to the whole index, ranked for authenticated callers', () => {
    const state = readWorkspaceQuery({})
    expect(state.scope).toBe('all')
    expect(state.sort).toBe('relevance')
    expect(state.page).toBe(1)
    expect(state.tag).toBeNull()
    expect(state.visibility).toBeNull()
  })

  it('accepts the documented scope and sort values only', () => {
    expect(readWorkspaceQuery({ scope: 'owned', sort: 'active' }).scope).toBe('owned')
    expect(readWorkspaceQuery({ scope: 'private', sort: 'top' }).scope).toBe('all')
    expect(readWorkspaceQuery({ scope: 'private', sort: 'top' }).sort).toBe('relevance')
  })

  it('normalizes a tag before it can reach the API as a 400', () => {
    expect(readWorkspaceQuery({ tag: '#Data_Structures!!' }).tag).toBe('data-structures')
    expect(readWorkspaceQuery({ tag: '###' }).tag).toBeNull()
  })

  it('accepts visibility case-insensitively and drops anything else', () => {
    expect(readWorkspaceQuery({ visibility: 'private' }).visibility).toBe('PRIVATE')
    expect(readWorkspaceQuery({ visibility: 'hidden' }).visibility).toBeNull()
  })

  it('caps text filters at their DTO bounds', () => {
    const state = readWorkspaceQuery({ search: 'x'.repeat(400), courseCode: 'c'.repeat(40) })
    expect(state.search).toHaveLength(200)
    expect(state.courseCode).toHaveLength(20)
  })

  it('clamps the page to a positive integer', () => {
    expect(readWorkspaceQuery({ page: '0' }).page).toBe(1)
    expect(readWorkspaceQuery({ page: 'abc' }).page).toBe(1)
    expect(readWorkspaceQuery({ page: '3' }).page).toBe(3)
  })
})

describe('buildWorkspaceQuery', () => {
  it('always sends scope and sort so the visible tabs match the server order', () => {
    expect(buildWorkspaceQuery(emptyWorkspaceQuery())).toEqual({ scope: 'all', sort: 'relevance' })
  })

  it('serializes every filter and drops page 1', () => {
    expect(
      buildWorkspaceQuery({
        search: 'algorithms',
        courseCode: 'CSC236',
        tag: 'final-year',
        visibility: 'PUBLIC',
        scope: 'member',
        sort: 'active',
        page: 2,
      }),
    ).toEqual({
      search: 'algorithms',
      courseCode: 'CSC236',
      tag: 'final-year',
      visibility: 'PUBLIC',
      scope: 'member',
      sort: 'active',
      page: '2',
    })
  })
})

describe('hasWorkspaceFilter', () => {
  it('counts a scope change as a filter, because it changes the server answer', () => {
    expect(hasWorkspaceFilter(emptyWorkspaceQuery())).toBe(false)
    expect(hasWorkspaceFilter({ ...emptyWorkspaceQuery(), scope: 'owned' })).toBe(true)
    expect(hasWorkspaceFilter({ ...emptyWorkspaceQuery(), sort: 'recent', page: 4 })).toBe(false)
    expect(hasWorkspaceFilter({ ...emptyWorkspaceQuery(), visibility: 'PRIVATE' })).toBe(true)
  })
})

describe('channelNumber', () => {
  it('pads to two digits so the index reads as a numbered sheet', () => {
    expect(channelNumber(0)).toBe('01')
    expect(channelNumber(9)).toBe('10')
    expect(channelNumber(119)).toBe('120')
  })
})

describe('describeActivity', () => {
  it('lists changed fields for an update instead of guessing sentences', () => {
    const fact = describeActivity('WORKSPACE_UPDATED', { fields: ['name', 'tags'] })
    expect(fact.template).toBe('changed the workspace details')
    expect(fact.fields?.[0]?.value).toBe('name · tags')
  })

  it('names the role a member was given', () => {
    expect(describeActivity('ROLE_CHANGED', { userId: 'abc', role: 'ADMIN' }).template).toBe(
      "changed a member's role to admin",
    )
  })

  it('never throws on an unknown or missing metadata shape', () => {
    expect(describeActivity('MEMBER_ADDED', null).template).toBe('added a member')
    expect(describeActivity('SOMETHING_NEW', { any: 1 }).template).toBe('updated the workspace')
    const created = describeActivity('WORKSPACE_CREATED', { name: 'Alpha' })
    expect(created.template).toBe('created this workspace')
  })

  it('shortens long ids so the line stays readable', () => {
    expect(describeActivity('MEMBER_REMOVED', { userId: '12345678-1234-1234-1234-123456789012' }).detail).toBe('12345678…')
  })
})
