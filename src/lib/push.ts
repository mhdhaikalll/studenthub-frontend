import { api } from '@/lib/client'

/**
 * Web Push on this device (backend `.frontend/14-web-push.md`). Plain functions,
 * no store: `stores/auth` calls `releaseDeviceOnSignOut` and must not import a
 * store that imports it back.
 *
 * Who may receive pushes on a device is decided here, not by the browser's
 * permission alone. Permission is per browser profile, and on a shared lab
 * machine it outlives every student who signs in. So a device is subscribed only
 * for the account that switched push on here (the opt-in marker), and the
 * browser subscription is dropped whenever a session ends.
 */

export type PushSupport =
  /** Ready to subscribe. */
  | 'supported'
  /** http: on a non-localhost origin. */
  | 'insecure'
  /** iOS Safari in a tab: Web Push exists only for a Home Screen app (iOS 16.4+). */
  | 'install'
  /** No service worker, Push API or Notification API in this browser. */
  | 'unsupported'
  /** The build has no VITE_VAPID_PUBLIC_KEY. */
  | 'unconfigured'

const OPT_IN_KEY = 'studenthub.push.optIn'
const READY_TIMEOUT_MS = 10_000

export const PUSH_FALLBACK_URL = '/notifications'

/** The endpoint last registered with the API, so sign-out can name it synchronously. */
let knownEndpoint: string | null = null

export function vapidPublicKey(): string {
  return (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim()
}

export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4)
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i)
  return out
}

export function isIos(userAgent = navigator.userAgent, maxTouchPoints = navigator.maxTouchPoints): boolean {
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  return /iP(hone|ad|od)/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function pushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported'
  if (!window.isSecureContext) return 'insecure'
  // Before the API checks: Safari in a tab lacks PushManager, and the useful
  // answer there is "install the app", not "unsupported".
  if (isIos() && !isStandalone()) return 'install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported'
  }
  if (!vapidPublicKey()) return 'unconfigured'
  return 'supported'
}

export function readPermission(): NotificationPermission {
  return typeof Notification === 'undefined' ? 'default' : Notification.permission
}

// ── The opt-in marker ─────────────────────────────────────────────────────

export function readOptIn(): string | null {
  try {
    return localStorage.getItem(OPT_IN_KEY)
  } catch {
    return null
  }
}

function writeOptIn(userId: string | null) {
  try {
    if (userId) localStorage.setItem(OPT_IN_KEY, userId)
    else localStorage.removeItem(OPT_IN_KEY)
  } catch {
    // Storage blocked: push still works for this visit, it just won't resume.
  }
}

// ── The browser subscription ──────────────────────────────────────────────

export class PushSetupError extends Error {
  constructor(
    readonly reason: 'no-worker' | 'denied' | 'subscribe' | 'server',
    message: string,
  ) {
    super(message)
    this.name = 'PushSetupError'
  }
}

/**
 * `serviceWorker.ready` never settles when no worker registers (the dev server
 * runs without one), so it is bounded rather than left to hang a toggle.
 */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), READY_TIMEOUT_MS)
  })
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout])
  } finally {
    clearTimeout(timer)
  }
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration()
  if (!reg) return null
  try {
    return await reg.pushManager.getSubscription()
  } catch {
    return null
  }
}

function sameKey(current: ArrayBuffer | null | undefined, expected: Uint8Array): boolean {
  if (!current) return true // Some browsers do not expose it; assume it matches.
  const bytes = new Uint8Array(current)
  return bytes.length === expected.length && bytes.every((byte, i) => byte === expected[i])
}

function subscribeBody(subscription: PushSubscription) {
  const { keys } = subscription.toJSON()
  if (!keys?.p256dh || !keys.auth) {
    throw new PushSetupError('subscribe', 'This browser returned an incomplete push subscription.')
  }
  return {
    endpoint: subscription.endpoint,
    p256dh: keys.p256dh,
    auth: keys.auth,
    userAgent: navigator.userAgent.slice(0, 512),
  }
}

/**
 * Creates (or reuses) this browser's subscription and registers it for the
 * signed-in user. The API upserts on the endpoint, so calling it again is safe
 * and moves a device that changed account. Permission must already be granted.
 */
