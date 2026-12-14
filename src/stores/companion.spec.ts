import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatApiError, type CompanionStatus } from '@/lib/chat-api'
import { ApiError } from '@/lib/http'

const optIn = vi.fn<() => Promise<void>>()
const optOut = vi.fn<() => Promise<void>>()
const takeDigest = vi.fn<() => Promise<CompanionStatus>>()
const me = vi.fn<() => Promise<unknown>>()

vi.mock('@/lib/chat-api', async (original) => ({
  ...(await original<typeof import('@/lib/chat-api')>()),
  companionApi: {
    optIn: () => optIn(),
    optOut: () => optOut(),
    takeDigest: () => takeDigest(),
  },
}))
vi.mock('@/lib/users-api', () => ({ usersApi: { me: () => me() } }))

import { useAuthStore } from '@/stores/auth'
import { OPT_IN_KEY, useCompanionStore } from '@/stores/companion'

/** An unsigned JWT is enough: the store only reads `sub` to match the marker. */
function tokenFor(sub: string): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '')
  return `${encode({ alg: 'none' })}.${encode({ sub })}.sig`
}

const digest = { generatedAt: '2026-12-09T08:00:00+08:00', items: [{ priority: 'overdue' as const, text: 'Overdue by 1 day: Essay', url: '/planner', source: 'agenda' }] }

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  optIn.mockResolvedValue(undefined)
  optOut.mockResolvedValue(undefined)
  takeDigest.mockResolvedValue({ optedIn: true, digest })
  setActivePinia(createPinia())
})

function signIn(sub = 'u-1') {
  const auth = useAuthStore()
  auth.token = tokenFor(sub)
  return auth
}

describe('companion store', () => {
  it('reads the digest once per session, however often Home mounts', async () => {
    signIn()
    const companion = useCompanionStore()
    await companion.loadDigest()
    await companion.loadDigest()
    expect(takeDigest).toHaveBeenCalledTimes(1)
    expect(companion.digest).toEqual(digest)
    expect(companion.optedIn).toBe(true)
  })

  it('may try again after a failed read, because nothing was consumed', async () => {
    signIn()
    takeDigest.mockRejectedValueOnce(new ChatApiError(503, 'UPSTREAM_UNAVAILABLE', 'down'))
    const companion = useCompanionStore()
    await companion.loadDigest()
    expect(companion.digest).toBeNull()
    await companion.loadDigest()
    expect(takeDigest).toHaveBeenCalledTimes(2)
    expect(companion.digest).toEqual(digest)
  })

  it('enable and disable keep the device marker for this student', async () => {
    signIn('u-1')
    const companion = useCompanionStore()
    await companion.enable()
    expect(optIn).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(OPT_IN_KEY)).toBe('u-1')
    expect(companion.optedIn).toBe(true)

    await companion.disable()
    expect(optOut).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(OPT_IN_KEY)).toBeNull()
    expect(companion.optedIn).toBe(false)
  })

  it('hands the service a fresh token when the student who opted in signs in again', async () => {
    localStorage.setItem(OPT_IN_KEY, 'u-1')
    signIn('u-1')
    const companion = useCompanionStore()
    await flushPromises()
    expect(optIn).toHaveBeenCalledTimes(1)
    expect(companion.optedIn).toBe(true)
  })

  it('does nothing for another account on the same device', async () => {
    localStorage.setItem(OPT_IN_KEY, 'u-1')
    signIn('u-2')
    useCompanionStore()
    await flushPromises()
    expect(optIn).not.toHaveBeenCalled()
    expect(localStorage.getItem(OPT_IN_KEY)).toBe('u-1')
  })

  it('trusts the server when the opt-in has run out there', async () => {
    localStorage.setItem(OPT_IN_KEY, 'u-1')
    signIn('u-1')
    takeDigest.mockResolvedValueOnce({ optedIn: false, digest: null })
    const companion = useCompanionStore()
    await companion.loadDigest()
    expect(companion.optedIn).toBe(false)
    expect(localStorage.getItem(OPT_IN_KEY)).toBeNull()
  })

  it('signing out clears the session state but never opts out', async () => {
    const auth = signIn('u-1')
    const companion = useCompanionStore()
    await companion.enable()
    await companion.loadDigest()
    auth.logout()
    await flushPromises()
    expect(optOut).not.toHaveBeenCalled()
    expect(companion.digest).toBeNull()
    expect(companion.optedIn).toBeNull()
    expect(localStorage.getItem(OPT_IN_KEY)).toBe('u-1')
  })

  it('a chatbot 401 is not a logout: the API decides', async () => {
    signIn()
    optIn.mockRejectedValueOnce(new ChatApiError(401, 'AUTH_EXPIRED', 'expired'))
    me.mockResolvedValueOnce({ id: 'u-1' })
    const companion = useCompanionStore()
    expect(await companion.enable()).toBe(false)
    expect(companion.error).toBe('The digest service could not verify your sign-in. Try again in a moment.')
    expect(useAuthStore().token).not.toBeNull()

    optIn.mockRejectedValueOnce(new ChatApiError(401, 'AUTH_EXPIRED', 'expired'))
    me.mockRejectedValueOnce(new ApiError(401, 'Unauthorized'))
    await companion.enable()
    expect(companion.error).toBe('Your session ended. Sign in to continue.')
  })
})
