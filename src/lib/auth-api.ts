import { api } from '@/lib/client'
import type { LoginPayload, LoginResponse, RegisterPayload, SafeUser } from '@/lib/types'

export const authApi = {
  login: (payload: LoginPayload) => api.post<LoginResponse>('/auth/login', payload),

  register: (payload: RegisterPayload) => api.post<SafeUser>('/auth/register', payload),

  verifyEmail: (token: string) => api.post<void>('/auth/verify-email', { token }),

  resendVerification: (email: string) => api.post<void>('/auth/verification/resend', { email }),

  forgotPassword: (email: string) => api.post<void>('/auth/forgot-password', { email }),

  resetPassword: (token: string, password: string) =>
    api.post<void>('/auth/reset-password', { token, password }),
}
