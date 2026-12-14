import { describe, expect, it } from 'vitest'
import {
  addDaysToKey,
  daysBetweenKeys,
  formatCampusDay,
  formatCampusInstant,
  formatDayKey,
  formatDuration,
  formatWindow,
  instantToWallClock,
  minutesOf,
  todayDayKey,
  wallClockToInstant,
  weekdayLabel,
  within24Hours,
} from '@/lib/mentoring-time'

describe('campus time formatting', () => {
  it('formats a UTC instant in Asia/Kuala_Lumpur, not the browser zone', () => {
    // 2026-11-13T02:00Z is 10:00 on Friday 13 November in Kuala Lumpur.
    expect(formatCampusInstant('2026-11-13T02:00:00.000Z')).toBe('Fri 13 Nov 10:00')
    expect(formatCampusDay('2026-11-13T02:00:00.000Z')).toBe('Fri 13 Nov')
  })

  it('never shifts a day key across midnight', () => {
    // 23:30Z on the 12th is 07:30 on the 13th in KL.
    expect(formatCampusDay('2026-11-12T23:30:00.000Z')).toBe('Fri 13 Nov')
  })

  it('derives the campus day key of an instant', () => {
    expect(todayDayKey(new Date('2026-11-12T16:30:00.000Z'))).toBe('2026-11-13')
  })
})

describe('day keys', () => {
  it('formats a day key from the string without re-parsing', () => {
    expect(formatDayKey('2026-11-08')).toBe('Sun 8 Nov')
    expect(formatDayKey('2026-11-14')).toBe('Sat 14 Nov')
  })

  it('adds days across month boundaries', () => {
    expect(addDaysToKey('2026-11-28', 5)).toBe('2026-12-03')
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('counts days between keys inclusively by difference', () => {
    expect(daysBetweenKeys('2026-11-08', '2026-11-21')).toBe(13)
  })
})

describe('wall clock', () => {
  it('sends an ISO instant with the campus offset', () => {
    expect(wallClockToInstant('2026-11-13T10:00')).toBe('2026-11-13T10:00:00+08:00')
    expect(wallClockToInstant('2026-11-13T10:00:30')).toBe('2026-11-13T10:00:30+08:00')
    expect(wallClockToInstant('nonsense')).toBeNull()
  })

  it('round-trips an instant through a datetime-local value in campus time', () => {
    expect(instantToWallClock('2026-11-13T02:00:00.000Z')).toBe('2026-11-13T10:00')
  })

  it('reads slot times as minutes and labels weekdays from the catalogue', () => {
    expect(minutesOf('20:00')).toBe(1200)
    expect(minutesOf('bad')).toBeNaN()
    expect(weekdayLabel(0)).toBe('Sun')
    expect(weekdayLabel(6)).toBe('Sat')
  })
})

describe('presentation helpers', () => {
  it('formats durations and windows', () => {
    expect(formatDuration(60)).toBe('1 h')
    expect(formatDuration(90)).toBe('1 h 30 min')
    expect(formatDuration(45)).toBe('45 min')
    expect(formatWindow('09:00', '12:00')).toBe('09:00 – 12:00')
  })

  it('flags only a pending instant inside the next 24 hours', () => {
    const now = new Date('2026-11-08T09:00:00Z').getTime()
    expect(within24Hours('2026-11-08T20:00:00Z', now)).toBe(true)
    expect(within24Hours('2026-11-10T20:00:00Z', now)).toBe(false)
    expect(within24Hours('2026-11-07T20:00:00Z', now)).toBe(false)
  })
})
