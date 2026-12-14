import { describe, expect, it } from 'vitest'
import { normalizeInterests, normalizeTag, stripHash } from '@/composables/useTags'

describe('normalizeTag', () => {
  it('mirrors the backend rules', () => {
    expect(normalizeTag('  #Machine_Learning!!  ')).toBe('machine-learning')
    expect(normalizeTag('web   dev')).toBe('web-dev')
    expect(normalizeTag('--web--dev--')).toBe('web-dev')
  })

  it('caps at 24 characters', () => {
    expect(normalizeTag('a'.repeat(40))).toHaveLength(24)
  })

  it('returns an empty slug for unusable input', () => {
    expect(normalizeTag('###')).toBe('')
    expect(normalizeTag('!!!')).toBe('')
  })
})

describe('normalizeInterests', () => {
  it('preserves order: the first tag carries the most weight', () => {
    expect(normalizeInterests(['#ml', '#webdev'])).toEqual(['#ml', '#webdev'])
    expect(normalizeInterests(['#webdev', '#ml'])).toEqual(['#webdev', '#ml'])
  })

  it('dedupes without reordering and caps at 10', () => {
    expect(normalizeInterests(['#a', '#A', '#b'])).toEqual(['#a', '#b'])
    expect(normalizeInterests(Array.from({ length: 14 }, (_, i) => `tag${i}`))).toHaveLength(10)
  })

  it('strips the hash from input and re-adds the canonical one', () => {
    expect(normalizeInterests(['webdev'])).toEqual(['#webdev'])
    expect(normalizeInterests(['#webdev'])).toEqual(['#webdev'])
  })
})

describe('stripHash', () => {
  it('removes only a leading hash', () => {
    expect(stripHash('#webdev')).toBe('webdev')
    expect(stripHash('web#dev')).toBe('web#dev')
  })
})
