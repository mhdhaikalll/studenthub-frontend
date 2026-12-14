import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import {
  CHAT_MESSAGE_MAX,
  ChatApiError,
  chatApi,
  streamChat,
  type ChatCitation,
  type ChatEvent,
} from '@/lib/chat-api'
import { ApiError } from '@/lib/http'
import { usersApi } from '@/lib/users-api'
import { useAuthStore } from '@/stores/auth'

export type ConfirmState = 'pending' | 'working' | 'done' | 'cancelled' | 'expired' | 'failed'

export interface ChatConfirm {
  toolCallId: string
  tool: string
  humanSummary: string
  state: ConfirmState
  /** A sentence for the student when the state needs explaining. */
  note: string | null
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  citations: ChatCitation[]
  /** What the assistant is doing right now, before its first word arrives. */
  activity: string | null
  status: 'streaming' | 'done' | 'stopped' | 'error'
  error: { code: string; userMessage: string } | null
  confirm: ChatConfirm | null
}

/** The session id survives a reload so the conversation can be rehydrated. */
const SESSION_KEY = 'studenthub.chat.session'

const TOOL_ACTIVITY: Record<string, string> = {
  search_resources: 'Searching the library…',
  get_resource: 'Opening a resource…',
  get_resource_text: 'Reading a file…',
  search_discussions: 'Searching discussions…',
  get_discussion: 'Reading a discussion…',
  get_discussion_comments: 'Reading the replies…',
  find_mentors: 'Looking for mentors…',
  recommend_mentors: 'Looking for mentors…',
  mentor_availability: 'Checking availability…',
  my_profile: 'Checking your profile…',
  my_agenda: 'Checking your planner…',
  my_notifications: 'Checking your notifications…',
  my_mentoring: 'Checking your mentoring spaces…',
}

function readStoredSession(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
}

