import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { ChatApiError, type ChatEvent } from '@/lib/chat-api'
import { ApiError } from '@/lib/http'

type Call = (...args: unknown[]) => Promise<unknown>
const streamChat = vi.fn<(input: { signal: AbortSignal; sessionId?: string | null }, handlers: Handlers) => Promise<void>>()
const confirm = vi.fn<Call>()
const cancel = vi.fn<Call>()
const session = vi.fn<Call>()
const discard = vi.fn<Call>()
const me = vi.fn<Call>()

vi.mock('@/lib/chat-api', async (original) => ({
  ...(await original<typeof import('@/lib/chat-api')>()),
  streamChat: (input: Parameters<typeof streamChat>[0], handlers: Parameters<typeof streamChat>[1]) => streamChat(input, handlers),
  chatApi: {
    confirm: (...args: unknown[]) => confirm(...args),
    cancel: (...args: unknown[]) => cancel(...args),
    session: (...args: unknown[]) => session(...args),
    discard: (...args: unknown[]) => discard(...args),
  },
}))
vi.mock('@/lib/users-api', () => ({ usersApi: { me: () => me() } }))

import { useAuthStore } from '@/stores/auth'
import { useChatStore } from '@/stores/chat'

type Handlers = { onOpen?: (open: { sessionId: string | null; turnId: string | null }) => void; onEvent: (event: ChatEvent) => void }

/** A turn that opens with the given ids and plays the events. */
function turn(events: ChatEvent[], open = { sessionId: 's1', turnId: 't1' }) {
  streamChat.mockImplementationOnce(async (_input: unknown, handlers: Handlers) => {
    handlers.onOpen?.(open)
    for (const event of events) handlers.onEvent(event)
  })
}

const done: ChatEvent = { type: 'done', usage: { input_tokens: 0, output_tokens: 0, tool_calls: 0, ms: 1 } }

function signedIn() {
  const auth = useAuthStore()
  auth.token = 'jwt'
  return auth
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  vi.clearAllMocks()
  setActivePinia(createPinia())
  cancel.mockResolvedValue(undefined)
  discard.mockResolvedValue(undefined)
})

describe('send', () => {
  it('streams deltas into one assistant message and remembers the session', async () => {
    signedIn()
    const chat = useChatStore()
    turn([
      { type: 'retrieving', query: 'x' },
      { type: 'delta', text: 'Hello ', replace: false },
      { type: 'delta', text: 'there', replace: false },
      done,
    ])

    await chat.send('  hi  ')

    expect(chat.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'hi'],
      ['assistant', 'Hello there'],
    ])
    expect(chat.messages[1]!.status).toBe('done')
    expect(chat.sessionId).toBe('s1')
    expect(sessionStorage.getItem('studenthub.chat.session')).toBe('s1')
    expect(chat.streaming).toBe(false)
  })

  it('replaces earlier text when the service says the first words were not the answer', async () => {
    signedIn()
    const chat = useChatStore()
    turn([
      { type: 'delta', text: 'Let me look that up.', replace: false },
      { type: 'delta', text: 'You have 4 points.', replace: true },
      done,
    ])
    await chat.send('points?')
    expect(chat.messages[1]!.text).toBe('You have 4 points.')
  })

  it('collects each citation once', async () => {
    signedIn()
    const chat = useChatStore()
    const citation = { type: 'citation', kind: 'resource', id: 'r1', title: 'Notes', url: '/resources/r1' } as const
    turn([citation, citation, done])
    await chat.send('notes')
    expect(chat.messages[1]!.citations).toHaveLength(1)
  })

  it('ignores a send while a turn is running, and an empty or over-long one', async () => {
    signedIn()
    const chat = useChatStore()
    let release!: () => void
    streamChat.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)))
    const first = chat.send('one')
    await nextTick()

    expect(await chat.send('two')).toBe(false)
    expect(await chat.send('   ')).toBe(false)
    release()
    await first
    expect(await chat.send('x'.repeat(4001))).toBe(false)
    expect(streamChat).toHaveBeenCalledTimes(1)
  })

  it('does nothing when signed out', async () => {
    const chat = useChatStore()
    expect(await chat.send('hi')).toBe(false)
    expect(streamChat).not.toHaveBeenCalled()
  })

  it('shows a service error on the reply and keeps the question', async () => {
    signedIn()
    const chat = useChatStore()
    turn([{ type: 'error', code: 'TOOL_TIMEOUT', userMessage: 'That took too long.' }])
    await chat.send('slow')
    expect(chat.messages[1]).toMatchObject({ status: 'error', error: { code: 'TOOL_TIMEOUT', userMessage: 'That took too long.' } })
    expect(chat.messages[0]!.text).toBe('slow')
  })

  it('retry asks the same question again in place of the failed pair', async () => {
    signedIn()
    const chat = useChatStore()
    turn([{ type: 'error', code: 'TOOL_TIMEOUT', userMessage: 'Slow.' }])
    await chat.send('question')
    turn([{ type: 'delta', text: 'Answer', replace: false }, done])
    await chat.retry()

    expect(chat.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'question'],
      ['assistant', 'Answer'],
    ])
  })

  it('starts a cooldown from Retry-After on a 429', async () => {
    signedIn()
    const chat = useChatStore()
    streamChat.mockRejectedValueOnce(new ChatApiError(429, 'BUDGET_EXCEEDED', 'Wait.', 20))
    const before = Date.now()
    await chat.send('hi')
    expect(chat.retryAt).toBeGreaterThanOrEqual(before + 20_000)
    expect(await chat.send('again')).toBe(false)
  })

  it('quietly starts a new conversation when the stored one is not this user’s', async () => {
    signedIn()
    sessionStorage.setItem('studenthub.chat.session', 'someone-elses')
    setActivePinia(createPinia())
    signedIn()
    const chat = useChatStore()
    streamChat.mockRejectedValueOnce(new ChatApiError(403, 'FORBIDDEN', 'Not yours.'))
    turn([{ type: 'delta', text: 'Hi', replace: false }, done], { sessionId: 'fresh', turnId: 't' })

    await chat.send('hello')

    expect(streamChat).toHaveBeenCalledTimes(2)
    expect(streamChat.mock.calls[1]![0].sessionId).toBeNull()
    expect(chat.messages[1]).toMatchObject({ text: 'Hi', status: 'done', error: null })
    expect(chat.sessionId).toBe('fresh')
  })

  it('marks the reply unread when it finishes with the panel closed', async () => {
    signedIn()
    const chat = useChatStore()
    turn([done])
    await chat.send('hi')
    expect(chat.unread).toBe(true)
    chat.toggle(true)
    expect(chat.unread).toBe(false)
  })
})

