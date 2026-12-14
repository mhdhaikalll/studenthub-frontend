import { describe, expect, it } from 'vitest'
import { readReport, readReportPage, REPORT_LIMITS, type FiledReport } from '@/lib/reports-api'
import { isResolved, REPORT_REASON_LABEL, REPORT_STATUS_COPY, REPORT_TARGET_COPY } from '@/lib/reports-copy'
import {
  hasReportFilters,
  matchesView,
  readReportView,
  readTargetFilter,
  reportQuery,
  statusParam,
} from '@/lib/reports-query'

const raw = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'r-1',
  reporterId: 'u-1',
  targetType: 'DISCUSSION',
  targetId: 'd-1',
  targetUserId: 'u-2',
  contextId: null,
  reason: 'SPAM',
  details: 'Three replies in a row all linked to the same paid notes.',
  status: 'PENDING',
  reviewedById: null,
  reviewedAt: null,
  adminNote: null,
  actionTaken: null,
  createdAt: '2026-11-09T08:00:00.000Z',
  updatedAt: '2026-11-09T08:00:00.000Z',
  ...overrides,
})

describe('readReport', () => {
  it('reads a filed report as Prisma returns it, keeping the admin fields null', () => {
    const row = readReport(raw()) as FiledReport
    expect(row).not.toBeNull()
    expect(row.targetType).toBe('DISCUSSION')
    expect(row.status).toBe('PENDING')
    expect(row.reason).toBe('SPAM')
    expect(row.adminNote).toBeNull()
    expect(row.reviewedAt).toBeNull()
  })

  it('keeps the verdict once the review has landed', () => {
    const row = readReport(
      raw({ status: 'ACTIONED', adminNote: 'Hidden.', actionTaken: 'Discussion hidden', reviewedAt: '2026-11-10T02:00:00.000Z' }),
    )
    expect(row?.status).toBe('ACTIONED')
    expect(row?.adminNote).toBe('Hidden.')
    expect(row?.actionTaken).toBe('Discussion hidden')
    expect(row?.reviewedAt).toBe('2026-11-10T02:00:00.000Z')
  })

  it('drops a row whose type, status or reason this client cannot name', () => {
    expect(readReport(raw({ targetType: 'USER' }))).toBeNull()
    expect(readReport(raw({ status: 'ESCALATED' }))).toBeNull()
    expect(readReport(raw({ reason: 'RUDENESS' }))).toBeNull()
  })

  it('drops a row missing the fields the page promises to draw', () => {
    expect(readReport(raw({ id: undefined }))).toBeNull()
    expect(readReport(raw({ details: undefined }))).toBeNull()
    expect(readReport(raw({ createdAt: undefined }))).toBeNull()
    expect(readReport(null)).toBeNull()
  })
})

describe('readReportPage', () => {
  it('reads the offset envelope and keeps only drawable rows', () => {
    const page = readReportPage({
      data: [raw(), raw({ id: 'r-2', status: 'ESCALATED' }), raw({ id: 'r-3', targetType: 'MENTORING', status: 'DISMISSED' })],
      meta: { page: 1, limit: 20, total: 3, totalPages: 1 },
    })
    expect(page?.data.map((row) => row.id)).toEqual(['r-1', 'r-3'])
    expect(page?.meta.total).toBe(3)
  })

  it('returns null for a body that is not the envelope', () => {
    expect(readReportPage({ rows: [] })).toBeNull()
    expect(readReportPage(undefined)).toBeNull()
  })
})

describe('reportQuery', () => {
  it('sends only parameters the DTO accepts', () => {
    expect(reportQuery({ view: 'open', targetType: null, page: 2, limit: 20 })).toEqual({
      status: 'PENDING',
      page: 2,
      limit: 20,
    })
  })

  it('sends the target filter when one is chosen', () => {
    expect(reportQuery({ view: 'all', targetType: 'MENTORING', page: 1, limit: 20 })).toEqual({
      targetType: 'MENTORING',
      page: 1,
      limit: 20,
    })
  })

  it('never invents a "not pending" status for the resolved view', () => {
    expect(statusParam('closed')).toBeUndefined()
    expect(statusParam('all')).toBeUndefined()
    expect(statusParam('open')).toBe('PENDING')
  })
})

describe('views', () => {
  it('accepts only the three views and the four target types from the URL', () => {
    expect(readReportView('open')).toBe('open')
    expect(readReportView('closed')).toBe('closed')
    expect(readReportView('bogus')).toBe('all')
    expect(readReportView(undefined)).toBe('all')
    expect(readTargetFilter('RESOURCE')).toBe('RESOURCE')
    expect(readTargetFilter('USER')).toBeNull()
  })

  it('splits rows into what is waiting and what has been read', () => {
    expect(matchesView('PENDING', 'open')).toBe(true)
    expect(matchesView('ACTIONED', 'open')).toBe(false)
    expect(matchesView('DISMISSED', 'closed')).toBe(true)
    expect(matchesView('PENDING', 'closed')).toBe(false)
    expect(matchesView('PENDING', 'all')).toBe(true)
  })

  it('claims an exact count only when nothing is filtered', () => {
    expect(hasReportFilters({ view: 'all', targetType: null })).toBe(false)
    expect(hasReportFilters({ view: 'open', targetType: null })).toBe(true)
    expect(hasReportFilters({ view: 'all', targetType: 'RESOURCE' })).toBe(true)
  })
})

describe('copy', () => {
  it('states every status the backend can return, in the meaning the doc fixes', () => {
    expect(REPORT_STATUS_COPY.PENDING.label).toBe('Waiting for review')
    expect(REPORT_STATUS_COPY.REVIEWED.label).toBe('Reviewed by an admin')
    expect(REPORT_STATUS_COPY.DISMISSED.label).toBe('Reviewed — no action taken')
    expect(REPORT_STATUS_COPY.ACTIONED.label).toBe('Action taken')
  })

  it('names every reason, including PLAGIARISM which only this endpoint accepts', () => {
    expect(REPORT_REASON_LABEL.PLAGIARISM).toBe('Plagiarism or stolen work')
    expect(REPORT_REASON_LABEL.NO_SHOW).toBe('Did not show up')
  })

  it('gives each target type its own route and label', () => {
    expect(REPORT_TARGET_COPY.MENTORING.path('abc')).toBe('/mentoring/spaces/abc')
    expect(REPORT_TARGET_COPY.WORKSPACE.path('abc')).toBe('/workspaces/abc')
    expect(REPORT_TARGET_COPY.MENTORING.label).toBe('Mentoring space')
  })

  it('treats everything but PENDING as resolved, because nothing can be withdrawn', () => {
    expect(isResolved('PENDING')).toBe(false)
    for (const status of ['REVIEWED', 'DISMISSED', 'ACTIONED'] as const) expect(isResolved(status)).toBe(true)
  })

  it('copies the DTO bounds verbatim', () => {
    expect(REPORT_LIMITS).toEqual({ detailsMin: 10, detailsMax: 2_000 })
  })
})