function writeStoredSession(id: string | null) {
  try {
    if (id) sessionStorage.setItem(SESSION_KEY, id)
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {
    /* storage unavailable; the conversation just will not survive a reload */
  }
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

export const useChatStore = defineStore('chat', () => {
  const auth = useAuthStore()

  const open = ref(false)
  const messages = ref<ChatMessage[]>([])
  const sessionId = ref<string | null>(readStoredSession())
  const streaming = ref(false)
  /** A reply finished while the panel was closed. */
  const unread = ref(false)
  /** Epoch ms until which the service asked us not to send another turn. */
  const retryAt = ref<number | null>(null)

  let controller: AbortController | null = null
  let turnId: string | null = null
  let hydrated = false
  let generation = 0

  const canSend = computed(() => !streaming.value)
  const isEmpty = computed(() => messages.value.length === 0)

  function setSession(id: string | null) {
    sessionId.value = id
    writeStoredSession(id)
  }

  function find(id: string): ChatMessage | undefined {
    return messages.value.find((message) => message.id === id)
  }

  function toggle(next = !open.value) {
    open.value = next
    if (next) {
      unread.value = false
      void rehydrate()
    }
  }

  /**
   * After a reload the session id is still known but the messages are not.
   * An expired or foreign session is not an error worth showing: the student
   * just starts a fresh conversation.
   */
  async function rehydrate() {
    if (hydrated || !sessionId.value || messages.value.length || streaming.value) {
      hydrated = true
      return
    }
    hydrated = true
    const id = sessionId.value
    const mine = generation
    try {
      const restored = await chatApi.session(id)
      if (mine !== generation || messages.value.length) return
      messages.value = restored.turns.map((turn) => ({
        id: newId(),
        role: turn.role,
        text: turn.text,
        citations: [],
        activity: null,
        status: 'done',
        error: null,
        confirm: null,
      }))
    } catch (caught) {
      if (mine !== generation) return
      if (caught instanceof ChatApiError && [403, 404, 409].includes(caught.status)) setSession(null)
    }
  }

  /**
   * The chatbot checks the token with its own copy of the signing secret. If
   * that copy is wrong, it rejects tokens the API still accepts, and signing
   * the student out would be the wrong response. The API decides: its 401 goes
   * through the app's one global handler, its success means the fault is ours.
   */
  async function confirmSessionEnded(): Promise<string> {
    try {
      await usersApi.me()
      return 'The assistant could not verify your sign-in. Try again in a moment.'
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        return 'Your session ended. Sign in to continue.'
      }
      return 'The assistant could not verify your sign-in. Try again in a moment.'
    }
  }

  function startCooldown(seconds: number | null) {
    retryAt.value = Date.now() + (seconds && seconds > 0 ? seconds : 30) * 1000
  }

  async function fail(message: ChatMessage, code: string, userMessage: string, retryAfter: number | null = null) {
    // The state changes at once; only the wording waits on the API check, so
    // the message is never briefly shown as finished.
    if (code === 'BUDGET_EXCEEDED' || code === 'THROTTLED') startCooldown(retryAfter)
    message.status = 'error'
    message.activity = null
    message.error = { code, userMessage }
    if (code === 'AUTH_EXPIRED') {
      const shown = await confirmSessionEnded()
      if (message.error) message.error.userMessage = shown
    }
  }

  function apply(message: ChatMessage, event: ChatEvent) {
    switch (event.type) {
      case 'retrieving':
        message.activity = 'Searching StudentHub…'
        break
      case 'tool_call':
        message.activity = TOOL_ACTIVITY[event.tool] ?? 'Working…'
        break
      case 'delta':
        // `replace`: the model spoke before a tool call; that was thinking out
        // loud, not the answer, so the real answer must not be appended to it.
        message.text = event.replace ? event.text : message.text + event.text
        message.activity = null
        break
      case 'citation':
        if (!message.citations.some((c) => c.kind === event.kind && c.id === event.id)) {
          const { type: _type, ...citation } = event
          message.citations.push(citation)
        }
        break
      case 'confirm_required':
        message.confirm = {
          toolCallId: event.toolCallId,
          tool: event.tool,
          humanSummary: event.humanSummary,
          state: 'pending',
          note: null,
        }
        message.activity = null
        break
      case 'done':
        message.status = 'done'
        message.activity = null
        break
      case 'error':
        // Handled by the caller: it may need to ask the API about the session.
        break
    }
  }

  async function send(raw: string): Promise<boolean> {
    const text = raw.trim()
    if (!text || text.length > CHAT_MESSAGE_MAX || streaming.value || !auth.isAuthenticated) return false
    if (retryAt.value && Date.now() < retryAt.value) return false

    retryAt.value = null
    hydrated = true
    messages.value.push({
      id: newId(),
      role: 'user',
      text,
      citations: [],
      activity: null,
      status: 'done',
      error: null,
      confirm: null,
    })
    const replyId = newId()
    messages.value.push({
      id: replyId,
      role: 'assistant',
      text: '',
      citations: [],
      activity: 'Thinking…',
      status: 'streaming',
      error: null,
      confirm: null,
    })

    const mine = generation
    const own = new AbortController()
    controller = own
    turnId = null
    streaming.value = true
    // Read through the reactive array so every write below is tracked.
    const reply = () => find(replyId)

    const run = (withSession: string | null) =>
      streamChat(
        { message: text, sessionId: withSession, signal: own.signal },
        {
          onOpen: (opened) => {
            if (mine !== generation) return
            turnId = opened.turnId
            if (opened.sessionId) setSession(opened.sessionId)
          },
          onEvent: (event) => {
            const target = reply()
            if (!target || mine !== generation) return
            if (event.type === 'error') {
              void fail(target, event.code, event.userMessage)
              return
            }
            apply(target, event)
          },
        },
      )

    try {
      try {
        await run(sessionId.value)
      } catch (caught) {
        // A stored conversation that is not this user's (a shared browser, or a
        // sign-out that left it behind) is not worth an error: start a new one.
        if (caught instanceof ChatApiError && caught.status === 403 && sessionId.value) {
          setSession(null)
          await run(null)
        } else {
          throw caught
        }
      }
      const target = reply()
      if (target && mine === generation && target.status === 'streaming') {
        // Ended by the caller (Stop), with whatever had arrived kept.
        target.status = own.signal.aborted ? 'stopped' : 'done'
        target.activity = null
      }
    } catch (caught) {
      const target = reply()
      if (target && mine === generation) {
        if (caught instanceof ChatApiError) {
          await fail(target, caught.code, caught.message, caught.retryAfter)
        } else {
          await fail(target, 'UPSTREAM_UNAVAILABLE', 'Something went wrong. Try again.')
        }
      }
    } finally {
      if (mine === generation) {
        streaming.value = false
        controller = null
        turnId = null
        if (!open.value) unread.value = true
      }
    }
    return true
  }

  /** Ends the turn in flight. Words already on screen stay; the server is told too. */
  function stop() {
    if (!streaming.value) return
    const id = turnId
    controller?.abort()
    if (id) void chatApi.cancel(id).catch(() => undefined)
  }

  /** Re-asks the last question after a failed turn. */
  async function retry() {
    if (streaming.value) return
    const last = messages.value[messages.value.length - 1]
    const before = messages.value[messages.value.length - 2]
    if (!last || last.role !== 'assistant' || last.status !== 'error' || before?.role !== 'user') return
    const text = before.text
    messages.value.splice(messages.value.length - 2, 2)
    await send(text)
  }

  /**
   * Approve or cancel a proposed write. Nothing happens until the student
   * chooses: the service holds the call and runs it, once, only on approval.
   */
  async function resolveConfirm(messageId: string, approved: boolean) {
    const message = find(messageId)
    const card = message?.confirm
    if (!card || card.state !== 'pending' || !sessionId.value) return

    card.state = 'working'
    card.note = null
    try {
      const outcome = await chatApi.confirm({ sessionId: sessionId.value, toolCallId: card.toolCallId, approved })
      card.state = outcome.executed ? 'done' : 'cancelled'
    } catch (caught) {
      if (!(caught instanceof ChatApiError)) {
        card.state = 'pending'
        card.note = 'Something went wrong. Try again.'
        return
      }
      if (caught.code === 'AUTH_EXPIRED') {
        card.state = 'pending'
        card.note = await confirmSessionEnded()
      } else if (caught.status === 409) {
        card.state = 'expired'
        card.note = 'That request expired. Ask the assistant again.'
      } else if (caught.status === 0 || caught.status >= 500 || caught.status === 429) {
        // Nothing was claimed, so the same button can be pressed again.
        card.state = 'pending'
        card.note = caught.message
      } else {
        card.state = 'failed'
        card.note = caught.message
      }
    }
  }

  /** Discards the conversation here and on the server. */
  async function newChat() {
    const id = sessionId.value
    stop()
    clear()
    if (id) void chatApi.discard(id).catch(() => undefined)
  }

  function clear() {
    generation += 1
    controller?.abort()
    controller = null
    turnId = null
    streaming.value = false
    messages.value = []
    unread.value = false
    retryAt.value = null
    hydrated = true
    setSession(null)
  }

  /** Signing out, or signing in as someone else, leaves nothing behind. */
  function reset() {
    clear()
    open.value = false
    hydrated = false
  }

  watch(
    () => auth.token,
    (next, previous) => {
      if (next !== previous) reset()
    },
  )

  return {
    open,
    messages,
    sessionId,
    streaming,
    unread,
    retryAt,
    canSend,
    isEmpty,
    toggle,
    send,
    stop,
    retry,
    resolveConfirm,
    newChat,
    reset,
  }
})
