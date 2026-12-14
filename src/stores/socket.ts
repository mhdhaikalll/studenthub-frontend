import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { io, type Socket } from 'socket.io-client'
import { ApiError, readToken } from '@/lib/http'
import { useAuthStore } from '@/stores/auth'

/**
 * 09-realtime.md §5 — one socket store for the whole app: `/notifications` (when
 * authenticated) and `/workspace` (lazily on the first chat page, closed when the
 * last chat unmounts). Components subscribe here; they never create a socket.
 *
 * The `/workspace` side also guards the room, because a room's membership is
 * checked once at `workspace:join`, not on every message:
 *  - `chatLive` means "subscribed to this room", not "namespace connected";
 *  - the socket reconnects when the stored token changes, since the bearer that
 *    joined the room may belong to a previous session;
 *  - `reconnectCount` increments only on a resume, so a chat knows to refetch.
 */

/**
 * Both namespaces resolve to `io(base + /namespace)`; Socket.IO treats the path after
 * the host as a namespace, so base must be the API origin with no trailing slash.
 * A socket that cannot connect is additive only: REST carries the chat (09-realtime.md §6).
 */
const socketBase = () =>
  (import.meta.env.VITE_SOCKET_URL ?? import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '')

export const useSocketStore = defineStore('socket', () => {
  const auth = useAuthStore()

  const currentToken = () => readToken() ?? ''

  /** 1s → 30s with jitter; never aggressive after a refusal. */
  const reconnect = {
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 30_000,
    randomizationFactor: 0.5,
  }

  // ── /workspace ────────────────────────────────────────────────────────────
  const workspaceSocket = shallowRef<Socket | null>(null)
  const connected = ref(false)
  const joined = ref(false)
  const sessionEnded = ref(false)
  const reconnectCount = ref(0)

  const chatLive = computed(() => connected.value && joined.value)

  let connecting: Promise<Socket | null> | null = null
  let currentRoom: string | null = null
  let everConnected = false
  let roomToken = ''
  const messageListeners = new Set<(raw: unknown) => void>()
  const revokedListeners = new Set<(workspaceId: string) => void>()

  function handleConnect(socket: Socket) {
    connected.value = true
    joined.value = false
    // A resume lost whatever was emitted while the socket was down.
    if (everConnected) reconnectCount.value += 1
    everConnected = true
    // Room authorisation is always explicit, never assumed.
    if (currentRoom) socket.emit('workspace:join', { workspaceId: currentRoom })
  }

  function startWorkspaceSocket(): Promise<Socket | null> {
    if (workspaceSocket.value) return Promise.resolve<Socket | null>(workspaceSocket.value)
    if (connecting) return connecting
    if (!currentToken() || sessionEnded.value) return Promise.resolve<Socket | null>(null)

    connecting = (async (): Promise<Socket | null> => {
      try {
        const socket: Socket = io(`${socketBase()}/workspace`, {
          auth: { token: currentToken() },
          transports: ['websocket', 'polling'],
          withCredentials: true,
          ...reconnect,
        })

        socket.on('connect', () => handleConnect(socket))
        socket.on('disconnect', () => {
          connected.value = false
          joined.value = false
        })
        // A refused handshake or an expired socket credential is not proof of a dead
        // session: a socket host that is unreachable, or a namespace the server has
        // not exposed, refuses the same way. The HTTP layer owns expiry (401), so the
        // socket only ever reports itself as not live.
        socket.on('connect_error', () => {
          connected.value = false
          joined.value = false
        })
        socket.on('workspace:revoked', (payload: { workspaceId?: string } | undefined) => {
          const id = payload?.workspaceId
          if (typeof id !== 'string') return
          if (id === currentRoom) joined.value = false
          for (const listener of revokedListeners) listener(id)
        })
        socket.on('workspace:message:new', (raw: unknown) => {
          for (const listener of messageListeners) listener(raw)
        })

        workspaceSocket.value = socket
        return socket
      } catch {
        // Additive by contract (09-realtime.md §6): REST carries the chat without it.
        return null
      } finally {
        connecting = null
      }
    })()

    return connecting
  }

  /** Subscribes this app to a room. Safe to call again for the same room. */
  async function joinRoom(workspaceId: string): Promise<Socket | null> {
    const socket = await startWorkspaceSocket()
    if (!socket) return null
    if (currentRoom && currentRoom !== workspaceId) {
      socket.emit('workspace:leave', { workspaceId: currentRoom })
    }
    currentRoom = workspaceId
    roomToken = currentToken()
    if (socket.connected) socket.emit('workspace:join', { workspaceId })
    return socket
  }

  /**
   * Cheap liveness for the server's room subscription: at most one message per
   * call, only when the token changed since the room was joined, never on a timer.
   * A reconnect re-joins with the stored token by itself.
   */
  function reviveRoom(socket: Socket | null = workspaceSocket.value): boolean {
    if (!socket || !currentRoom || !socket.connected) return false
    const token = currentToken()
    // A room joined by a previous session must never speak for this one.
    if (!token || token === roomToken) return false
    socket.auth = { token }
    roomToken = token
    socket.disconnect()
    socket.connect()
    return true
  }

  function leaveRoom(workspaceId: string) {
    const socket = workspaceSocket.value
    if (socket && currentRoom === workspaceId) {
      socket.emit('workspace:leave', { workspaceId })
      currentRoom = null
      joined.value = false
    }
  }

  /** The room is considered live once it has acknowledged anything for it. */
  function markActive(workspaceId?: string) {
    if (workspaceId && currentRoom && workspaceId !== currentRoom) return
    if (connected.value && currentRoom) joined.value = true
  }

  /** Registers a chat's listeners; returns the unregister function. */
  function register(handlers: {
    onMessage?: (raw: unknown) => void
    onRevoked?: (workspaceId: string) => void
  }) {
    const message = handlers.onMessage
    const revoked = handlers.onRevoked
    if (message) messageListeners.add(message)
    if (revoked) revokedListeners.add(revoked)
    return () => {
      if (message) messageListeners.delete(message)
      if (revoked) revokedListeners.delete(revoked)
      // The last chat page closed: the lazily opened socket is no longer owed.
      if (messageListeners.size === 0 && revokedListeners.size === 0) closeWorkspaceSocket()
    }
  }

  /** Socket send with an ack. `null` means "socket not live, use REST". */
  function sendMessage(
    workspaceId: string,
    content: string,
    timeoutMs = 8_000,
  ): Promise<{ ok: true; message: unknown } | { ok: false; error: string } | null> {
    const socket = workspaceSocket.value
    if (!socket?.connected || !joined.value) return Promise.resolve(null)
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, error: 'timeout' }), timeoutMs)
      socket.emit(
        'workspace:message',
        { workspaceId, content },
        (reply: { ok?: boolean; error?: string; message?: unknown } | undefined) => {
          clearTimeout(timer)
          if (reply?.ok) resolve({ ok: true, message: reply.message })
          else resolve({ ok: false, error: typeof reply?.error === 'string' ? reply.error : 'rejected' })
        },
      )
    })
  }

  function closeWorkspaceSocket() {
    const socket = workspaceSocket.value
    if (socket) {
      socket.removeAllListeners()
      socket.disconnect()
    }
    workspaceSocket.value = null
    connecting = null
    currentRoom = null
    connected.value = false
    joined.value = false
    everConnected = false
    reconnectCount.value = 0
  }

  // ── /notifications ────────────────────────────────────────────────────────
  // Owned here per 09-realtime.md §5. The notifications module renders it; until
  // then it only keeps the connection open. Like the room socket it never ends a
  // session on its own: a missing namespace or unreachable host must not log out.
  const notificationsSocket = shallowRef<Socket | null>(null)
  let notificationsConnecting: Promise<Socket | null> | null = null
  const notificationListeners = new Set<(raw: unknown) => void>()
  const notificationLive = ref(false)
  /** Increments per resumed connection: whatever arrived while down was lost. */
  const notificationReconnects = ref(0)
  let notificationsEverConnected = false

  /**
   * Subscribes the app to `notification:new`; returns the unregister function.
   * The store does the reading, the store does the counting — this only forwards.
   */
  function subscribeNotifications(listener: (raw: unknown) => void) {
    notificationListeners.add(listener)
    return () => {
      notificationListeners.delete(listener)
    }
  }

  /**
   * `/notifications` is additive exactly like the room socket: a missing
   * namespace, an unreachable host or a refused handshake is a not-live
   * connection, never an ended session. `lib/http` owns expiry (a 401).
   */
  function connectNotifications(): Promise<Socket | null> {
    if (notificationsSocket.value) return Promise.resolve(notificationsSocket.value)
    if (notificationsConnecting) return notificationsConnecting
    if (!currentToken() || sessionEnded.value) return Promise.resolve(null)

    notificationsConnecting = (async (): Promise<Socket | null> => {
      try {
        const socket: Socket = io(`${socketBase()}/notifications`, {
          auth: { token: currentToken() },
          transports: ['websocket', 'polling'],
          withCredentials: true,
          ...reconnect,
        })
        socket.on('connect', () => {
          notificationLive.value = true
          if (notificationsEverConnected) notificationReconnects.value += 1
          notificationsEverConnected = true
        })
        socket.on('disconnect', () => {
          notificationLive.value = false
        })
        socket.on('connect_error', () => {
          notificationLive.value = false
        })
        socket.on('notification:new', (raw: unknown) => {
          for (const listener of notificationListeners) listener(raw)
        })
        notificationsSocket.value = socket
        return socket
      } catch {
        return null
      } finally {
        notificationsConnecting = null
      }
    })()

    return notificationsConnecting
  }

  function disconnectAll() {
    if (notificationsSocket.value) {
      notificationsSocket.value.removeAllListeners()
      notificationsSocket.value.disconnect()
      notificationsSocket.value = null
    }
    notificationsConnecting = null
    notificationLive.value = false
    notificationsEverConnected = false
    notificationReconnects.value = 0
    notificationListeners.clear()
    closeWorkspaceSocket()
    messageListeners.clear()
    revokedListeners.clear()
  }

  // ── session ───────────────────────────────────────────────────────────────
  /**
   * Closes the sockets because the session has already ended. `lib/http` is the
   * single owner of expiry (a 401 calls `expireSession`), so nothing here clears
   * the token; this only stops a dead connection from reporting itself as live.
   */
  function endSession() {
    sessionEnded.value = true
    disconnectAll()
  }

  /**
   * The session is the token itself (read from storage, not mirrored in state), so
   * this watches the token rather than the computed `isAuthenticated`: a fresh
   * sign-in opens the notification socket, and a sign-out closes both sockets even
   * if the previous value was never computed.
   */
  watch(
    () => auth.token,
    (token) => {
      if (token) {
        sessionEnded.value = false
        void connectNotifications()
        return
      }
      // Logout (or a lost session) closes both connections and clears the stores.
      disconnectAll()
    },
    { immediate: true },
  )

  return {
    workspaceSocket,
    connected,
    joined,
    chatLive,
    reconnectCount,
    joinRoom,
    leaveRoom,
    reviveRoom,
    markActive,
    register,
    sendMessage,
    closeWorkspaceSocket,
    endSession,
    notificationsSocket,
    connectNotifications,
    subscribeNotifications,
    notificationLive,
    notificationReconnects,
    disconnectAll,
  }
})

/** The socket contract names this file `stores/socket.ts`; one store, one name. */
export { useSocketStore as useWorkspaceSocketStore }

/** A named failure for the chat, instead of guessing what went wrong. */
export function describeChatFailure(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return 'The server could not be reached. Your draft is kept.'
    if (error.status === 429) return 'Slow down: 30 messages a minute. Your draft is kept.'
    if (error.status === 403) return 'This group is read-only right now.'
    if (error.status === 404) return 'You no longer have access to this group.'
    if (error.status === 400) return 'That message could not be sent. Keep it under 4,000 characters.'
    return error.message
  }
  return 'The message was not sent. Try again.'
}
