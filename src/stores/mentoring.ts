import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { mentoringApi, type RequestStats } from '@/lib/mentoring-api'
import { readToken } from '@/lib/http'

/**
 * 05-mentoring.md — only the two values that must outlive navigation live here:
 * the request counters (the sidebar badge reads `pendingIncoming`) and the
 * lazily opened `/workspace` socket used by the chat panel. Everything else is
 * page-local. Nothing in this store computes a status: the server already did.
 */
export const useMentoringStore = defineStore('mentoring', () => {
  const stats = ref<RequestStats | null>(null)
  const statsLoading = ref(false)
  const statsFailed = ref(false)

  const pendingIncoming = computed(() => stats.value?.pendingIncoming ?? 0)

  async function loadStats() {
    if (statsLoading.value) return stats.value
    statsLoading.value = true
    statsFailed.value = false
    try {
      stats.value = await mentoringApi.requestStats()
      return stats.value
    } catch {
      statsFailed.value = true
      return null
    } finally {
      statsLoading.value = false
    }
  }

  function reset() {
    stats.value = null
    statsFailed.value = false
    closeChatSocket()
  }

  // Chat socket
  // 09-realtime.md -- one connection per namespace for the whole app, opened
  // lazily by the first chat page. Components subscribe; they never connect.
  type ChatSocket = any
  const socket = ref<ChatSocket | null>(null)
  const connected = ref(false)
  const chatError = ref<string>('')
  let connecting: Promise<ChatSocket | null> | null = null
  let listenersBound = false

  async function chatSocket(): Promise<ChatSocket | null> {
    if (socket.value) return socket.value
    if (connecting) return connecting
    const token = readToken()
    if (!token) return null


    connecting = (async (): Promise<ChatSocket | null> => {
      try {
        const socketModule = await import('socket.io-client')
        const io = socketModule.io
        const base = (import.meta.env.VITE_SOCKET_URL ?? import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(
          /\/+$/,
          '',
        )
        const next = io(`${base}/workspace`, {
          auth: { token },
          transports: ['websocket', 'polling'],
          withCredentials: true,
        })
        next.on('connect', () => {
          connected.value = true
          if (chatError.value === 'auth') chatError.value = ''
        })
        next.on('disconnect', () => {
          connected.value = false
        })
        next.on('auth:expired', () => {
          chatError.value = 'auth'
          connected.value = false
          next.disconnect()
        })
        socket.value = next
        return next
      } catch {
        // The socket is additive: without it the panel uses REST for both
        // reading and sending, which is the documented fallback.
        return null
      } finally {
        connecting = null
      }
    })()

    return connecting
  }

  function bindChatEvents(
    onMessage: (message: unknown) => void,
    onRevoked: (workspaceId: string) => void,
  ) {
    const active = socket.value
    if (!active || listenersBound) return
    active.on('workspace:message:new', onMessage)
    active.on('workspace:revoked', (payload: { workspaceId?: string }) => {
      if (typeof payload?.workspaceId === 'string') onRevoked(payload.workspaceId)
    })
    listenersBound = true
  }

  function unbindChatEvents() {
    const active = socket.value
    if (!active) return
    active.off('workspace:message:new')
    active.off('workspace:revoked')
    listenersBound = false
  }

  function closeChatSocket() {
    if (!socket.value) return
    socket.value.removeAllListeners()
    socket.value.disconnect()
    socket.value = null
    connected.value = false
    listenersBound = false
  }

  return {
    stats,
    statsLoading,
    statsFailed,
    pendingIncoming,
    loadStats,
    reset,
    socket,
    connected,
    chatError,
    chatSocket,
    bindChatEvents,
    unbindChatEvents,
    closeChatSocket,
  }
})




