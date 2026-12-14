/*
 * Web Push handlers, loaded into the generated Workbox service worker through
 * `workbox.importScripts` in vite.config.ts. Served as-is, not bundled, so it is
 * plain JS. Contract: backend `.frontend/14-web-push.md` §6.
 *
 * This file only raises and routes notifications. It never calls the API and
 * never caches anything (00-foundation.md §9).
 */

const FALLBACK_URL = '/notifications'

function safePath(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return FALLBACK_URL
  try {
    const url = new URL(raw, self.location.origin)
    return url.origin === self.location.origin ? url.pathname + url.search + url.hash : FALLBACK_URL
  } catch {
    return FALLBACK_URL
  }
}

function readPayload(event) {
  let payload = null
  try {
    payload = event.data ? event.data.json() : null
  } catch {
    payload = event.data ? { body: event.data.text() } : null
  }
  payload = payload && typeof payload === 'object' ? payload : {}
  return {
    title: typeof payload.title === 'string' && payload.title ? payload.title : 'StudentHub',
    body: typeof payload.body === 'string' ? payload.body : 'You have a new notification.',
    url: safePath(payload.url),
    tag: typeof payload.tag === 'string' && payload.tag ? payload.tag : undefined,
    notificationId: typeof payload.notificationId === 'string' ? payload.notificationId : null,
  }
}

self.addEventListener('push', (event) => {
  // Every push shows a notification, even an empty one: Safari revokes the
  // subscription of a site that receives pushes silently.
  const message = readPayload(event)
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      // Same type replaces rather than stacks; renotify still alerts for the new one.
      tag: message.tag,
      renotify: Boolean(message.tag),
      icon: '/icons/icon-dark-192.png',
      // Android's status bar: a white silhouette, tinted by the system.
      badge: '/icons/notification-badge-96.png',
      lang: 'en',
      data: { url: message.url, notificationId: message.notificationId },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data || {}
  const url = safePath(data.url)
  const notificationId = typeof data.notificationId === 'string' ? data.notificationId : null

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin)
      if (open) {
        // The open app routes itself (src/lib/push.ts listenForPushOpens) so its
        // state survives; a reload would drop drafts and the socket.
        try {
          await open.focus()
        } catch {
          // Focus can be refused; the message still routes the window.
        }
        open.postMessage({ type: 'push:open', url, notificationId })
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})
