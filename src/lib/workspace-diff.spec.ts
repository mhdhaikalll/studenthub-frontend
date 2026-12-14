import { describe, expect, it } from 'vitest'
import { buildWorkspacePatch, hasWorkspacePatch, type WorkspaceFormState } from '@/lib/workspace-diff'

const base: WorkspaceFormState = {
  name: 'CSC584 Final Project',
  description: 'Group 3 project room',
  courseCode: 'CSC584',
  visibility: 'PUBLIC',
  tags: ['final-year', 'database'],
}

describe('buildWorkspacePatch', () => {
  it('sends nothing when nothing changed', () => {
    const patch = buildWorkspacePatch(base, { ...base, tags: [...base.tags] })
    expect(patch).toEqual({})
    expect(hasWorkspacePatch(patch)).toBe(false)
  })

  it('sends only the changed field, trimmed', () => {
    expect(buildWorkspacePatch(base, { ...base, name: '  Renamed group  ' })).toEqual({ name: 'Renamed group' })
  })

  it('sends tag order changes, because order is positional weight', () => {
    expect(buildWorkspacePatch(base, { ...base, tags: ['database', 'final-year'] })).toEqual({
      tags: ['database', 'final-year'],
    })
  })

  it('sends an explicit clear for an emptied tag list', () => {
    expect(buildWorkspacePatch(base, { ...base, tags: [] })).toEqual({ tags: [] })
  })

  it('sends an empty course code to clear it, upper-cased', () => {
    expect(buildWorkspacePatch(base, { ...base, courseCode: '' })).toEqual({ courseCode: '' })
    expect(buildWorkspacePatch(base, { ...base, courseCode: 'csc236' })).toEqual({ courseCode: 'CSC236' })
  })

  it('sends a visibility change', () => {
    expect(buildWorkspacePatch(base, { ...base, visibility: 'PRIVATE' })).toEqual({ visibility: 'PRIVATE' })
  })
})
