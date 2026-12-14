import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

const support = vi.fn<() => string>()
const permission = vi.fn<() => NotificationPermission>()
const resume = vi.fn<(userId: string) => Promise<boolean>>()
const subscribe = vi.fn<(userId: string) => Promise<void>>()
const unsubscribe = vi.fn<() => Promise<void>>()

vi.mock('@/lib/push', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/push')>()
  return {
    ...actual,
    pushSupport: () => support(),
    readPermission: () => permission(),
    resumeForSession: (userId: string) => resume(userId),
    subscribeDevice: (userId: string) => subscribe(userId),
    unsubscribeDevice: () => unsubscribe(),
    releaseDeviceOnSignOut: () => Promise.resolve(),
    dropBrowserSubscription: () => Promise.resolve(),
  }
})

import { PushSetupError } from '@/lib/push'
import { useAuthStore } from '@/stores/auth'
import { usePushStore } from '@/stores/push'

const token = (sub: string) => `h.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.s`
const requestPermission = vi.fn<() => Promise<NotificationPermission>>()

async function settle() {
  await nextTick()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('studenthub.token', token('u-1'))
  setActivePinia(createPinia())
  support.mockReset().mockReturnValue('supported')
  permission.mockReset().mockReturnValue('default')
  resume.mockReset().mockResolvedValue(false)
  subscribe.mockReset().mockResolvedValue(undefined)
  unsubscribe.mockReset().mockResolvedValue(undefined)
  requestPermission.mockReset().mockResolvedValue('granted')
  vi.stubGlobal('Notification', { permission: 'default', requestPermission })
})

describe('push store', () => {
  it('resumes for the signed-in student on start, without prompting', async () => {
    permission.mockReturnValue('granted')
    resume.mockResolvedValue(true)
    const push = usePushStore()
    await settle()
    expect(resume).toHaveBeenCalledWith('u-1')
    expect(requestPermission).not.toHaveBeenCalled()
    expect(push.state).toBe('on')
  })

  it('asks for permission only when switched on, then registers the device', async () => {
    const push = usePushStore()
    await settle()
    expect(push.state).toBe('off')

    await expect(push.enable()).resolves.toBe(true)
    expect(requestPermission).toHaveBeenCalledTimes(1)
    expect(subscribe).toHaveBeenCalledWith('u-1')
    expect(push.state).toBe('on')
  })

  it('reads a refused prompt as blocked and registers nothing', async () => {
    requestPermission.mockResolvedValue('denied')
    const push = usePushStore()
    await expect(push.enable()).resolves.toBe(false)
    expect(subscribe).not.toHaveBeenCalled()
    expect(push.state).toBe('blocked')
  })

  it('states the failure instead of leaving the switch on', async () => {
    subscribe.mockRejectedValue(new PushSetupError('server', 'StudentHub could not register this device.'))
    const push = usePushStore()
    await push.enable()
    expect(push.state).toBe('off')
    expect(push.error).toBe('StudentHub could not register this device.')
  })

  it('switches off and stays on when the API could not be told', async () => {
    permission.mockReturnValue('granted')
    resume.mockResolvedValue(true)
    const push = usePushStore()
    await settle()

    unsubscribe.mockRejectedValueOnce(new Error('offline'))
    await push.disable()
    expect(push.state).toBe('on')
    expect(push.error).not.toBe('')

    await push.disable()
    expect(push.state).toBe('off')
  })

  it('turns off when the session ends', async () => {
    permission.mockReturnValue('granted')
    resume.mockResolvedValue(true)
    const push = usePushStore()
    await settle()
    useAuthStore().logout()
    await settle()
    expect(push.enabled).toBe(false)
  })

  it('names why push is unavailable rather than offering a dead switch', async () => {
    support.mockReturnValue('install')
    const push = usePushStore()
    expect(push.state).toBe('install')
    await expect(push.enable()).resolves.toBe(false)
    expect(requestPermission).not.toHaveBeenCalled()
  })
})
