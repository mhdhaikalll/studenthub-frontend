import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  clampRange,
  clockLabel,
  dayLabel,
  diffDays,
  gridStart,
  isDayKey,
  klClock,
  klDayKey,
  minutesOfDay,
  monthGrid,
  monthTitle,
  shortDayLabel,
  startOfWeek,
  weekdayOf,
} from '@/lib/planner-date'

describe('isDayKey', () => {
  it('accepts a real calendar day', () => {
    expect(isDayKey('2026-11-13')).toBe(true)
    expect(isDayKey('2028-02-29')).toBe(true)
  })

  it('rejects malformed and impossible days', () => {
    expect(isDayKey('2026-11-31')).toBe(false)
    expect(isDayKey('2026-13-01')).toBe(false)
    expect(isDayKey('2026-11-1')).toBe(false)
    expect(isDayKey(null)).toBe(false)
  })
})

describe('klDayKey', () => {
  it('reads the KL day of a UTC instant near midnight', () => {
    // 2026-11-13T17:00Z is 01:00 on 14 Nov in KL (+8).
    expect(klDayKey('2026-11-13T17:00:00.000Z')).toBe('2026-11-14')
    expect(klDayKey('2026-11-13T15:59:00.000Z')).toBe('2026-11-13')
  })
})

describe('day arithmetic', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(diffDays('2026-11-01', '2026-11-13')).toBe(12)
  })

  it('does not shift a day key near midnight in any browser zone', () => {
    // The whole point of the UTC stand-in: parsing 1970-01-01 must be that day.
    expect(addDays('1970-01-01', 0)).toBe('1970-01-01')
  })
})

describe('week and month helpers', () => {
  it('starts the week on Sunday', () => {
    // 13 Nov 2026 is a Friday.
    expect(weekdayOf('2026-11-13')).toBe(5)
    expect(startOfWeek('2026-11-13')).toBe('2026-11-08')
    expect(gridStart('2026-11')).toBe('2026-11-01')
  })

  it('returns a fixed six-week grid', () => {
    const grid = monthGrid('2026-11')
    expect(grid).toHaveLength(42)
    expect(grid[0]).toBe('2026-11-01')
    expect(grid[41]).toBe('2026-12-12')
  })

  it('moves months across a year boundary', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(monthTitle('2026-11')).toBe('November 2026')
  })

  it('labels a day key as text, not as a zoned instant', () => {
    expect(dayLabel('2026-11-13')).toBe('Fri 13 Nov')
    expect(shortDayLabel('2026-11-13')).toBe('13 Nov')
  })
})

describe('clampRange', () => {
  it('keeps a two-month view inside the 62-day agenda cap', () => {
    const range = clampRange('2026-11-01', '2027-01-31')
    expect(diffDays(range.from, range.to)).toBe(61)
  })

  it('leaves an in-bounds range untouched', () => {
    expect(clampRange('2026-11-01', '2026-11-30')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })

  it('swaps a reversed range', () => {
    expect(clampRange('2026-11-30', '2026-11-01')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })
})

describe('KL clock', () => {
  it('formats an instant in campus time', () => {
    expect(klClock('2026-11-13T02:30:00.000Z')).toBe('10:30')
    expect(minutesOfDay('2026-11-13T02:30:00.000Z')).toBe(630)
  })

  it('labels half-hour grid lines', () => {
    expect(clockLabel(0)).toBe('00:00')
    expect(clockLabel(570)).toBe('09:30')
  })
})
