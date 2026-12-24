import { describe, expect, it } from 'vitest'
import {
  eventLoopTone,
  fileSize,
  memory,
  millis,
  percent,
  probeSentence,
  probeState,
  queueAttention,
  queueRows,
  reasonLabel,
  targetLabel,
  uptime,
  uptimeParts,
} from '@/lib/admin-format'

describe('uptime', () => {
  it('states the two largest units that matter', () => {
    expect(uptime(9)).toBe('9s')
    expect(uptime(125)).toBe('2m 5s')
    expect(uptime(3_672)).toBe('1h 1m')
    expect(uptime(90_000)).toBe('1d 1h')
  })

  it('never renders a negative duration', () => {
    expect(uptime(-5)).toBe('0s')
  })

  it('splits into a stat value and its unit', () => {
    expect(uptimeParts(90_000)).toEqual({ value: '1', unit: 'day' })
    expect(uptimeParts(7_200)).toEqual({ value: '2', unit: 'hours' })
    expect(uptimeParts(61)).toEqual({ value: '1', unit: 'minute' })
    expect(uptimeParts(1)).toEqual({ value: '1', unit: 'second' })
  })
})

describe('memory and rates', () => {
  it('steps to gigabytes past 1024 MB', () => {
    expect(memory(180)).toBe('180 MB')
    expect(memory(1_843)).toBe('1.8 GB')
    expect(memory(Number.NaN)).toBe('—')
  })

  it('keeps a decimal for small percentages only', () => {
    expect(percent(3.42)).toBe('3.4%')
    expect(percent(42.6)).toBe('43%')
    expect(percent(Number.NaN)).toBe('—')
  })

  it('keeps a decimal for sub-10ms lag', () => {
    expect(millis(1.24)).toBe('1.2 ms')
    expect(millis(132.6)).toBe('133 ms')
  })
})

describe('probeState', () => {
  it('reads the three documented words', () => {
    expect(probeState('up')).toBe('up')
    expect(probeState('not-configured')).toBe('not-configured')
    expect(probeState('TimeoutError')).toBe('down')
    expect(probeState(null)).toBe('down')
  })

  it('states each in a sentence', () => {
    expect(probeSentence('up')).toBe('Responding')
    expect(probeSentence('not-configured')).toBe('Not configured')
    expect(probeSentence('Error')).toBe('Not responding')
  })
})

describe('thresholds', () => {
  it('flags a saturated event loop at 100ms', () => {
    expect(eventLoopTone(2)).toBe('ok')
    expect(eventLoopTone(50)).toBe('warn')
    expect(eventLoopTone(100)).toBe('bad')
  })

  it('treats any failed job as attention', () => {
    expect(queueAttention(null)).toBe(false)
    expect(queueAttention({ failed: 0 })).toBe(false)
    expect(queueAttention({ failed: 2 })).toBe(true)
  })

  it('orders the queue counters waiting first', () => {
    expect(queueRows({ active: 1 }).map((row) => row.key)).toEqual([
      'waiting',
      'active',
      'delayed',
      'failed',
      'completed',
    ])
    expect(queueRows({})[0]!.value).toBe(0)
  })
})

describe('labels', () => {
  it('turns enum words into sentences', () => {
    expect(reasonLabel('INAPPROPRIATE_CONTENT')).toBe('Inappropriate content')
    expect(reasonLabel('NO_SHOW')).toBe('No show')
    expect(targetLabel('MENTORING')).toBe('Mentoring')
    expect(reasonLabel('')).toBe('—')
  })
})

describe('fileSize', () => {
  it('keeps small files legible instead of rounding them to zero', () => {
    expect(fileSize(812)).toBe('812 B')
    expect(fileSize(240 * 1024)).toBe('240 KB')
    expect(fileSize(3.4 * 1024 * 1024)).toBe('3.4 MB')
    expect(fileSize(25 * 1024 * 1024)).toBe('25 MB')
    expect(fileSize(-1)).toBe('—')
  })
})
