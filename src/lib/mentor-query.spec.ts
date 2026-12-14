import { describe, expect, it } from 'vitest'
import {
  buildMentorQuery,
  emptyMentorQuery,
  hasMentorFilter,
  readMentorQuery,
} from '@/lib/mentor-query'

describe('readMentorQuery', () => {
  it('defaults to relevance for authenticated callers and newest for anonymous', () => {
    expect(readMentorQuery({}, true).sort).toBe('relevance')
    expect(readMentorQuery({}, false).sort).toBe('recent')
  })

  it('never lets an anonymous caller hold relevance', () => {
    expect(readMentorQuery({ sort: 'relevance' }, false).sort).toBe('recent')
    expect(readMentorQuery({ sort: 'rating' }, false).sort).toBe('rating')
  })

  it('ignores a sort value the mentors endpoint does not accept', () => {
    expect(readMentorQuery({ sort: 'popular' }, true).sort).toBe('relevance')
    expect(readMentorQuery({ sort: 'top' }, false).sort).toBe('recent')
  })

  it('forces Newest when hasCapacity is on, because capacity ignores relevance', () => {
    const parsed = readMentorQuery({ sort: 'relevance', hasCapacity: 'true' }, true)
    expect(parsed.hasCapacity).toBe(true)
    expect(parsed.sort).toBe('recent')
  })

  it('only treats the literal "true" as the capacity flag', () => {
    expect(readMentorQuery({ hasCapacity: '1' }, true).hasCapacity).toBe(false)
    expect(readMentorQuery({ hasCapacity: 'false' }, true).hasCapacity).toBe(false)
  })

  it('keeps year inside 1–6 and drops anything malformed', () => {
    expect(readMentorQuery({ year: '3' }, true).year).toBe(3)
    expect(readMentorQuery({ year: '0' }, true).year).toBeNull()
    expect(readMentorQuery({ year: '7' }, true).year).toBeNull()
    expect(readMentorQuery({ year: 'abc' }, true).year).toBeNull()
  })

  it('accepts only the three documented levels', () => {
    expect(readMentorQuery({ level: 'advanced' }, true).level).toBe('ADVANCED')
    expect(readMentorQuery({ level: 'EXPERT' }, true).level).toBeNull()
  })

  it('normalizes expertise before it can reach the API', () => {
    expect(readMentorQuery({ expertise: '#Data_Structures!!' }, true).expertise).toBe('data-structures')
    expect(readMentorQuery({ expertise: '###' }, true).expertise).toBeNull()
  })

  it('drops time bounds unless a weekday is chosen', () => {
    const withoutWeekday = readMentorQuery({ availableAfter: '20:00', availableBefore: '22:00' }, true)
    expect(withoutWeekday.availableWeekday).toBeNull()
    expect(withoutWeekday.availableAfter).toBe('')
    expect(withoutWeekday.availableBefore).toBe('')

    const withWeekday = readMentorQuery(
      { availableWeekday: '1', availableAfter: '20:00', availableBefore: '22:00' },
      true,
    )
    expect(withWeekday.availableAfter).toBe('20:00')
    expect(withWeekday.availableBefore).toBe('22:00')
  })

  it('rejects a malformed time and a weekday outside 0–6', () => {
    expect(readMentorQuery({ availableWeekday: '1', availableAfter: '8pm' }, true).availableAfter).toBe('')
    expect(readMentorQuery({ availableWeekday: '9' }, true).availableWeekday).toBeNull()
  })

  it('uppercases the course filter and keeps minRating inside 1–5', () => {
    expect(readMentorQuery({ course: 'csc584' }, true).course).toBe('CSC584')
    expect(readMentorQuery({ minRating: '4' }, true).minRating).toBe(4)
    expect(readMentorQuery({ minRating: '7' }, true).minRating).toBeNull()
  })

  it('caps text filters at their DTO bounds', () => {
    const parsed = readMentorQuery({ search: 'x'.repeat(400), program: 'p'.repeat(200) }, true)
    expect(parsed.search).toHaveLength(200)
    expect(parsed.program).toHaveLength(120)
  })

  it('clamps the page to a positive integer', () => {
    expect(readMentorQuery({ page: '0' }, true).page).toBe(1)
    expect(readMentorQuery({ page: '4' }, true).page).toBe(4)
  })
})

describe('buildMentorQuery', () => {
  it('always sends sort explicitly so the tab matches the order', () => {
    expect(buildMentorQuery(emptyMentorQuery(false))).toEqual({ sort: 'recent' })
    expect(buildMentorQuery(emptyMentorQuery(true))).toEqual({ sort: 'relevance' })
  })

  it('serializes every set filter and drops page 1', () => {
    const query = buildMentorQuery({
      ...emptyMentorQuery(true),
      search: 'algorithms',
      program: 'CS230',
      year: 3,
      level: 'ADVANCED',
      expertise: 'algorithms',
      course: 'CSC248',
      minRating: 4,
      availableWeekday: 1,
      availableAfter: '20:00',
      availableBefore: '22:00',
      sort: 'rating',
      page: 2,
    })
    expect(query).toEqual({
      search: 'algorithms',
      program: 'CS230',
      year: '3',
      level: 'ADVANCED',
      expertise: 'algorithms',
      course: 'CSC248',
      minRating: '4',
      availableWeekday: '1',
      availableAfter: '20:00',
      availableBefore: '22:00',
      sort: 'rating',
      page: '2',
    })
  })

  it('never sends a time bound without its weekday', () => {
    const query = buildMentorQuery({
      ...emptyMentorQuery(true),
      availableAfter: '20:00',
      availableBefore: '22:00',
    })
    expect(query).toEqual({ sort: 'relevance' })
  })

  it('emits the literal true for hasCapacity', () => {
    const query = buildMentorQuery({ ...emptyMentorQuery(true), hasCapacity: true })
    expect(query.hasCapacity).toBe('true')
    expect(query.sort).toBe('relevance')
  })
})

describe('hasMentorFilter', () => {
  it('ignores sort and page', () => {
    expect(hasMentorFilter({ ...emptyMentorQuery(true), sort: 'rating', page: 3 })).toBe(false)
    expect(hasMentorFilter({ ...emptyMentorQuery(true), expertise: 'sql' })).toBe(true)
    expect(hasMentorFilter({ ...emptyMentorQuery(true), hasCapacity: true })).toBe(true)
  })
})
