import type { ChipTone } from '@/components/admin/chip-tone'
import type {
  ContainerSnapshot,
  Probe,
  SystemHealth,
  SystemInfo,
  SystemInfra,
  SystemLevel,
} from '@/lib/admin-api'

/**
 * Formatting and grouping for the System page, kept pure so every figure it
 * renders is testable. Thresholds are the server's: alerts arrive already
 * judged, and only meter colours are decided here.
 */

const EMPTY = '—'

/** Bytes with one unit step: 512 MB, 1.8 GB, 1.2 TB. */
export function bytes(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) return EMPTY
  const gb = value / 1024 ** 3
  if (gb >= 1024) return `${(gb / 1024).toFixed(1)} TB`
  if (gb >= 1) return `${gb.toFixed(1)} GB`
  return `${Math.round(value / 1024 ** 2)} MB`
}

/** A 0..1 ratio as a whole percent; one decimal below 10% so small shares stay visible. */
export function ratio(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY
  const pct = value * 100
  if (pct > 0 && pct < 10) return `${pct.toFixed(1)}%`
  return `${Math.round(pct)}%`
}

/** Seconds read as the unit a person would say: 84 ms, 1.24 s. */
export function duration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return EMPTY
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`
  return `${seconds.toFixed(2)} s`
}

/** Probe latency: one decimal under 10 ms, whole numbers above, seconds past 1 000. */
export function latency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return EMPTY
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)} s`
  if (ms < 10) return `${ms.toFixed(1)} ms`
  return `${Math.round(ms)} ms`
}

/** A fixed-precision rate that never shows a misleading 0.00 for a tiny value. */
export function rate(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return EMPTY
  if (value > 0 && value < 10 ** -digits) return `<${(10 ** -digits).toFixed(digits)}`
  return value.toFixed(digits)
}

