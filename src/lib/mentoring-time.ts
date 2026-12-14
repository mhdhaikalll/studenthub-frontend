/**
 * 05-mentoring.md §0 — three kinds of value coexist in this module and must
 * never be confused:
 *
 * - `scheduledAt` is a UTC instant → parsed and formatted in Asia/Kuala_Lumpur.
 * - Slot times are wall-clock `HH:mm` plus `weekday` (0 = Sunday) → printed
 *   literally, and a weekday label comes from `WEEKDAYS`, never `Date#getDay`
 *   on the viewer's machine.
 * - Availability windows carry a `YYYY-MM-DD` day key → formatted from the
 *   string, never re-parsed into a Date.
 */
export const CAMPUS_ZONE = 'Asia/Kuala_Lumpur'
export const CAMPUS_OFFSET = '+08:00'

const instantFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: CAMPUS_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const dayFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: CAMPUS_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: CAMPUS_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const DAY_MS = 24 * 60 * 60 * 1000

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Mon 9 Nov, 20:00" — campus time, always. */
export function formatCampusInstant(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  return instantFmt.format(date).replace(',', '')
}

/** "Mon 9 Nov" — campus calendar day of an instant. */
export function formatCampusDay(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  return dayFmt.format(date).replace(',', '')
}

/** "20:00" — campus clock of an instant. */
export function formatCampusClock(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  return timeFmt.format(date)
}

/** `YYYY-MM-DD` day key for an instant, read in campus time. */
export function campusDayKey(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  // en-CA renders as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CAMPUS_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

/** "Wed 12 Nov" from a `YYYY-MM-DD` day key. The string is never re-parsed. */
export function formatDayKey(key: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) return key
  // 0 = Sunday for a civil date; Date.UTC is exact for a calendar day.
  const weekday = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay()
  const label = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday]
  return `${label} ${Number(match[3])} ${MONTHS[Number(match[2]) - 1]}`
}

/** Today's day key in campus time. */
export function todayDayKey(now = new Date()): string {
  return campusDayKey(now)
}

export function addDaysToKey(key: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) return key
  const base = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  const shifted = new Date(base + days * DAY_MS)
  const y = shifted.getUTCFullYear()
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const d = String(shifted.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function daysBetweenKeys(from: string, to: string): number {
  const parse = (key: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
    if (!match) return Number.NaN
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  }
  return Math.round((parse(to) - parse(from)) / DAY_MS)
}

/** `HH:mm` as minutes past midnight. */
export function minutesOf(time: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(time)
  if (!match) return Number.NaN
  return Number(match[1]) * 60 + Number(match[2])
}

/** "20:00 – 22:00" from two wall-clock strings. */
export function formatWindow(start: string, end: string): string {
  return `${start} – ${end}`
}

/** "1 h 30 min" / "45 min". Durations are minutes from the server. */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '—'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} min`
  if (!rest) return `${hours} h`
  return `${hours} h ${rest} min`
}

/**
 * A `datetime-local` value ("2026-11-13T10:00") read as campus wall-clock, sent
 * as an ISO instant with the campus offset — never a naive local string.
 */
export function wallClockToInstant(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(value.trim())
  if (!match) return null
  return `${match[1]}T${match[2]}:${match[3] ?? '00'}${CAMPUS_OFFSET}`
}

/** An instant rendered into a `datetime-local` value in campus time. */
export function instantToWallClock(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAMPUS_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  const hour = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`
}

/** True when the instant is less than 24 h away — used for the "expiring" hint. */
export function within24Hours(value: string | Date, now = Date.now()): boolean {
  const time = (typeof value === 'string' ? new Date(value) : value).getTime()
  if (Number.isNaN(time)) return false
  const delta = time - now
  return delta > 0 && delta <= DAY_MS
}

export function weekdayLabel(weekday: number): string {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday] ?? '—'
}
