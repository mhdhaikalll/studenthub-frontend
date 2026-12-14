export class ApiError extends Error {
  status: number
  required?: number
  balance?: number
  level?: 1 | 2 | 3
  duplicates?: { id: string; title: string }[]

  constructor(status: number, message: string, extras: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    Object.assign(this, extras)
  }
}

export const TOKEN_KEY = 'studenthub.token'

export function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function writeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage unavailable; session stays in memory */
  }
}

let unauthorized: (() => void) | null = null
let unauthorizedInFlight = false

export function setUnauthorizedHandler(fn: () => void) {
  unauthorized = fn
}

export function expireSession() {
  if (unauthorizedInFlight) return
  unauthorizedInFlight = true
  writeToken(null)
  unauthorized?.()
  setTimeout(() => {
    unauthorizedInFlight = false
  }, 0)
}