/** `2026-12-14T06:00:00Z` read against `now`: just now, 5 min ago, 3 h ago, 2 d ago. */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return EMPTY
  const then = Date.parse(iso)
  if (!Number.isFinite(then)) return EMPTY
  const seconds = Math.max(0, Math.round((now - then) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours} h ago`
  return `${Math.floor(hours / 24)} d ago`
}

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/** Absolute time in the campus zone, for the line beside a relative one. */
export function stamp(iso: string | null | undefined): string {
  if (!iso) return EMPTY
  const at = Date.parse(iso)
  return Number.isFinite(at) ? clock.format(new Date(at)) : EMPTY
}

/** Usage meter colour: the server alerts at 85% and 95%, so the bar changes at the same marks. */
export function meterTone(value: number | null | undefined): 'accent' | 'warn' | 'signal' {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'accent'
  if (value >= 0.95) return 'signal'
  if (value >= 0.85) return 'warn'
  return 'accent'
}

export interface ToneView {
  tone: ChipTone
  label: string
}

const LEVELS: Record<SystemLevel, ToneView> = {
  operational: { tone: 'success', label: 'Operational' },
  degraded: { tone: 'waiting', label: 'Degraded' },
  outage: { tone: 'danger', label: 'Outage' },
}

export function levelView(level: SystemLevel | null | undefined): ToneView {
  return level ? LEVELS[level] : { tone: 'neutral', label: 'Checking' }
}

export function probeView(probe: Pick<Probe, 'status'>): ToneView {
  switch (probe.status) {
    case 'up':
      return { tone: 'success', label: 'Responding' }
    case 'slow':
      return { tone: 'waiting', label: 'Slow' }
    case 'down':
      return { tone: 'danger', label: 'Not responding' }
    default:
      return { tone: 'neutral', label: 'Not configured' }
  }
}

export function containerView(c: Pick<ContainerSnapshot, 'state' | 'optional'>): ToneView {
  if (c.state === 'running') return { tone: 'success', label: 'Running' }
  if (c.state === 'restarting') return { tone: 'danger', label: 'Restarting' }
  return c.optional ? { tone: 'neutral', label: 'Not started' } : { tone: 'danger', label: 'Not running' }
}

/** Why a Prometheus-backed panel is empty, and what to do about it, in two lines. */
export function unavailableCopy(reason: string | null | undefined): { title: string; hint: string } {
  switch (reason) {
    case 'not-configured':
      return {
        title: 'Prometheus is not configured',
        hint: 'Set PROMETHEUS_URL on the backend to read host and container metrics.',
      }
    case 'unreachable':
      return {
        title: 'Prometheus is not reachable',
        hint: 'On the Pi, start it with COMPOSE_PROFILES=monitoring, then refresh.',
      }
    case 'query-failed':
      return { title: 'Prometheus answered with an error', hint: 'Check the prometheus container log.' }
    case 'the backend metrics port is not scraped':
      return {
        title: 'API traffic is not collected yet',
        hint: 'Rebuild the backend image and make sure monitoring/prometheus.yml has the backend job.',
      }
    case 'no data yet':
      return { title: 'No samples yet', hint: 'Prometheus has not scraped this yet. It fills in within a minute.' }
    default:
      return { title: reason ? sentence(reason) : 'Not available', hint: 'Check the monitoring containers.' }
  }
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export type Severity = 'critical' | 'warning'

export interface AttentionItem {
  severity: Severity
  source: 'Dependencies' | 'Host' | 'Containers' | 'Traffic' | 'Collectors' | 'Backups' | 'Migrations'
  message: string
}

const SOURCES: Record<string, AttentionItem['source']> = {
  host: 'Host',
  containers: 'Containers',
  traffic: 'Traffic',
  targets: 'Collectors',
}

function probeMessage(probe: Probe): string | null {
  if (probe.status === 'down') {
    if (probe.key === 'chat' && probe.detail && probe.detail !== 'NotReady') {
      return `${probe.label} is not ready: ${probe.detail}.`
    }
    return `${probe.label} is not responding${probe.detail ? ` (${probe.detail})` : ''}.`
  }
  if (probe.status === 'slow') {
    return `${probe.label} is slow: ${latency(probe.latencyMs)}, slow above ${latency(probe.slowAfterMs)}.`
  }
  return null
}

/**
 * Everything that needs an administrator, from all three reads, critical first.
 * A missing read contributes nothing: an absent panel explains itself in place.
 */
export function attention(
  health: SystemHealth | null,
  infra: SystemInfra | null,
  info: SystemInfo | null,
): AttentionItem[] {
  const items: AttentionItem[] = []

  for (const probe of health?.probes ?? []) {
    const message = probeMessage(probe)
    if (message) {
      items.push({ severity: probe.status === 'down' ? 'critical' : 'warning', source: 'Dependencies', message })
    }
  }

  for (const alert of infra?.alerts ?? []) {
    items.push({ severity: alert.severity, source: SOURCES[alert.source] ?? 'Host', message: alert.message })
  }

  const backup = info?.backup
  if (backup?.configured) {
    if (backup.lastResult === 'failed') {
      items.push({
        severity: 'critical',
        source: 'Backups',
        message: `The last backup failed${backup.failedStep ? ` at the ${backup.failedStep} step` : ''}.`,
      })
    }
    if (backup.stale) {
      items.push({
        severity: 'critical',
        source: 'Backups',
        message:
          backup.ageHours === null
            ? 'No backup has succeeded yet.'
            : `The last good backup is ${Math.floor(backup.ageHours)} h old; the limit is ${backup.maxAgeHours} h.`,
      })
    }
  }

  const migrations = info?.migrations
  if (migrations?.available) {
    for (const name of migrations.failed) {
      items.push({
        severity: 'critical',
        source: 'Migrations',
        message: `Migration ${name} did not finish. The next deploy will refuse to migrate.`,
      })
    }
    const pending = migrations.pending?.length ?? 0
    if (pending > 0) {
      items.push({
        severity: 'warning',
        source: 'Migrations',
        message: `${pending} ${pending === 1 ? 'migration ships' : 'migrations ship'} in this build but ${pending === 1 ? 'is' : 'are'} not applied.`,
      })
    }
  }

  const order: Record<Severity, number> = { critical: 0, warning: 1 }
  return items.sort((a, b) => order[a.severity] - order[b.severity])
}

/** The commit as people quote it, keeping `-dirty` (built from uncommitted changes). */
export function shortSha(sha: string | null | undefined): string {
  if (!sha || sha === 'unknown') return 'Unknown'
  return sha.slice(0, 7) + (sha.endsWith('-dirty') ? '-dirty' : '')
}

/** One label and value pair on a fact card (backups, build, migrations). */
export interface Fact {
  label: string
  value: string
  /** The full value or an absolute time, shown on hover beside the short one. */
  title?: string
  mono?: boolean
  tone?: 'signal' | 'warn'
}