export async function subscribeDevice(userId: string): Promise<void> {
  const reg = await registration()
  if (!reg) {
    throw new PushSetupError('no-worker', 'The app’s background worker is not running. Reload the page and try again.')
  }

  const key = urlBase64ToUint8Array(vapidPublicKey())
  let subscription = await reg.pushManager.getSubscription()

  // A subscription made under another key can never be delivered to.
  if (subscription && !sameKey(subscription.options?.applicationServerKey, key)) {
    await subscription.unsubscribe().catch(() => undefined)
    subscription = null
  }

  if (!subscription) {
    try {
      subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        throw new PushSetupError('denied', 'Notifications are blocked for this site in your browser settings.')
      }
      throw new PushSetupError('subscribe', 'This browser could not set up push notifications.')
    }
  }

  try {
    await api.post('/push/subscribe', subscribeBody(subscription))
  } catch (error) {
    if (error instanceof PushSetupError) throw error
    throw new PushSetupError('server', 'StudentHub could not register this device. Check your connection and try again.')
  }

  knownEndpoint = subscription.endpoint
  writeOptIn(userId)
}

/**
 * The user switched push off. The API forgets the endpoint first: unsubscribing
 * in the browser first would lose it and orphan the row until a 410 prunes it.
 */
export async function unsubscribeDevice(): Promise<void> {
  const subscription = await currentSubscription()
  if (subscription) {
    await api.del('/push/subscribe', { endpoint: subscription.endpoint })
    await subscription.unsubscribe().catch(() => undefined)
  }
  knownEndpoint = null
  writeOptIn(null)
}

/** Drops the browser's subscription without asking the API (no session to ask with). */
export async function dropBrowserSubscription(): Promise<void> {
  knownEndpoint = null
  const subscription = await currentSubscription()
  await subscription?.unsubscribe().catch(() => undefined)
}

/**
 * Sign-out. Call it **before** the token is cleared: the DELETE is issued
 * synchronously, and the client reads the token as the request is built. The
 * opt-in marker is kept, so the same student signing back in on this device gets
 * push again, while anyone else does not (see `resumeForSession`).
 *
 * If the endpoint is not known yet (sign-out before the session check finished),
 * only the browser subscription is dropped; the push service then answers 410
 * and the API prunes the row on the next send.
 */
export function releaseDeviceOnSignOut(): Promise<void> {
  const endpoint = knownEndpoint
  knownEndpoint = null
  const removed = endpoint
    ? api.del('/push/subscribe', { endpoint }).catch(() => undefined)
    : Promise.resolve(undefined)
  return removed.then(() => dropBrowserSubscription())
}

/**
 * Session start. Re-registers the device for the student who switched push on
 * here (healing a pruned or rotated subscription); for anyone else, drops a
 * leftover subscription so it cannot carry the previous student's notifications.
 * Never prompts. Returns whether push is on for this session.
 */
export async function resumeForSession(userId: string): Promise<boolean> {
  if (pushSupport() !== 'supported' || readPermission() !== 'granted') return false
  if (readOptIn() !== userId) {
    await dropBrowserSubscription()
    return false
  }
  await subscribeDevice(userId)
  return true
}

/** Shows a local sample so the student can check how the OS presents it. */
export async function showSampleNotification(): Promise<void> {
  const reg = await registration()
  if (!reg) throw new PushSetupError('no-worker', 'The app’s background worker is not running.')
  await reg.showNotification('Notifications are on', {
    body: 'This is how StudentHub will reach you when the app is closed.',
    icon: '/icons/icon-dark-192.png',
    badge: '/icons/notification-badge-96.png',
    tag: 'studenthub-sample',
    data: { url: '/settings' },
  })
}

// ── Taps on a notification ────────────────────────────────────────────────

/** Only same-origin paths are followed; anything else opens the centre. */
export function safePushPath(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return PUSH_FALLBACK_URL
  try {
    const url = new URL(raw, window.location.origin)
    if (url.origin !== window.location.origin) return PUSH_FALLBACK_URL
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return PUSH_FALLBACK_URL
  }
}

export interface PushOpen {
  url: string
  notificationId: string | null
}

/**
 * `public/push-handler.js` posts `push:open` to an open window instead of
 * reloading it, so the tap becomes a router navigation. Returns the unregister.
 */
export function listenForPushOpens(handler: (open: PushOpen) => void): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => undefined
  const listener = (event: MessageEvent) => {
    const data = event.data as { type?: unknown; url?: unknown; notificationId?: unknown } | null
    if (!data || data.type !== 'push:open') return
    handler({
      url: safePushPath(data.url),
      notificationId: typeof data.notificationId === 'string' ? data.notificationId : null,
    })
  }
  navigator.serviceWorker.addEventListener('message', listener)
  navigator.serviceWorker.startMessages?.()
  return () => navigator.serviceWorker.removeEventListener('message', listener)
}
