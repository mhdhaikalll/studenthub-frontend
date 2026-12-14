import { describe, expect, it } from 'vitest'
import type { Probe, SystemHealth, SystemInfo, SystemInfra } from '@/lib/admin-api'
import {
  ago,
  attention,
  bytes,
  containerView,
  duration,
  latency,
  levelView,
  meterTone,
  probeView,
  rate,
  ratio,
  shortSha,
  unavailableCopy,
} from '@/lib/system-format'

function probe(overrides: Partial<Probe>): Probe {
  return {
    key: 'database',
    label: 'Database',
    role: 'Primary datastore',
    tier: 'critical',
    status: 'up',
    detail: null,
    latencyMs: 2,
    slowAfterMs: 250,
    timeoutMs: 2000,
    note: null,
    ...overrides,
  }
}

function health(probes: Probe[]): SystemHealth {
  return {
    status: 'ok',
    level: 'operational',
    probes,
    checks: { database: 'up', redis: 'up', storage: 'up' },
    uptimeSeconds: 1,
    nodeVersion: 'v22',
    memory: { rssMb: 1, heapUsedMb: 1 },
    timezone: 'UTC',
  }
}

function info(overrides: { backup?: Partial<SystemInfo['backup']>; migrations?: Partial<SystemInfo['migrations']> }): SystemInfo {
  return {
    build: { version: '1', gitSha: 'abc', buildTime: null, imageTag: 'local', nodeVersion: 'v22', startedAt: '' },
    migrations: { available: true, latest: 'm1', latestAppliedAt: null, applied: 1, failed: [], pending: [], ...overrides.migrations },
    backup: {
      configured: true,
      lastRunAt: null,
      lastResult: 'ok',
      failedStep: null,
      lastSuccessAt: null,
      sizeBytes: null,
      durationSeconds: null,
      ageHours: 2,
      maxAgeHours: 13,
      stale: false,
      ...overrides.backup,
    },
  }
}

describe('number formats', () => {
  it('formats bytes with one unit step', () => {
    expect(bytes(512 * 1024 ** 2)).toBe('512 MB')
    expect(bytes(1.84 * 1024 ** 3)).toBe('1.8 GB')
    expect(bytes(null)).toBe('—')
  })

  it('formats ratios, keeping small shares visible', () => {
    expect(ratio(0.873)).toBe('87%')
    expect(ratio(0.002)).toBe('0.2%')
    expect(ratio(0)).toBe('0%')
    expect(ratio(null)).toBe('—')
  })

  it('formats durations and latencies in the unit people say', () => {
    expect(duration(0.084)).toBe('84 ms')
    expect(duration(1.236)).toBe('1.24 s')
    expect(latency(3.24)).toBe('3.2 ms')
    expect(latency(412)).toBe('412 ms')
    expect(latency(1400)).toBe('1.4 s')
    expect(latency(null)).toBe('—')
  })

  it('never shows a tiny rate as zero', () => {
    expect(rate(0.01)).toBe('<0.1')
    expect(rate(0)).toBe('0.0')
    expect(rate(3.21, 2)).toBe('3.21')
  })

  it('reads time as relative age', () => {
    const now = Date.parse('2026-12-14T12:00:00Z')
    expect(ago('2026-12-14T11:59:30Z', now)).toBe('just now')
    expect(ago('2026-12-14T11:55:00Z', now)).toBe('5 min ago')
    expect(ago('2026-12-14T06:00:00Z', now)).toBe('6 h ago')
    expect(ago('2026-12-10T12:00:00Z', now)).toBe('4 d ago')
    expect(ago(null, now)).toBe('—')
  })

  it('colours meters at the server alert marks', () => {
    expect(meterTone(0.5)).toBe('accent')
    expect(meterTone(0.85)).toBe('warn')
    expect(meterTone(0.97)).toBe('signal')
  })

  it('shortens a commit and names an unknown one', () => {
    expect(shortSha('0305d13abcdef')).toBe('0305d13')
    expect(shortSha('0305d13-dirty')).toBe('0305d13-dirty')
    expect(shortSha('unknown')).toBe('Unknown')
  })
})

describe('tone views', () => {
  it('maps levels, probes and containers to chips', () => {
    expect(levelView('outage')).toEqual({ tone: 'danger', label: 'Outage' })
    expect(levelView(null).tone).toBe('neutral')
    expect(probeView({ status: 'slow' }).tone).toBe('waiting')
    expect(probeView({ status: 'not-configured' }).tone).toBe('neutral')
    expect(containerView({ state: 'missing', optional: true })).toEqual({ tone: 'neutral', label: 'Not started' })
    expect(containerView({ state: 'missing', optional: false }).tone).toBe('danger')
  })

  it('explains an unavailable panel with a next step', () => {
    expect(unavailableCopy('unreachable').hint).toMatch(/COMPOSE_PROFILES=monitoring/)
    expect(unavailableCopy('node-exporter is not scraped').title).toBe('Node-exporter is not scraped')
  })
})

describe('attention', () => {
  it('is empty when everything is well', () => {
    expect(attention(health([probe({})]), null, info({}))).toEqual([])
  })

  it('collects probes, infra alerts, backups and migrations, critical first', () => {
    const infra = {
      alerts: [{ severity: 'warning', source: 'host', message: 'Disk / is 87% full (8.1 GB free).' }],
    } as SystemInfra
    const items = attention(
      health([
        probe({ key: 'storage', label: 'Storage', status: 'slow', latencyMs: 1400, slowAfterMs: 1000 }),
        probe({ key: 'chat', label: 'Assistant', tier: 'important', status: 'down', detail: 'vectors, embeddings' }),
      ]),
      infra,
      info({ backup: { lastResult: 'failed', failedStep: 'vectors', stale: true, ageHours: 15.4 }, migrations: { pending: ['m2'] } }),
    )

    expect(items.map((i) => `${i.severity} ${i.source}: ${i.message}`)).toEqual([
      'critical Dependencies: Assistant is not ready: vectors, embeddings.',
      'critical Backups: The last backup failed at the vectors step.',
      'critical Backups: The last good backup is 15 h old; the limit is 13 h.',
      'warning Dependencies: Storage is slow: 1.4 s, slow above 1.0 s.',
      'warning Host: Disk / is 87% full (8.1 GB free).',
      'warning Migrations: 1 migration ships in this build but is not applied.',
    ])
  })

  it('says when no backup ever succeeded, and ignores an unconfigured one', () => {
    expect(attention(null, null, info({ backup: { stale: true, ageHours: null } }))[0]!.message).toBe(
      'No backup has succeeded yet.',
    )
    expect(attention(null, null, info({ backup: { configured: false, stale: false } }))).toEqual([])
  })

  it('names the error of a dependency that is down', () => {
    const [item] = attention(health([probe({ status: 'down', detail: 'TimeoutError' })]), null, null)
    expect(item).toEqual({ severity: 'critical', source: 'Dependencies', message: 'Database is not responding (TimeoutError).' })
  })
})
