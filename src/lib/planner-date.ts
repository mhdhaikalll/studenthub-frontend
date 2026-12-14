/**
 * Campus-day arithmetic for the planner grid.
 *
 * A planner date is a `YYYY-MM-DD` day key in Asia/Kuala_Lumpur. Parsing it with
 * `new Date('2026-11-13')` gives UTC midnight, which is 08:00 the same day in KL,
 * but parsing it with `new Date(2026, 10, 13)` gives local midnight, which is a
 * different day on a machine west of UTC. So a day key is treated as three plain
 * integers here and all arithmetic happens on a UTC clock we own, reading only
 * the UTC components back. Nothing depends on the browser's zone (00-foundation Â§8).
 */

const DAY_MS = 86_400_000
const KL_OFFSET_MS = 8 * 60 * 60 * 1000
const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

const KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isDayKey(value: unknown): value is string {
  if (typeof value !== 'string' || !KEY_RE.test(value)) return false
  const [y = 0, m = 0, d = 0] = value.split('-').map((part) => Number(part))
  return monthDayValid(y, m, d)
}

function monthDayValid(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
}

/** The KL calendar day of an instant. Uses UTC+8 arithmetic, never the local zone. */
export function klDayKey(instant: Date | string = new Date()): string {
  const date = typeof instant === 'string' ? new Date(instant) : instant
  const shifted = new Date(date.getTime() + KL_OFFSET_MS)
  return toKey(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate())
}

function toKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

interface Parts {
  year: number
  month: number
  day: number
}

function parts(key: string): Parts {
  const [year = 1970, month = 1, day = 1] = key.split('-').map((part) => Number(part))
  return { year, month, day }
}

/** A UTC-midnight Date standing in for the day, for arithmetic only. */
function utc(key: string): Date {
  const { year, month, day } = parts(key)
  return new Date(Date.UTC(year, month - 1, day))
}

export function addDays(key: string, days: number): string {
  const date = new Date(utc(key).getTime() + days * DAY_MS)
  return toKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
}

export function diffDays(from: string, to: string): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / DAY_MS)
}

/** 0 = Sunday "¦ 6 = Saturday, matching the backend's `weekday` convention. */
export function weekdayOf(key: string): number {
  return utc(key).getUTCDay()
}

/** Sunday of the week containing the day. */
export function startOfWeek(key: string): string {
  return addDays(key, -weekdayOf(key))
}

export function monthKeyOf(key: string): string {
  return key.slice(0, 7)
}

export function addMonths(monthKey: string, months: number): string {
  const [year = 1970, month = 1] = monthKey.split('-').map((part) => Number(part))
  const zero = year * 12 + (month - 1) + months
  const nextYear = Math.floor(zero / 12)
  const nextMonth = (zero % 12) + 1
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`
}

export function daysInMonth(monthKey: string): number {
  const [year = 1970, month = 1] = monthKey.split('-').map((part) => Number(part))
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** The month grid's first day: the Sunday on or before the 1st. */
export function gridStart(monthKey: string): string {
  return startOfWeek(`${monthKey}-01`)
}

/**
 * The six-week grid a month view shows (42 cells). A fixed height keeps the
 * frame from jumping between five- and six-week months.
 */
export function monthGrid(monthKey: string): string[] {
  const first = gridStart(monthKey)
  return Array.from({ length: 42 }, (_, index) => addDays(first, index))
}

export function weekDays(startKey: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(startKey, index))
}

export function weekdayLabel(key: string, length: 'short' | 'narrow' = 'short'): string {
  const label = WEEKDAY_LABELS[weekdayOf(key)] ?? 'Sun'
  return length === 'narrow' ? label.slice(0, 1) : label
}

export function monthName(monthKey: string): string {
  const [, month = 1] = monthKey.split('-').map((part) => Number(part))
  return MONTH_LABELS[month - 1] ?? ''
}

export function monthTitle(monthKey: string): string {
  return `${monthName(monthKey)} ${monthKey.slice(0, 4)}`
}

export function dayNumber(key: string): string {
  return String(parts(key).day)
}

/** "Mon 13 Nov" - a day key formatted as a string, never through a locale zone. */
export function dayLabel(key: string): string {
  const { day } = parts(key)
  const [, month = 1] = key.split('-').map((part) => Number(part))
  return `${WEEKDAY_LABELS[weekdayOf(key)] ?? 'Sun'} ${day} ${(MONTH_LABELS[month - 1] ?? '').slice(0, 3)}`
}

/** "13 Nov" - for compact rails and cell text. */
export function shortDayLabel(key: string): string {
  const [, month = 1, day = 1] = key.split('-').map((part) => Number(part))
  return `${day} ${(MONTH_LABELS[month - 1] ?? '').slice(0, 3)}`
}

/** "November 2026" for a day key, used by the agenda's month rules. */
export function dayMonthTitle(key: string): string {
  return `${monthName(monthKeyOf(key))} ${key.slice(0, 4)}`
}

/**
 * The week's agenda in one request is capped at 62 days, which every calendar
 * view fits, but a caller-supplied range may not. Both ends move together so
 * the range never exceeds the cap.
 */
export function clampRange(from: string, to: string, maxDays = 62): { from: string; to: string } {
  const span = diffDays(from, to)
  if (span < 0) return { from: to, to: from }
  if (span + 1 <= maxDays) return { from, to }
  return { from, to: addDays(from, maxDays - 1) }
}

/** Minutes from midnight, KL. */
export function minutesOfDay(instant: Date | string): number {
  const date = typeof instant === 'string' ? new Date(instant) : instant
  const shifted = new Date(date.getTime() + KL_OFFSET_MS)
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes()
}

/** "14:30" in KL. */
export function klClock(instant: Date | string): string {
  const date = typeof instant === 'string' ? new Date(instant) : instant
  const shifted = new Date(date.getTime() + KL_OFFSET_MS)
  const hh = String(shifted.getUTCHours()).padStart(2, '0')
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

/** A clock label on a half-hour grid: 0 -> "00:00", 570 -> "09:30". */
export function clockLabel(minutes: number): string {
  const hh = String(Math.floor(minutes / 60) % 24).padStart(2, '0')
  const mm = String(minutes % 60).padStart(2, '0')
  return `${hh}:${mm}`
}
