import { describe, expect, it } from 'vitest'
import { buildResourcePatch, hasResourcePatch, type ResourceFormState } from '@/lib/resource-diff'

const state = (patch: Partial<ResourceFormState> = {}): ResourceFormState => ({
  title: 'CSC584 Week 6 notes',
  description: 'Normalisation',
  category: 'Lecture notes',
  courseCode: 'CSC584',
  tags: ['database', 'sql'],
  ...patch,
})

describe('buildResourcePatch', () => {
  it('sends nothing when no field changed', () => {
    const payload = buildResourcePatch(state(), state())
    expect(payload).toEqual({})
    expect(hasResourcePatch(payload)).toBe(false)
  })

  it('sends only the changed fields', () => {
    expect(buildResourcePatch(state(), state({ title: 'CSC584 Week 7 notes' }))).toEqual({
      title: 'CSC584 Week 7 notes',
    })
  })

  it('clears a course code explicitly with an empty string', () => {
    expect(buildResourcePatch(state(), state({ courseCode: '  ' }))).toEqual({ courseCode: '' })
  })

  it('clears tags explicitly with an empty array, never by omission', () => {
    expect(buildResourcePatch(state(), state({ tags: [] }))).toEqual({ tags: [] })
  })

  it('treats tag order as meaningful', () => {
    expect(buildResourcePatch(state(), state({ tags: ['sql', 'database'] }))).toEqual({
      tags: ['sql', 'database'],
    })
  })

  it('trims text before comparing so whitespace is not a change', () => {
    expect(buildResourcePatch(state(), state({ title: '  CSC584 Week 6 notes  ' }))).toEqual({})
  })
})
