import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * public/push-handler.js runs inside the service worker, unbundled. It is
 * evaluated here against a fake worker scope so its two handlers are exercised
 * exactly as shipped.
 */
const source = readFileSync(resolve(process.cwd(), 'public/push-handler.js'), 'utf8')

type Handler = (event: Record<string, unknown>) => void

function loadWorker(windows: { url: string }[] = []) {
  const handlers: Record<string, Handler> = {}
  const clients = windows.map((client) => ({ ...client, focus: vi.fn<() => Promise<void>>(async () => undefined), postMessage: vi.fn<(message: unknown) => void>() }))
  const scope = {
    location: { origin: 'https://hub.example' },
    addEventListener: (type: string, fn: Handler) => {
      handlers[type] = fn
    },
    registration: { showNotification: vi.fn<(title: string, options: unknown) => Promise<void>>(async () => undefined) },
    clients: {
      matchAll: vi.fn<() => Promise<typeof clients>>(async () => clients),
      openWindow: vi.fn<(url: string) => Promise<null>>(async () => null),
    },
  }
  new Function('self', source)(scope)
  return { scope, handlers, clients }
}

async function dispatch(handler: Handler, event: Record<string, unknown>) {
  let pending: Promise<unknown> = Promise.resolve()
  handler({ ...event, waitUntil: (promise: Promise<unknown>) => (pending = promise) })
  await pending
}

const pushEvent = (payload: unknown) => ({
  data: {
    json: () => (typeof payload === 'string' ? JSON.parse(payload) : payload),
    text: () => String(payload),
  },
})

describe('push-handler.js: push', () => {
  let worker: ReturnType<typeof loadWorker>
  beforeEach(() => {
    worker = loadWorker()
  })

  it('shows the notification with its link and id', async () => {
    await dispatch(
      worker.handlers.push!,
      pushEvent({
        title: 'New comment',
        body: 'Someone replied',
        url: '/discussions/d1',
        tag: 'DISCUSSION_COMMENT',
        notificationId: 'n-1',
      }),
    )
    expect(worker.scope.registration.showNotification).toHaveBeenCalledWith('New comment', {
      body: 'Someone replied',
      tag: 'DISCUSSION_COMMENT',
      renotify: true,
      icon: '/icons/icon-dark-192.png',
      badge: '/icons/notification-badge-96.png',
      lang: 'en',
      data: { url: '/discussions/d1', notificationId: 'n-1' },
    })
  })

  it('still shows something for an empty or unreadable push', async () => {
    await dispatch(worker.handlers.push!, { data: null })
    const [title, options] = worker.scope.registration.showNotification.mock.calls[0] as unknown as [
      string,
      { data: { url: string } },
    ]
    expect(title).toBe('StudentHub')
    expect(options.data.url).toBe('/notifications')
  })

  it('never carries a foreign link into the notification', async () => {
    await dispatch(worker.handlers.push!, pushEvent({ title: 't', body: 'b', url: 'https://evil.example/' }))
    const [, options] = worker.scope.registration.showNotification.mock.calls[0] as unknown as [
      string,
      { data: { url: string } },
    ]
    expect(options.data.url).toBe('/notifications')
  })
})

describe('push-handler.js: notificationclick', () => {
  const click = (data: unknown) => ({ notification: { data, close: vi.fn<() => void>() } })

  it('routes an open window in place instead of reloading it', async () => {
    const worker = loadWorker([{ url: 'https://hub.example/home' }])
    await dispatch(worker.handlers.notificationclick!, click({ url: '/workspaces/w1', notificationId: 'n-1' }))
    const [client] = worker.clients
    expect(client!.focus).toHaveBeenCalled()
    expect(client!.postMessage).toHaveBeenCalledWith({
      type: 'push:open',
      url: '/workspaces/w1',
      notificationId: 'n-1',
    })
    expect(worker.scope.clients.openWindow).not.toHaveBeenCalled()
  })

  it('opens a window when the app is closed', async () => {
    const worker = loadWorker([{ url: 'https://other.example/' }])
    await dispatch(worker.handlers.notificationclick!, click({ url: '/planner/tasks/t1' }))
    expect(worker.scope.clients.openWindow).toHaveBeenCalledWith('/planner/tasks/t1')
  })

  it('falls back to the centre without a usable link', async () => {
    const worker = loadWorker()
    await dispatch(worker.handlers.notificationclick!, click(null))
    expect(worker.scope.clients.openWindow).toHaveBeenCalledWith('/notifications')
  })
})
