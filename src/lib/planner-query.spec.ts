import { describe, expect, it } from 'vitest'
import { isDayKey } from '@/lib/planner-date'
import {
  buildTaskQuery,
  hasTaskFilters,
  readTaskQuery,
  resolveFilters,
  taskQueryLabel,
  toggleStatus,
  type TaskQueryState,
} from '@/lib/planner-query'

const read = (raw: Record<string, string>) => readTaskQuery(raw, isDayKey)

describe('readTaskQuery', () => {
  it('defaults to every status, sort by deadline, page one', () => {
    const state = read({})
    expect(state).toEqual({ status: [], priority: null, overdue: false, from: '', to: '', sort: 'dueDate', page: 1 })
  })

  it('parses the status CSV and preserves the documented order', () => {
    expect(read({ status: 'COMPLETED,TODO' }).status).toEqual(['TODO', 'COMPLETED'])
  })

  it('drops a status value the endpoint does not accept', () => {
    expect(read({ status: 'TODO,BLOCKED' }).status).toEqual(['TODO'])
  })

  it('drops a day key that would be a 400', () => {
    const state = read({ from: '2026-02-30', to: '2026-11-13' })
    expect(state.from).toBe('')
    expect(state.to).toBe('2026-11-13')
  })

  it('drops an unknown sort back to the default instead of forwarding it', () => {
    expect(read({ sort: 'foo' }).sort).toBe('dueDate')
    expect(read({ sort: 'priority' }).sort).toBe('priority')
  })
})

describe('overdue composes with status', () => {
  it('removes COMPLETED from a status list when overdue is on', () => {
    const state = read({ status: 'COMPLETED,IN_PROGRESS', overdue: 'true' })
    expect(state.status).toEqual(['IN_PROGRESS'])
    expect(state.overdue).toBe(true)
  })

  it('clears a contradictory completed status instead of asking for nothing', () => {
    expect(resolveFilters({ status: ['COMPLETED'], overdue: true })).toEqual({ status: [], overdue: true })
  })

  it('leaves a legal pair untouched', () => {
    expect(resolveFilters({ status: ['TODO'], overdue: true })).toEqual({ status: ['TODO'], overdue: true })
  })
})

describe('buildTaskQuery', () => {
  const base: TaskQueryState = { status: [], priority: null, overdue: false, from: '', to: '', sort: 'dueDate', page: 1 }

  it('always writes sort so the visible tab matches the order', () => {
    expect(buildTaskQuery(base)).toEqual({ sort: 'dueDate' })
  })

  it('joins statuses with a comma, never repeated keys', () => {
    const query = buildTaskQuery({ ...base, status: ['TODO', 'IN_PROGRESS'] })
    expect(query.status).toBe('TODO,IN_PROGRESS')
  })

  it('writes overdue as the literal true and omits a page of one', () => {
    const query = buildTaskQuery({ ...base, overdue: true, page: 1 })
    expect(query.overdue).toBe('true')
    expect(query.page).toBeUndefined()
  })

  it('round-trips through the reader', () => {
    const state: TaskQueryState = { status: ['TODO'], priority: 'HIGH', overdue: false, from: '2026-11-01', to: '2026-11-30', sort: 'priority', page: 3 }
    expect(read(buildTaskQuery(state))).toEqual(state)
  })
})

describe('filter helpers', () => {
  const base: TaskQueryState = { status: [], priority: null, overdue: false, from: '', to: '', sort: 'dueDate', page: 1 }

  it('toggles a status in place', () => {
    expect(toggleStatus(['TODO'], 'IN_PROGRESS')).toEqual(['TODO', 'IN_PROGRESS'])
    expect(toggleStatus(['TODO', 'IN_PROGRESS'], 'TODO')).toEqual(['IN_PROGRESS'])
  })

  it('knows when nothing is filtered', () => {
    expect(hasTaskFilters(base)).toBe(false)
    expect(hasTaskFilters({ ...base, overdue: true })).toBe(true)
    expect(taskQueryLabel(base)).toBe('All tasks')
    expect(taskQueryLabel({ ...base, overdue: true })).toBe('Overdue')
  })
})
