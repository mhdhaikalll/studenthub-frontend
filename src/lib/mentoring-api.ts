import { api } from '@/lib/client'
import type { RankedMeta } from '@/lib/discussions-api'

/**
 * Mirrors `src/mentoring/**` on the backend one-to-one. Nothing here derives a
 * value: every flag (`canAct`, `canCancel`, `canRespond`, `canWithdraw`,
 * `editable`, `role`, `progress`) is rendered as received.
 */

export type MentoringLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'
export type MentorSort = 'relevance' | 'recent' | 'rating' | 'experienced'
export type RequestRole = 'MENTOR' | 'MENTEE'
export type RequestStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'COMPLETED' | 'EXPIRED'
export type RequestAction = 'ACCEPT' | 'DECLINE' | 'CANCEL' | 'COMPLETE'
export type SpaceStatus = 'ACTIVE' | 'COMPLETED'
export type SessionStatus = 'PROPOSED' | 'SCHEDULED' | 'COMPLETED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED'
export type SessionMode = 'ONLINE' | 'IN_PERSON'
export type BadgeAudience = 'MENTOR' | 'MENTEE'
export type ReportStatus = 'PENDING' | 'REVIEWED' | 'DISMISSED' | 'ACTIONED'
export type MentoringReportReason =
  | 'HARASSMENT'
  | 'NO_SHOW'
  | 'INAPPROPRIATE_CONTENT'
  | 'ABUSE'
  | 'SPAM'
  | 'OTHER'

export interface MentorUser {
  id: string
  fullName: string
  avatarUrl: string | null
  program: string
  yearOfStudy: number
}

/** `GET /mentors` card and `GET /mentors/:userId` detail. */
export interface MentorCard {
  id: string
  userId: string
  /** Ordered by centrality — never sort. Bare slugs, no leading `#`. */
  expertise: string[]
  description: string
  availability: string
  level: MentoringLevel
  courseCodes: string[]
  maxMentees: number
  isActive: boolean
  ratingAvg: number
  ratingCount: number
  sessionsHeld: number
  completedMentorships: number
  /** `null` until the mentor has answered a request. Precomputed by the server. */
  responseHours: number | null
  mentor: MentorUser
  role: 'MENTOR'
  /** Present only on the ranked path. */
  matchScore?: number
}

export interface MentorPage {
  data: MentorCard[]
  meta: RankedMeta
}

export interface MentoringSlot {
  id: string
  /** 0 = Sunday. Wall-clock in Asia/Kuala_Lumpur. */
  weekday: number
  startTime: string
  endTime: string
}

export interface MentorReview {
  id: string
  rating: number
  comment: string | null
  createdAt: string
  author: { id: string; fullName: string; avatarUrl: string | null }
}

export interface MentorDetail extends Omit<MentorCard, 'responseHours'> {
  responseHours: number | null
  slots: MentoringSlot[]
  recentReviews: MentorReview[]
}

export interface AvailabilityWindow {
  /** `YYYY-MM-DD` day key in campus time. */
  date: string
  weekday: number
  startTime: string
  endTime: string
}

export interface AvailabilityResponse {
  timezone: string
  from: string
  to: string
  slots: MentoringSlot[]
  windows: AvailabilityWindow[]
}

export interface MentorListQuery {
  search?: string
  program?: string
  year?: number
  level?: MentoringLevel
  expertise?: string
  course?: string
  minRating?: number
  hasCapacity?: boolean
  availableWeekday?: number
  availableAfter?: string
  availableBefore?: string
  sort: MentorSort
  page?: number
  limit?: number
}

/** `GET /mentoring/profile` envelope. `profile: null` is a normal state. */
export interface MentoringProfile {
  id: string
  userId: string
  expertise: string[]
  description: string
  availability: string
  level: MentoringLevel
  courseCodes: string[]
  maxMentees: number
  isActive: boolean
  ratingAvg: number
  ratingCount: number
  sessionsHeld: number
  completedMentorships: number
  responseCount: number
  responseHoursTotal: number
  responseHours: number | null
  slots: MentoringSlot[]
  createdAt: string
  updatedAt: string
  user: {
    id: string
    fullName: string
    avatarUrl: string | null
    program: string
    yearOfStudy: number
  }
}

