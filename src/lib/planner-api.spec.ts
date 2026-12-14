import { describe, expect, it } from 'vitest'
import { buildTaskPatch, type PlannerTask } from '@/lib/planner-api'

const task: PlannerTask = {
  id: '11111111-1111-4111-8111-111111111111',
  sourceType: 'TASK',
  sourceId: null,
  title: 'Finish CSC584 lab report',
  description: 'Include the ERD.',
  dueDate: '2026-11-13',
  priority: 'HIGH',
  status: 'TODO',
  completedAt: null,
  daysUntilDue: 2,
  isOverdue: false,
  editable: true,
  link: null,
}

const draft = (patch: Partial<{ title: string; description: string; priority: 'LOW' | 'MEDIUM' | 'HIGH'; dueDate: string }> = {}) => ({
  title: task.title,
  description: task.description ?? '',
  priority: task.priority ?? 'MEDIUM',
  dueDate: task.dueDate ?? '',
  ...patch,
})

describe('buildTaskPatch', () => {
  it('sends nothing when nothing changed', () => {
    expect(buildTaskPatch(task, draft())).toEqual({})
  })

  it('sends a new description as typed', () => {
    expect(buildTaskPatch(task, draft({ description: '  Add the test plan.  ' }))).toEqual({
      description: 'Add the test plan.',
    })
  })

  it('clears a description with a space, never an empty string', () => {
    // `@IsOptional()` drops "", so the old text would survive the PATCH.
    expect(buildTaskPatch(task, draft({ description: '   ' }))).toEqual({ description: ' ' })
  })

  it('adds a description to a task that had none', () => {
    const bare = { ...task, description: null }
    expect(buildTaskPatch(bare, draft({ description: 'First note' }))).toEqual({ description: 'First note' })
  })

  it('clears a deadline with null', () => {
    expect(buildTaskPatch(task, draft({ dueDate: '' }))).toEqual({ dueDate: null })
  })

  it('never sends an empty title, and trims a changed one', () => {
    expect(buildTaskPatch(task, draft({ title: '   ' }))).toEqual({})
    expect(buildTaskPatch(task, draft({ title: '  New title ' }))).toEqual({ title: 'New title' })
  })

  it('trims a title change back to the original and sends nothing', () => {
    expect(buildTaskPatch(task, draft({ title: `  ${task.title}  ` }))).toEqual({})
  })

  it('sends only the priority when that is all that moved', () => {
    expect(buildTaskPatch(task, draft({ priority: 'LOW' }))).toEqual({ priority: 'LOW' })
  })
})
