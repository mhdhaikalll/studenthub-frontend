import { describe, expect, it } from 'vitest'
import { briefHeadline, dueWord, matchedTag, reasonFor, windowNote } from './home-brief'
import type { PlannerTask } from './planner-api'

function task(overrides: Partial<PlannerTask> = {}): PlannerTask {
  return {
    id: 't1',
    sourceType: 'TASK',
    sourceId: null,
    title: 'CSC584 proposal draft',
    description: null,
    dueDate: '2026-11-10',
    priority: 'HIGH',
    status: 'TODO',
    completedAt: null,
    daysUntilDue: 1,
    isOverdue: false,
    editable: true,
    link: null,
    ...overrides,
  }
}

describe('matchedTag', () => {
  it('keeps the item order, which is centrality order', () => {
    expect(matchedTag(['databases', 'machine-learning'], ['#machine-learning'])).toBe('machine-learning')
  })

  it('normalises the # on the student side only', () => {
    expect(matchedTag(['databases'], ['#databases'])).toBe('databases')
  })

  it('returns null when nothing overlaps', () => {
    expect(matchedTag(['statistics'], ['#databases'])).toBeNull()
  })

  it('returns null without interests', () => {
    expect(matchedTag(['databases'], [])).toBeNull()
  })
})

describe('reasonFor', () => {
  it('says nothing when the server did not rank', () => {
    expect(reasonFor(['databases'], ['#databases'], false)).toBeNull()
  })

  it('names the matching interest when the card carries it', () => {
    expect(reasonFor(['cs230', 'databases'], ['#machine-learning', '#databases'], true)).toBe(
      'Matches your #databases interest',
    )
  })

  it('falls back to the first interest and never invents a score', () => {
    const reason = reasonFor(['statistics'], ['#machine-learning', '#databases'], true)
    expect(reason).toBe('Ranked by your interest in #machine-learning and recent activity')
    expect(reason).not.toMatch(/%/)
  })

  it('says nothing without interests', () => {
    expect(reasonFor(['databases'], [], true)).toBeNull()
  })

  it('breaks a repeated reason instead of printing it twice', () => {
    const first = reasonFor(['machine-learning'], ['#machine-learning'], true)
    const second = reasonFor(['machine-learning', 'databases'], ['#machine-learning'], true, first)
    expect(first).toBe('Matches your #machine-learning interest')
    expect(second).toBe('Ranked by your interest in #machine-learning and recent activity')
  })
})

describe('dueWord', () => {
  it('renders the server number, never the clock', () => {
    expect(dueWord(task({ daysUntilDue: 0 }))).toBe('Due today')
    expect(dueWord(task({ daysUntilDue: 1 }))).toBe('Due tomorrow')
    expect(dueWord(task({ daysUntilDue: 4 }))).toBe('Due in 4 days')
  })

  it('states overdue in the past tense', () => {
    expect(dueWord(task({ daysUntilDue: -1, isOverdue: true }))).toBe('1 day overdue')
    expect(dueWord(task({ daysUntilDue: -3, isOverdue: true }))).toBe('3 days overdue')
  })

  it('closes a completed task', () => {
    expect(dueWord(task({ status: 'COMPLETED' }))).toBe('Done')
  })

  it('handles an undated task', () => {
    expect(dueWord(task({ dueDate: null, daysUntilDue: null }))).toBe('No date')
  })
})

describe('briefHeadline', () => {
  it('names the nearest fixed point and the overdue count', () => {
    expect(
      briefHeadline({ openTasks: 3, overdueTasks: 1, nextTask: task(), pendingIncoming: 1 }),
    ).toBe('CSC584 proposal draft — due tomorrow, and 1 task is overdue.')
  })

  it('leads with an overdue task past tense', () => {
    expect(
      briefHeadline({
        openTasks: 1,
        overdueTasks: 1,
        nextTask: task({ isOverdue: true, daysUntilDue: -2 }),
        pendingIncoming: 0,
      }),
    ).toBe('CSC584 proposal draft is past its deadline, and 1 task is overdue.')
  })

  it('says so honestly when nothing is waiting', () => {
    expect(briefHeadline({ openTasks: 0, overdueTasks: 0, nextTask: null, pendingIncoming: 0 })).toBe(
      'Nothing is due, and nothing is waiting on you.',
    )
  })

  it('never names an undated task as the next fixed point', () => {
    expect(
      briefHeadline({ openTasks: 2, overdueTasks: 0, nextTask: task({ dueDate: null, daysUntilDue: null }), pendingIncoming: 0 }),
    ).toBe('2 tasks are open.')
    expect(
      briefHeadline({ openTasks: 2, overdueTasks: 0, nextTask: task({ dueDate: null, daysUntilDue: null }), pendingIncoming: 0 }),
    ).not.toContain('proposal draft')
  })
})

describe('windowNote', () => {
  it('is silent on the fallback order', () => {
    expect(windowNote({ personalized: false, total: 300 })).toBe('')
  })

  it('states the window rather than an exact total', () => {
    expect(windowNote({ personalized: true, candidateWindow: 300, total: 300 })).toBe('Ranked across 300 matches.')
  })

  it('discloses truncation', () => {
    expect(windowNote({ personalized: true, candidateWindow: 300, truncated: true })).toBe(
      'Ranked from the first 300 matches; more exist beyond the window.',
    )
  })
})
