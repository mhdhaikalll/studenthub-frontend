import { describe, expect, it } from 'vitest'
import { buildDiscussionPatch, hasDiscussionPatch, type DiscussionFormState } from '@/lib/discussion-diff'

const form = (patch: Partial<DiscussionFormState> = {}): DiscussionFormState => ({
  title: 'How do I structure a monorepo?',
  content: 'Splitting a NestJS app into shared libraries.',
  category: 'Coursework',
  courseCode: 'CSC584',
  tags: ['nest', 'architecture'],
  ...patch,
})

describe('buildDiscussionPatch', () => {
  it('sends nothing when nothing changed', () => {
    expect(buildDiscussionPatch(form(), form())).toEqual({})
    expect(hasDiscussionPatch(buildDiscussionPatch(form(), form()))).toBe(false)
  })

  it('sends only the changed field', () => {
    expect(buildDiscussionPatch(form(), form({ title: 'How do I split a monorepo?' }))).toEqual({
      title: 'How do I split a monorepo?',
    })
  })

  it('trims before comparing so whitespace alone is not a change', () => {
    expect(buildDiscussionPatch(form(), form({ title: '  How do I structure a monorepo?  ' }))).toEqual({})
  })

  it('clears the course code with an explicit empty string', () => {
    expect(buildDiscussionPatch(form(), form({ courseCode: '' }))).toEqual({ courseCode: '' })
  })

  it('clears tags with an empty array, never by omission', () => {
    const patch = buildDiscussionPatch(form(), form({ tags: [] }))
    expect(patch).toEqual({ tags: [] })
    expect('tags' in patch).toBe(true)
  })

  it('treats tag order as meaningful', () => {
    expect(buildDiscussionPatch(form(), form({ tags: ['architecture', 'nest'] }))).toEqual({
      tags: ['architecture', 'nest'],
    })
  })

  it('detects an added tag at the end', () => {
    expect(buildDiscussionPatch(form(), form({ tags: ['nest', 'architecture', 'testing'] }))).toEqual({
      tags: ['nest', 'architecture', 'testing'],
    })
  })

  it('collects several changed fields at once', () => {
    const patch = buildDiscussionPatch(
      form(),
      form({ content: 'A different body entirely.', category: 'Projects', tags: ['nest'] }),
    )
    expect(patch).toEqual({ content: 'A different body entirely.', category: 'Projects', tags: ['nest'] })
  })
})
