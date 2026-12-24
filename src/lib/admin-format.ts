/**
 * Formatting the admin console needs, kept pure so the numbers it renders are
 * testable. Nothing here decides a rule: tone is mapping, never judgement.
 */

/** `3672` → `1h 1m`. Uptime is stated in the two largest units that matter. */
export function uptime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const days = Math.floor(safe / 86_400)
  const hours = Math.floor((safe % 86_400) / 3_600)
  const minutes = Math.floor((safe % 3_600) / 60)
  const secs = safe % 60

  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${secs}s`
  return `${secs}s`
}

/** The same number as a clock-length split, for a stat that never wraps. */
export function uptimeParts(seconds: number): { value: string; unit: string } {
  const safe = Math.max(0, Math.floor(seconds))
  const days = Math.floor(safe / 86_400)
  const hours = Math.floor((safe % 86_400) / 3_600)
  const minutes = Math.floor((safe % 3_600) / 60)
  if (days > 0) return { value: String(days), unit: days === 1 ? 'day' : 'days' }
  if (hours > 0) return { value: String(hours), unit: hours === 1 ? 'hour' : 'hours' }
  if (minutes > 0) return { value: String(minutes), unit: minutes === 1 ? 'minute' : 'minutes' }
  return { value: String(safe), unit: safe === 1 ? 'second' : 'seconds' }
}

/** Megabytes with a unit step, so 1 800 MB reads as 1.8 GB. */
export function memory(mb: number): string {
  if (!Number.isFinite(mb) || mb < 0) return '—'
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`
  return `${Math.round(mb)} MB`
}

/** Percent with one decimal below 10 so small values stay distinguishable. */
export function percent(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return `${value < 10 ? value.toFixed(1) : Math.round(value)}%`
}

/** Milliseconds: sub-millisecond values keep one decimal; saturated values round. */
export function millis(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (value < 10) return `${value.toFixed(1)} ms`
  return `${Math.round(value)} ms`
}

export type ProbeState = 'up' | 'down' | 'not-configured'

/**
 * The probe vocabulary from 13-admin.md §Page 1: `up`, any error name, or the
 * literal `not-configured`. Redis and storage failures are reported but do not
 * degrade the whole system, so the state is read per dependency, not globally.
 */
export function probeState(raw: string | null | undefined): ProbeState {
  if (!raw) return 'down'
  if (raw === 'up') return 'up'
  if (raw === 'not-configured') return 'not-configured'
  return 'down'
}

/** The event loop is saturated around 100ms (SystemMetricsDto description). */
export function eventLoopTone(ms: number): 'ok' | 'warn' | 'bad' {
  if (!Number.isFinite(ms)) return 'ok'
  if (ms >= 100) return 'bad'
  if (ms >= 50) return 'warn'
  return 'ok'
}

/** `failed > 0` is the signal the mentoring scheduler is broken (§Page 1). */
export function queueAttention(counts: { failed?: number } | null): boolean {
  return Boolean(counts && (counts.failed ?? 0) > 0)
}

/** Every queue counter in one stable reading order. */
export function queueRows(counts: { waiting?: number; active?: number; delayed?: number; failed?: number; completed?: number }) {
  return [
    { key: 'waiting', label: 'Waiting', value: counts.waiting ?? 0 },
    { key: 'active', label: 'Active', value: counts.active ?? 0 },
    { key: 'delayed', label: 'Delayed', value: counts.delayed ?? 0 },
    { key: 'failed', label: 'Failed', value: counts.failed ?? 0 },
    { key: 'completed', label: 'Completed', value: counts.completed ?? 0 },
  ] as const
}

/** A reason enum read as a sentence: `INAPPROPRIATE_CONTENT` → `Inappropriate content`. */
export function reasonLabel(reason: string): string {
  const words = reason.toLowerCase().split('_').filter(Boolean)
  if (!words.length) return '—'
  return [words[0]!.charAt(0).toUpperCase() + words[0]!.slice(1), ...words.slice(1)].join(' ')
}

/** `MENTORING` → `Mentoring`; `DISCUSSION` → `Discussion`. */
export function targetLabel(target: string): string {
  return reasonLabel(target)
}

/**
 * When the dependency changed: the quickest true statement of what is wrong.
 * A sentence, never a colour alone.
 */
export function probeSentence(raw: string | null | undefined): string {
  const state = probeState(raw)
  if (state === 'up') return 'Responding'
  if (state === 'not-configured') return 'Not configured'
  return 'Not responding'
}

/** An uploaded file's size: `812 B`, `240 KB`, `3.4 MB`. Small files stay legible. */
export function fileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${Math.round(kb)} KB`
  const mb = kb / 1024
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}
