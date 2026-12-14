import { describe, expect, it } from 'vitest'
import { buildProfilePatch, hasPatch, type ProfileFormState } from '@/lib/profile-diff'

const base: ProfileFormState = {
  fullName: 'Ali bin Ahmad',
  yearOfStudy: 2,
  bio: 'Computer science.',
  avatarUrl: 'https://cdn.example.com/a.png',
  interest: ['#webdev', '#ml'],
}

describe('buildProfilePatch', () => {
  it('omits untouched fields entirely', () => {
    expect(buildProfilePatch(base, { ...base })).toEqual({})
  })

  it('never sends interest: [] when the field was untouched', () => {
    const patch = buildProfilePatch(base, { ...base, fullName: 'Ali Ahmad' })
    expect(patch).toEqual({ fullName: 'Ali Ahmad' })
    expect('interest' in patch).toBe(false)
  })

  it('sends interest: [] only when the user actually cleared the list', () => {
    const patch = buildProfilePatch(base, { ...base, interest: [] })
    expect(patch).toEqual({ interest: [] })
  })

  it('keeps interest order and the leading # (order is positional weight)', () => {
    const patch = buildProfilePatch(base, { ...base, interest: ['#ml', '#webdev'] })
    expect(patch.interest).toEqual(['#ml', '#webdev'])
  })

  it('normalizes new interests with the backend rules', () => {
    const patch = buildProfilePatch(base, { ...base, interest: ['#Machine Learning', '#web_dev'] })
    expect(patch.interest).toEqual(['#machine-learning', '#web-dev'])
  })

  it('trims text fields and detects an all-whitespace change', () => {
    const patch = buildProfilePatch(base, { ...base, fullName: '  Ali bin Ahmad  ' })
    expect(patch).toEqual({})
  })

  it('sends an emptied bio as an empty string', () => {
    expect(buildProfilePatch(base, { ...base, bio: '   ' })).toEqual({ bio: '' })
  })

  it('never includes email, role, studentId or points', () => {
    const patch = buildProfilePatch(base, { ...base, yearOfStudy: 3 }) as Record<string, unknown>
    for (const forbidden of ['email', 'role', 'studentId', 'points']) {
      expect(patch).not.toHaveProperty(forbidden)
    }
  })
})

describe('hasPatch', () => {
  it('is false for an empty payload', () => {
    expect(hasPatch({})).toBe(false)
  })

  it('is true when any field changed', () => {
    expect(hasPatch({ bio: 'hi' })).toBe(true)
  })
})