export interface ProfileEnvelope {
  profile: MentoringProfile | null
}

export interface SlotPayload {
  weekday: number
  startTime: string
  endTime: string
}

export interface CreateProfilePayload {
  expertise: string[]
  description: string
  availability: string
  level: MentoringLevel
  courseCodes?: string[]
  maxMentees?: number
  slots?: SlotPayload[]
}

/** `slots` is sent only when the grid changed: omitting leaves it, `[]` clears it. */
export type UpdateProfilePayload = Partial<CreateProfilePayload> & { isActive?: boolean }

export interface PersonRef {
  id: string
  fullName: string
  avatarUrl: string | null
}

export interface MentoringRequest {
  id: string
  mentorId: string
  menteeId: string
  message: string
  topic: string | null
  courseCode: string | null
  status: RequestStatus
  decisionReason: string | null
  suggestedMentorId: string | null
  respondedAt: string | null
  expiresAt: string
  createdAt: string
  updatedAt: string
  mentor: PersonRef
  mentee: PersonRef
  workspace: { id: string; workspaceId: string; status: SpaceStatus } | null
  role: RequestRole
  canAct: boolean
  canCancel: boolean
}

export interface RequestPage {
  data: MentoringRequest[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

export interface RequestStats {
  pendingIncoming: number
  pendingOutgoing: number
  activeMentorships: number
  completedMentorships: number
}

export interface CreateRequestPayload {
  mentorId: string
  message: string
  topic?: string
  courseCode?: string
}

export interface DecideRequestPayload {
  action: RequestAction
  reason?: string
  suggestedMentorId?: string
}

export interface MentoringSpaceCard {
  id: string
  requestId: string
  mentorId: string
  menteeId: string
  status: SpaceStatus
  title: string
  goalSummary: string | null
  workspaceId: string | null
  startedAt: string
  endedAt: string | null
  endedById: string | null
  endReason: string | null
  createdAt: string
  updatedAt: string
  mentor: PersonRef
  mentee: PersonRef
  role: RequestRole
}

export interface MentoringGoal {
  id: string
  workspaceId: string
  title: string
  description: string | null
  target: number
  progress: number
  isAchieved: boolean
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface SpaceProgress {
  percent: number
  goalsTotal: number
  goalsAchieved: number
  stepsDone: number
  stepsTotal: number
}

export interface MentoringSession {
  id: string
  workspaceId: string
  mentorId: string
  menteeId: string
  title: string
  topic: string | null
  scheduledAt: string
  durationMinutes: number
  mode: SessionMode
  location: string | null
  status: SessionStatus
  notes?: string | null
  completedAt?: string | null
  proposedById: string | null
  declineReason?: string | null
  pendingScheduledAt: string | null
  pendingDurationMinutes?: number | null
  pendingProposedById: string | null
  pendingReason?: string | null
  createdAt?: string
  updatedAt?: string
  outsideAvailability: boolean
  proposedByRole: RequestRole
  pendingProposedByRole: RequestRole | null
  canRespond: boolean
  canWithdraw: boolean
  isPast: boolean
}

export interface SpaceResource {
  id: string
  title: string
  fileType: string
  fileSize: number
  category: string
  createdAt: string
  uploader: { id: string; fullName: string }
  addedById: string
  sharedAt: string
}

export interface SpaceReview {
  id: string
  kind: 'SESSION' | 'COMPLETION'
  rating: number
  comment: string | null
  createdAt: string
  authorId: string
  targetId: string
  workspaceId?: string
  sessionId?: string | null
}

/** `GET /mentoring/spaces/:id` — the overview. */
export interface MentoringSpace extends MentoringSpaceCard {
  chatWorkspaceId: string | null
  goals: MentoringGoal[]
  progress: SpaceProgress
  nextSession: MentoringSession | null
  pendingSessions: MentoringSession[]
  overdueSessions: MentoringSession[]
  pastSessions: MentoringSession[]
  resources: SpaceResource[]
  reviews: SpaceReview[]
}

export interface SessionEvent {
  id: string
  type:
    | 'PROPOSED'
    | 'CONFIRMED'
    | 'DECLINED'
    | 'CANCELLED'
    | 'COMPLETED'
    | 'RESCHEDULE_PROPOSED'
    | 'RESCHEDULE_CONFIRMED'
    | 'RESCHEDULE_DECLINED'
  actorId: string
  fromScheduledAt: string | null
  toScheduledAt: string | null
  reason: string | null
  createdAt: string
}

export interface SessionDetail extends MentoringSession {
  events: SessionEvent[]
}

export interface SpaceSummary {
  space: MentoringSpaceCard
  goals: { total: number; achieved: number; list: MentoringGoal[] }
  sessions: {
    proposed: number
    scheduled: number
    held: number
    cancelled: number
    declined: number
    expired: number
    totalMinutes: number
    list: MentoringSession[]
  }
  reviews: SpaceReview[]
  closingOptions: { canContinue: boolean; canSwitchMentor: boolean; canBecomeMentor: boolean }
}

export interface CreateGoalPayload {
  title: string
  description?: string
  target: number
}

export interface UpdateGoalPayload {
  title?: string
  description?: string
  target?: number
  progress?: number
}

export interface CreateSessionPayload {
  title: string
  topic?: string
  scheduledAt: string
  durationMinutes?: number
  mode: SessionMode
  location?: string
  notes?: string
}

/** Content only: moving a session must go through `/reschedule`. */
export interface UpdateSessionPayload {
  title?: string
  topic?: string
  mode?: SessionMode
  location?: string
  notes?: string
}

export interface RescheduleSessionPayload {
  scheduledAt: string
  durationMinutes?: number
  reason?: string
}

export interface ReviewPayload {
  rating: number
  comment?: string
}

// Badge types moved to badges-api.ts with the general badge system (2026-12-09).

export interface MentoringReport {
  id: string
  targetType: 'MENTORING'
  targetId: string
  reason: MentoringReportReason
  details: string
  status: ReportStatus
  adminNote: string | null
  actionTaken?: string | null
  createdAt: string
}

export interface ReportPage {
  data: MentoringReport[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

export interface MentoringBlock {
  id: string
  createdAt: string
  blockedUser: PersonRef
}

export interface CreateMentoringReportPayload {
  workspaceId: string
  reason: MentoringReportReason
  details: string
  sessionId?: string
}

/**
 * DTO bounds from `src/mentoring/dto/*.ts`. These differ per endpoint and are
 * copied verbatim — never generalised.
 */
export const MENTORING_LIMITS = {
  expertiseCount: 5,
  expertiseLength: 40,
  descriptionMin: 10,
  descriptionMax: 1_000,
  availabilityMax: 200,
  maxMenteesMin: 1,
  maxMenteesMax: 3,
  slotCount: 30,
  courseCodeMax: 20,
  requestMessageMin: 10,
  requestMessageMax: 2_000,
  requestTopicMax: 200,
  decisionReasonMax: 500,
  goalTitleMin: 3,
  goalTitleMax: 200,
  goalDescriptionMax: 1_000,
  goalTargetMin: 1,
  goalTargetMax: 100,
  sessionTitleMin: 3,
  sessionTitleMax: 200,
  sessionTopicMax: 500,
  sessionNotesMax: 2_000,
  sessionLocationMax: 300,
  sessionMinMinutes: 15,
  sessionMaxMinutes: 480,
  endReasonMin: 3,
  endReasonMax: 500,
  reviewCommentMax: 1_000,
  reportDetailsMin: 10,
  reportDetailsMax: 2_000,
  availabilityRangeDays: 31,
  availabilityDefaultDays: 14,
  maxPendingRequests: 5,
} as const

export const MENTOR_SORTS: { value: MentorSort; label: string; hint: string }[] = [
  { value: 'relevance', label: 'For you', hint: 'Ranked by your interests' },
  { value: 'recent', label: 'Newest', hint: 'Newly listed mentors first' },
  { value: 'rating', label: 'Rated', hint: 'Highest rating first' },
  { value: 'experienced', label: 'Experienced', hint: 'Most sessions held first' },
]

export const MENTORING_LEVELS: { value: MentoringLevel; label: string; hint: string }[] = [
  { value: 'BEGINNER', label: 'Beginner', hint: 'New to mentoring others' },
  { value: 'INTERMEDIATE', label: 'Intermediate', hint: 'Has mentored before' },
  { value: 'ADVANCED', label: 'Advanced', hint: 'Deep in the subject and experienced' },
]

export const WEEKDAYS = [
  { value: 0, label: 'Sun', long: 'Sunday' },
  { value: 1, label: 'Mon', long: 'Monday' },
  { value: 2, label: 'Tue', long: 'Tuesday' },
  { value: 3, label: 'Wed', long: 'Wednesday' },
  { value: 4, label: 'Thu', long: 'Thursday' },
  { value: 5, label: 'Fri', long: 'Friday' },
  { value: 6, label: 'Sat', long: 'Saturday' },
] as const

export const MENTORING_REPORT_REASONS: { value: MentoringReportReason; label: string }[] = [
  { value: 'HARASSMENT', label: 'Harassment' },
  { value: 'NO_SHOW', label: 'Did not show up' },
  { value: 'INAPPROPRIATE_CONTENT', label: 'Inappropriate content' },
  { value: 'ABUSE', label: 'Abuse' },
  { value: 'SPAM', label: 'Spam or advertising' },
  { value: 'OTHER', label: 'Something else' },
]

export const mentoringApi = {
  // ── Discovery and detail ────────────────────────────────────────────────
  discover: (query: MentorListQuery) => api.get<MentorPage>('/mentors', { ...query }),
  recommended: (limit = 6) => api.get<MentorCard[]>('/mentors/recommended', { limit }),
  detail: (userId: string) => api.get<MentorDetail>(`/mentors/${userId}`),
  availability: (userId: string, from?: string, to?: string) =>
    api.get<AvailabilityResponse>(`/mentors/${userId}/availability`, { from, to }),

  // ── My mentor profile ───────────────────────────────────────────────────
  myProfile: () => api.get<ProfileEnvelope>('/mentoring/profile'),
  createProfile: (payload: CreateProfilePayload) => api.post<ProfileEnvelope>('/mentoring/profile', payload),
  updateProfile: (payload: UpdateProfilePayload) => api.patch<ProfileEnvelope>('/mentoring/profile', payload),
  deactivateProfile: () => api.del<ProfileEnvelope>('/mentoring/profile'),
  mySlots: () => api.get<MentoringSlot[]>('/mentoring/profile/slots'),

  // ── Requests ────────────────────────────────────────────────────────────
  requests: (query: { role?: 'all' | 'mentor' | 'mentee'; status?: RequestStatus; page?: number; limit?: number }) =>
    api.get<RequestPage>('/mentoring/requests', { ...query }),
  requestStats: () => api.get<RequestStats>('/mentoring/requests/stats'),
  request: (id: string) => api.get<MentoringRequest>(`/mentoring/requests/${id}`),
  createRequest: (payload: CreateRequestPayload) => api.post<MentoringRequest>('/mentoring/requests', payload),
  decideRequest: (id: string, payload: DecideRequestPayload) =>
    api.patch<MentoringRequest>(`/mentoring/requests/${id}`, payload),

  // ── Spaces ──────────────────────────────────────────────────────────────
  spaces: (status: SpaceStatus) => api.get<MentoringSpaceCard[]>('/mentoring/spaces', { status }),
  space: (id: string) => api.get<MentoringSpace>(`/mentoring/spaces/${id}`),
  summary: (id: string) => api.get<SpaceSummary>(`/mentoring/spaces/${id}/summary`),
  endSpace: (id: string, reason: string) => api.post<SpaceSummary>(`/mentoring/spaces/${id}/end`, { reason }),

  goals: (spaceId: string) => api.get<MentoringGoal[]>(`/mentoring/spaces/${spaceId}/goals`),
  addGoal: (spaceId: string, payload: CreateGoalPayload) =>
    api.post<MentoringGoal>(`/mentoring/spaces/${spaceId}/goals`, payload),
  updateGoal: (spaceId: string, goalId: string, payload: UpdateGoalPayload) =>
    api.patch<MentoringGoal>(`/mentoring/spaces/${spaceId}/goals/${goalId}`, payload),
  removeGoal: (spaceId: string, goalId: string) =>
    api.del<void>(`/mentoring/spaces/${spaceId}/goals/${goalId}`),

  addResource: (spaceId: string, resourceId: string) =>
    api.post<SpaceResource[]>(`/mentoring/spaces/${spaceId}/resources`, { resourceId }),
  removeResource: (spaceId: string, resourceId: string) =>
    api.del<SpaceResource[]>(`/mentoring/spaces/${spaceId}/resources/${resourceId}`),

  reviews: (spaceId: string) => api.get<SpaceReview[]>(`/mentoring/spaces/${spaceId}/reviews`),
  reviewProgram: (spaceId: string, payload: ReviewPayload) =>
    api.post<SpaceReview[]>(`/mentoring/spaces/${spaceId}/reviews`, payload),
  reviewSession: (spaceId: string, sessionId: string, payload: ReviewPayload) =>
    api.post<SpaceReview[]>(`/mentoring/spaces/${spaceId}/sessions/${sessionId}/review`, payload),

  // ── Sessions ────────────────────────────────────────────────────────────
  sessions: (spaceId: string, scope?: 'upcoming' | 'past' | 'pending' | 'all') =>
    api.get<MentoringSession[]>(`/mentoring/spaces/${spaceId}/sessions`, { scope }),
  session: (spaceId: string, sessionId: string) =>
    api.get<SessionDetail>(`/mentoring/spaces/${spaceId}/sessions/${sessionId}`),
  createSession: (spaceId: string, payload: CreateSessionPayload) =>
    api.post<MentoringSession>(`/mentoring/spaces/${spaceId}/sessions`, payload),
  updateSession: (spaceId: string, sessionId: string, payload: UpdateSessionPayload) =>
    api.patch<MentoringSession>(`/mentoring/spaces/${spaceId}/sessions/${sessionId}`, payload),  removeSession: (spaceId: string, sessionId: string) =>
    api.del<void>(`/mentoring/spaces/${spaceId}/sessions/${sessionId}`),
  respondSession: (spaceId: string, sessionId: string, action: 'CONFIRM' | 'DECLINE', reason?: string) =>
    api.post<MentoringSession>(
      `/mentoring/spaces/${spaceId}/sessions/${sessionId}/respond`,
      reason ? { action, reason } : { action },
    ),
  rescheduleSession: (spaceId: string, sessionId: string, payload: RescheduleSessionPayload) =>
    api.post<MentoringSession>(`/mentoring/spaces/${spaceId}/sessions/${sessionId}/reschedule`, payload),
  cancelSession: (spaceId: string, sessionId: string, reason: string) =>
    api.post<MentoringSession>(`/mentoring/spaces/${spaceId}/sessions/${sessionId}/cancel`, { reason }),
  completeSession: (spaceId: string, sessionId: string) =>
    api.post<SessionDetail>(`/mentoring/spaces/${spaceId}/sessions/${sessionId}/complete`),

  // ── Badges and safety ───────────────────────────────────────────────────

  myReports: (query: { page?: number; limit?: number } = {}) =>
    api.get<ReportPage>('/mentoring/reports', { ...query }),
  createReport: (payload: CreateMentoringReportPayload) =>
    api.post<MentoringReport>('/mentoring/reports', payload),
  blocks: () => api.get<MentoringBlock[]>('/mentoring/blocks'),
  block: (userId: string) => api.post<void>(`/mentoring/blocks/${userId}`),
  unblock: (userId: string) => api.patch<void>(`/mentoring/blocks/${userId}`),
}

// ── Workspace chat inside a mentoring space ───────────────────────────────
// Chat is the workspace module's chat, not a mentoring implementation. These
// three calls are the only bridge, and there is no `/mentoring/.../messages`.

export interface ChatMessage {
  id: string
  content: string
  createdAt: string
  updatedAt: string
  sender: { id: string; fullName: string; avatarUrl: string | null }
}

export interface ChatPage {
  data: ChatMessage[]
  meta: { limit: number; nextCursor: string | null; hasMore: boolean }
}

export const mentoringChatApi = {
  page: (workspaceId: string, query: { cursor?: string; limit?: number; order?: 'asc' | 'desc' }) =>
    api.get<ChatPage>(`/workspaces/${workspaceId}/messages`, { ...query }),
  send: (workspaceId: string, content: string) =>
    api.post<ChatMessage>(`/workspaces/${workspaceId}/messages`, { content }),
}
