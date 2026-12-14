import { discussionsApi, type Discussion, type DiscussionSort, type DiscussionPage } from '@/lib/discussions-api'
import { mentoringApi, type MentorCard, type RequestStats } from '@/lib/mentoring-api'
import { plannerApi, type PlannerTask } from '@/lib/planner-api'
import { resourcesApi, type Resource, type ResourceSort } from '@/lib/resources-api'
import { workspacesApi, type WorkspaceCard } from '@/lib/workspaces-api'
import type { RankedMeta } from '@/lib/discussions-api'

/**
 * The home brief is assembled from existing list endpoints — there is no
 * recommendation endpoint (10-personalization.md). Each ranked call sends `sort`
 * explicitly so the label the page renders matches the order the server chose,
 * and each slice is small: the brief shows the head of a list, never a window.
 */
export const HOME_SLICE = 4

export interface RankedSlice<T> {
  items: T[]
  meta: RankedMeta
}

export const homeApi = {
  discussions: (sort: DiscussionSort): Promise<RankedSlice<Discussion>> =>
    discussionsApi
      .list({ sort, page: 1, limit: HOME_SLICE })
      .then((page: DiscussionPage) => ({ items: page.data, meta: page.meta })),

  resources: (sort: ResourceSort): Promise<RankedSlice<Resource>> =>
    resourcesApi
      .list({ sort, page: 1, limit: HOME_SLICE })
      .then((page) => ({ items: page.data, meta: page.meta })),

  mentors: (sort: 'relevance'): Promise<RankedSlice<MentorCard>> =>
    mentoringApi
      .discover({ sort, page: 1, limit: HOME_SLICE })
      .then((page) => ({ items: page.data, meta: page.meta })),

  groups: (): Promise<RankedSlice<WorkspaceCard>> =>
    workspacesApi
      .list({ scope: 'all', sort: 'relevance', page: 1, limit: HOME_SLICE })
      .then((page) => ({ items: page.data, meta: page.meta })),

  agenda: (from: string, to: string): Promise<AgendaSlice> =>
    plannerApi.agenda({ from, to }).then((page) => ({ rows: page.data, truncated: page.meta.truncated })),

  requestStats: (): Promise<RequestStats> => mentoringApi.requestStats(),
}

export interface AgendaSlice {
  rows: PlannerTask[]
  truncated: boolean
}
