export type Role = 'STUDENT' | 'ADMIN'

export interface SafeUser {
  id: string
  email: string
  fullName: string
  studentId: string
  program: string
  yearOfStudy: number
  bio: string | null
  avatarUrl: string | null
  interest: string[]
  role: Role
  isEmailVerified: boolean
  createdAt: string
  updatedAt: string
}

/** GET /users/:id — never carries email, role, points or verification. */
export interface PublicProfile {
  id: string
  fullName: string
  studentId: string
  program: string
  yearOfStudy: number
  bio: string | null
  avatarUrl: string | null
  interest: string[]
  createdAt: string
}

/** GET /users/me — PublicProfile plus the private fields. */
export interface Me extends PublicProfile {
  email: string
  role: Role
  isEmailVerified: boolean
  points: number
  updatedAt: string
}

/** PATCH /users/me — every field optional; omitting `interest` leaves it untouched. */
export interface UpdateProfilePayload {
  fullName?: string
  yearOfStudy?: number
  bio?: string
  avatarUrl?: string
  interest?: string[]
}

export interface LoginResponse {
  accessToken: string
  user: SafeUser
}

export interface RegisterPayload {
  email: string
  password: string
  fullName: string
  studentId: string
  program: string
  yearOfStudy: number
}

export interface LoginPayload {
  email: string
  password: string
}
