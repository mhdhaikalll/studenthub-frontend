import { api } from '@/lib/client'

/** Mirrors `src/discussions/dto/discussion-response.dto.ts` one-to-one. */

export type DiscussionSort = 'relevance' | 'recent' | 'top' | 'discussed'

export interface DiscussionAuthor {
  id: string
  fullName: string
  avatarUrl: string | null
}

export interface Discussion {
  id: string
  title: string
  /** 300-character excerpt on list endpoints, full body on the detail endpoint. */
  content: string
  category: string
  courseCode: string | null
  /** Ordered by weight — never sort. Bare slugs, no leading `#`. */
  tags: string[]
  score: number
  /** Visible comments only. */
  commentCount: number
  createdAt: string
  updatedAt: string
  authorId: string
  author: DiscussionAuthor
  /** The viewer's own vote: 1, 0 or -1. Always 0 for anonymous callers. */
  viewerVote: number
  viewerHasVoted: boolean
  /** Present only when the page was ordered by the personalization scorer. */
  matchScore?: number
}

export interface RankedMeta {
  page: number
  limit: number
  total: number
  totalPages: number
  /** Absent on the plain fallback shape; always sent by this API. */
  personalized?: boolean
  candidateWindow?: number
  truncated?: boolean
}

export interface DiscussionPage {
  data: Discussion[]
  meta: RankedMeta
}

export interface DiscussionComment {
  id: string
  content: string
  createdAt: string
  updatedAt: string
  authorId: string
  author: DiscussionAuthor
}

export interface VoteResult {
  score: number
  viewerVote: number
}

export interface DiscussionListQuery {
  q?: string
  category?: string
  courseCode?: string
  author?: string
  tag?: string
  sort: DiscussionSort
  page?: number
  limit?: number
}

export interface CreateDiscussionPayload {
  title: string
  content: string
  category: string
  courseCode?: string
  tags?: string[]
}

/** PATCH accepts any subset; `courseCode: ""` clears it and `tags: []` clears tags. */
export type UpdateDiscussionPayload = Partial<CreateDiscussionPayload>

/** DTO bounds from `src/discussions/dto/discussion.dto.ts`. */
export const DISCUSSION_LIMITS = {
  titleMin: 5,
  titleMax: 200,
  contentMin: 10,
  contentMax: 20_000,
  categoryMax: 60,
  courseCodeMax: 20,
  tagCount: 5,
  tagLength: 40,
  commentMin: 2,
  commentMax: 5_000,
} as const

export const DISCUSSION_SORTS: { value: DiscussionSort; label: string }[] = [
  { value: 'relevance', label: 'For you' },
  { value: 'recent', label: 'Recent' },
  { value: 'top', label: 'Top' },
  { value: 'discussed', label: 'Discussed' },
]

export const discussionsApi = {
  list: (query: DiscussionListQuery) => api.get<DiscussionPage>('/discussions', { ...query }),

  detail: (id: string) => api.get<Discussion>(`/discussions/${id}`),

  create: (payload: CreateDiscussionPayload) => api.post<Discussion>('/discussions', payload),

  update: (id: string, payload: UpdateDiscussionPayload) =>
    api.patch<Discussion>(`/discussions/${id}`, payload),

  remove: (id: string) => api.del<void>(`/discussions/${id}`),

  comments: (id: string) => api.get<DiscussionComment[]>(`/discussions/${id}/comments`),

  addComment: (id: string, content: string) =>
    api.post<DiscussionComment>(`/discussions/${id}/comments`, { content }),

  updateComment: (id: string, commentId: string, content: string) =>
    api.patch<DiscussionComment>(`/discussions/${id}/comments/${commentId}`, { content }),

  removeComment: (id: string, commentId: string) =>
    api.del<void>(`/discussions/${id}/comments/${commentId}`),

  vote: (id: string, value: 1 | -1) => api.post<VoteResult>(`/discussions/${id}/vote`, { value }),

  unvote: (id: string) => api.del<VoteResult>(`/discussions/${id}/vote`),
}