describe('session ended', () => {
  it('asks the API before concluding: a 401 there ends the session', async () => {
    signedIn()
    const chat = useChatStore()
    me.mockRejectedValueOnce(new ApiError(401, 'Unauthorized'))
    turn([{ type: 'error', code: 'AUTH_EXPIRED', userMessage: 'x' }])
    await chat.send('hi')
    await vi.waitFor(() => expect(chat.messages[1]!.error?.userMessage).toMatch(/sign in/i))
  })

  it('does not blame the user when the API still accepts the token', async () => {
    signedIn()
    const chat = useChatStore()
    me.mockResolvedValueOnce({})
    turn([{ type: 'error', code: 'AUTH_EXPIRED', userMessage: 'x' }])
    await chat.send('hi')
    await vi.waitFor(() => expect(chat.messages[1]!.error?.userMessage).toMatch(/could not verify/i))
    expect(chat.messages[1]!.error?.userMessage).not.toMatch(/sign in to continue/i)
  })
})

describe('approvals', () => {
  async function proposed() {
    signedIn()
    const chat = useChatStore()
    turn([
      { type: 'confirm_required', toolCallId: 'c1', tool: 'create_task', args: {}, humanSummary: "Create task 'Lab'?" },
      done,
    ])
    await chat.send('add a task')
    return chat
  }

  it('shows the proposal and runs nothing until the student decides', async () => {
    const chat = await proposed()
    expect(chat.messages[1]!.confirm).toMatchObject({ state: 'pending', humanSummary: "Create task 'Lab'?" })
    expect(confirm).not.toHaveBeenCalled()
  })

  it('approve sends the session, the call and approved: true', async () => {
    const chat = await proposed()
    confirm.mockResolvedValueOnce({ executed: true, data: {} })
    await chat.resolveConfirm(chat.messages[1]!.id, true)
    expect(confirm).toHaveBeenCalledWith({ sessionId: 's1', toolCallId: 'c1', approved: true })
    expect(chat.messages[1]!.confirm!.state).toBe('done')
  })

  it('cancel sends approved: false and ends as cancelled', async () => {
    const chat = await proposed()
    confirm.mockResolvedValueOnce({ executed: false })
    await chat.resolveConfirm(chat.messages[1]!.id, false)
    expect(confirm).toHaveBeenCalledWith({ sessionId: 's1', toolCallId: 'c1', approved: false })
    expect(chat.messages[1]!.confirm!.state).toBe('cancelled')
  })

  it('cannot be decided twice', async () => {
    const chat = await proposed()
    confirm.mockResolvedValue({ executed: true, data: {} })
    await chat.resolveConfirm(chat.messages[1]!.id, true)
    await chat.resolveConfirm(chat.messages[1]!.id, true)
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('a 409 means it expired, with no way to press the button again', async () => {
    const chat = await proposed()
    confirm.mockRejectedValueOnce(new ChatApiError(409, 'VALIDATION', 'That approval has expired. Ask again.'))
    await chat.resolveConfirm(chat.messages[1]!.id, true)
    expect(chat.messages[1]!.confirm).toMatchObject({ state: 'expired' })
  })

  it('a rejected write (422) is final and says why', async () => {
    const chat = await proposed()
    confirm.mockRejectedValueOnce(new ChatApiError(422, 'VALIDATION', 'Title is too long.'))
    await chat.resolveConfirm(chat.messages[1]!.id, true)
    expect(chat.messages[1]!.confirm).toMatchObject({ state: 'failed', note: 'Title is too long.' })
  })

  it('a network failure leaves the buttons available, since nothing was claimed', async () => {
    const chat = await proposed()
    confirm.mockRejectedValueOnce(new ChatApiError(0, 'UPSTREAM_UNAVAILABLE', 'Could not be reached.'))
    await chat.resolveConfirm(chat.messages[1]!.id, true)
    expect(chat.messages[1]!.confirm).toMatchObject({ state: 'pending', note: 'Could not be reached.' })
  })
})

describe('stop, new chat and reset', () => {
  it('stop aborts the request, tells the server, and keeps the words so far', async () => {
    signedIn()
    const chat = useChatStore()
    streamChat.mockImplementationOnce(async (input: { signal: AbortSignal }, handlers: Handlers) => {
      handlers.onOpen?.({ sessionId: 's1', turnId: 't9' })
      handlers.onEvent({ type: 'delta', text: 'partial', replace: false })
      await new Promise<void>((resolve) => input.signal.addEventListener('abort', () => resolve()))
    })
    const running = chat.send('long one')
    await nextTick()
    chat.stop()
    await running

    expect(cancel).toHaveBeenCalledWith('t9')
    expect(chat.messages[1]).toMatchObject({ text: 'partial', status: 'stopped' })
    expect(chat.streaming).toBe(false)
  })

  it('new chat empties the panel and discards the conversation on the server', async () => {
    signedIn()
    const chat = useChatStore()
    turn([{ type: 'delta', text: 'a', replace: false }, done])
    await chat.send('hi')
    await chat.newChat()

    expect(chat.messages).toEqual([])
    expect(chat.sessionId).toBeNull()
    expect(sessionStorage.getItem('studenthub.chat.session')).toBeNull()
    expect(discard).toHaveBeenCalledWith('s1')
  })

  it('wipes the conversation when the session token changes (sign-out, or another user)', async () => {
    const auth = signedIn()
    const chat = useChatStore()
    turn([{ type: 'delta', text: 'private', replace: false }, done])
    await chat.send('hi')
    chat.toggle(true)

    auth.token = null
    await nextTick()

    expect(chat.messages).toEqual([])
    expect(chat.sessionId).toBeNull()
    expect(chat.open).toBe(false)
    expect(sessionStorage.getItem('studenthub.chat.session')).toBeNull()
  })

  it('a reply that lands after a sign-out is discarded, not shown to the next user', async () => {
    const auth = signedIn()
    const chat = useChatStore()
    let play!: (handlers: Handlers) => void
    streamChat.mockImplementationOnce((_input: unknown, handlers: Handlers) => new Promise<void>((resolve) => {
      play = (h) => {
        h.onOpen?.({ sessionId: 'old', turnId: 't' })
        h.onEvent({ type: 'delta', text: 'for the previous user', replace: false })
        resolve()
      }
      void handlers
    }))
    const running = chat.send('hi')
    await nextTick()
    const handlers = streamChat.mock.calls[0]![1] as Handlers

    auth.token = null
    await nextTick()
    play(handlers)
    await running

    expect(chat.messages).toEqual([])
    expect(chat.sessionId).toBeNull()
  })
})

describe('rehydrate', () => {
  it('restores the turns of a stored session when the panel opens', async () => {
    sessionStorage.setItem('studenthub.chat.session', 's1')
    signedIn()
    const chat = useChatStore()
    session.mockResolvedValueOnce({
      sessionId: 's1',
      turns: [
        { role: 'user', text: 'hi' },
        { role: 'assistant', text: 'hello' },
      ],
    })
    chat.toggle(true)
    await vi.waitFor(() => expect(chat.messages).toHaveLength(2))
    expect(chat.messages.map((m) => m.text)).toEqual(['hi', 'hello'])
  })

  it('forgets a session the service no longer has', async () => {
    sessionStorage.setItem('studenthub.chat.session', 'gone')
    signedIn()
    const chat = useChatStore()
    session.mockRejectedValueOnce(new ChatApiError(404, 'NOT_FOUND', 'Expired.'))
    chat.toggle(true)
    await vi.waitFor(() => expect(chat.sessionId).toBeNull())
    expect(chat.messages).toEqual([])
  })
})
