import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The example key from the web-push README: a valid 65-byte P-256 point.
const KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'
const TOKEN = `h.${Buffer.from(JSON.stringify({ sub: 'u-1' })).toString('base64url')}.s`

interface FakeSubscription {
  endpoint: string
  options: { applicationServerKey: ArrayBuffer | null }
  toJSON: () => PushSubscriptionJSON
  unsubscribe: ReturnType<typeof vi.fn<() => Promise<boolean>>>
}

const calls: string[] = []

function installBrowser(options: { existing?: string; permission?: NotificationPermission } = {}) {
  let current: FakeSubscription | null = null
  const make = (endpoint: string): FakeSubscription => {
    const subscription: FakeSubscription = {
      endpoint,
      options: { applicationServerKey: null },
      toJSON: () => ({ endpoint, keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(10) } }),
      unsubscribe: vi.fn<() => Promise<boolean>>(async () => {
        calls.push(`unsubscribe ${endpoint}`)
        current = null
        return true
      }),
    }
    return subscription
  }
  if (options.existing) current = make(options.existing)

  const pushManager = {
    getSubscription: vi.fn<() => Promise<FakeSubscription | null>>(async () => current),
    subscribe: vi.fn<(options?: PushSubscriptionOptionsInit) => Promise<FakeSubscription>>(async () => {
      current = make('https://push.example/new')
      return current
    }),
  }
  const registration = { pushManager, showNotification: vi.fn<ServiceWorkerRegistration['showNotification']>() }
  const listeners = new Set<(event: MessageEvent) => void>()

  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      ready: Promise.resolve(registration),
      addEventListener: (_: string, fn: (event: MessageEvent) => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: (event: MessageEvent) => void) => listeners.delete(fn),
      startMessages: vi.fn<() => void>(),
    },
  })
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true })
  vi.stubGlobal('PushManager', function PushManager() {})
  vi.stubGlobal('Notification', { permission: options.permission ?? 'granted', requestPermission: vi.fn<() => Promise<NotificationPermission>>() })
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', KEY)

  return {
    pushManager,
    registration,
    current: () => current,
    emit: (data: unknown) => listeners.forEach((fn) => fn(new MessageEvent('message', { data }))),
  }
}

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url: string, init?: RequestInit) => {
  const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? 'none'
  calls.push(`${init?.method} ${new URL(url).pathname} ${init?.body ?? ''} auth=${auth}`)
  return new Response(null, { status: 204 })
})

async function load() {
  vi.resetModules()
  return import('@/lib/push')
}

beforeEach(() => {
  calls.length = 0
  localStorage.clear()
  localStorage.setItem('studenthub.token', TOKEN)
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

describe('urlBase64ToUint8Array', () => {
  it('decodes the VAPID key to its 65 raw bytes', async () => {
    const { urlBase64ToUint8Array } = await load()
    const bytes = urlBase64ToUint8Array(KEY)
    expect(bytes).toHaveLength(65)
    expect(bytes[0]).toBe(0x04) // uncompressed point marker
  })
})

describe('pushSupport', () => {
  it('is supported with a secure context, the three APIs and a key', async () => {
    installBrowser()
    expect((await load()).pushSupport()).toBe('supported')
  })

  it('reports an insecure origin', async () => {
    installBrowser()
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false })
    expect((await load()).pushSupport()).toBe('insecure')
  })

  it('reports a missing Push API', async () => {
    installBrowser()
    vi.stubGlobal('PushManager', undefined)
    Reflect.deleteProperty(window, 'PushManager')
    expect((await load()).pushSupport()).toBe('unsupported')
  })

  it('reports a build without the public key', async () => {
    installBrowser()
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', '')
    expect((await load()).pushSupport()).toBe('unconfigured')
  })

  it('asks iOS Safari in a tab to install the app instead', async () => {
    const { isIos } = await load()
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true) // iPadOS
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false)
  })
})

describe('subscribeDevice', () => {
  it('subscribes with the key and registers the flat body', async () => {
    const browser = installBrowser()
    const push = await load()
    await push.subscribeDevice('u-1')

    const [options] = browser.pushManager.subscribe.mock.calls[0] as unknown as [PushSubscriptionOptionsInit]
    expect(options.userVisibleOnly).toBe(true)
    expect(options.applicationServerKey).toEqual(push.urlBase64ToUint8Array(KEY))

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://localhost:3000/push/subscribe')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(init?.body as string)).toEqual({
      endpoint: 'https://push.example/new',
      p256dh: 'p'.repeat(20),
      auth: 'a'.repeat(10),
      userAgent: expect.any(String),
    })
    expect(push.readOptIn()).toBe('u-1')
  })

  it('reuses the existing subscription', async () => {
    const browser = installBrowser({ existing: 'https://push.example/old' })
    const push = await load()
    await push.subscribeDevice('u-1')
    expect(browser.pushManager.subscribe).not.toHaveBeenCalled()
    expect(JSON.parse(fetchMock.mock.calls[0]![1]?.body as string).endpoint).toBe('https://push.example/old')
  })

  it('names a refusal as blocked, not as a generic failure', async () => {
    const browser = installBrowser()
    browser.pushManager.subscribe.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'))
    const push = await load()
    await expect(push.subscribeDevice('u-1')).rejects.toMatchObject({ reason: 'denied' })
    expect(push.readOptIn()).toBeNull()
  })
})

describe('unsubscribeDevice', () => {
  it('tells the API before dropping the browser subscription', async () => {
    installBrowser({ existing: 'https://push.example/old' })
    const push = await load()
    localStorage.setItem('studenthub.push.optIn', 'u-1')
    await push.unsubscribeDevice()
    expect(calls).toEqual([
      `DELETE /push/subscribe {"endpoint":"https://push.example/old"} auth=Bearer ${TOKEN}`,
      'unsubscribe https://push.example/old',
    ])
    expect(push.readOptIn()).toBeNull()
  })
})

describe('releaseDeviceOnSignOut', () => {
  it('sends the DELETE with the token even though sign-out clears it right after', async () => {
    installBrowser()
    const push = await load()
    await push.subscribeDevice('u-1')
    calls.length = 0

    const released = push.releaseDeviceOnSignOut()
    localStorage.removeItem('studenthub.token') // what auth.logout does next
    await released

    expect(calls).toEqual([
      `DELETE /push/subscribe {"endpoint":"https://push.example/new"} auth=Bearer ${TOKEN}`,
      'unsubscribe https://push.example/new',
    ])
    // Kept, so the same student signing back in here gets push again.
    expect(push.readOptIn()).toBe('u-1')
  })

  it('still drops the browser subscription when the endpoint is not known yet', async () => {
    installBrowser({ existing: 'https://push.example/old' })
    const push = await load()
    await push.releaseDeviceOnSignOut()
    expect(calls).toEqual(['unsubscribe https://push.example/old'])
  })
})

describe('resumeForSession', () => {
  it('re-registers the device for the student who switched push on here', async () => {
    installBrowser({ existing: 'https://push.example/old' })
    localStorage.setItem('studenthub.push.optIn', 'u-1')
    const push = await load()
    await expect(push.resumeForSession('u-1')).resolves.toBe(true)
    expect(calls[0]).toMatch(/^POST \/push\/subscribe/)
  })

  it('drops a leftover subscription for anyone else, without registering it', async () => {
    installBrowser({ existing: 'https://push.example/old' })
    localStorage.setItem('studenthub.push.optIn', 'u-previous')
    const push = await load()
    await expect(push.resumeForSession('u-1')).resolves.toBe(false)
    expect(calls).toEqual(['unsubscribe https://push.example/old'])
  })

  it('never prompts: without permission it does nothing', async () => {
    installBrowser({ permission: 'default' })
    localStorage.setItem('studenthub.push.optIn', 'u-1')
    const push = await load()
    await expect(push.resumeForSession('u-1')).resolves.toBe(false)
    expect(calls).toEqual([])
  })
})

describe('taps on a notification', () => {
  it('follows only same-origin paths', async () => {
    const { safePushPath } = await load()
    expect(safePushPath('/discussions/d1')).toBe('/discussions/d1')
    expect(safePushPath('/planner/tasks/t1?from=push#top')).toBe('/planner/tasks/t1?from=push#top')
    expect(safePushPath('//evil.example/x')).toBe('/notifications')
    expect(safePushPath('https://evil.example/x')).toBe('/notifications')
    expect(safePushPath('javascript:alert(1)')).toBe('/notifications')
    expect(safePushPath(undefined)).toBe('/notifications')
  })

  it('hands the app a clean push:open and ignores other messages', async () => {
    const browser = installBrowser()
    const { listenForPushOpens } = await load()
    const handler = vi.fn<(open: { url: string; notificationId: string | null }) => void>()
    const stop = listenForPushOpens(handler)

    browser.emit({ type: 'something-else' })
    browser.emit({ type: 'push:open', url: 'https://evil.example', notificationId: 42 })
    browser.emit({ type: 'push:open', url: '/workspaces/w1', notificationId: 'n-1' })

    expect(handler.mock.calls).toEqual([
      [{ url: '/notifications', notificationId: null }],
      [{ url: '/workspaces/w1', notificationId: 'n-1' }],
    ])
    stop()
    browser.emit({ type: 'push:open', url: '/x' })
    expect(handler).toHaveBeenCalledTimes(2)
  })
})
