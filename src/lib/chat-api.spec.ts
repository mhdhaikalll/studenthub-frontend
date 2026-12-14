import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ChatApiError,
  chatApi,
  companionApi,
  createSseParser,
  readChatError,
  streamChat,
  toChatEvent,
  type ChatEvent,
  type StreamOpen,
} from '@/lib/chat-api'
import { TOKEN_KEY } from '@/lib/http'

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify({ name: event, ...(data as object) })}\n\n`

function streamOf(chunks: string[], headers: Record<string, string> = {}, status = 200): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(body, { status, headers: { 'Content-Type': 'text/event-stream', ...headers } })
}

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

async function collect(chunks: string[]): Promise<ChatEvent[]> {
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(streamOf(chunks)))
  const events: ChatEvent[] = []
  await streamChat({ message: 'hi' }, { onEvent: (event) => events.push(event) })
  return events
}

beforeEach(() => {
  localStorage.setItem(TOKEN_KEY, 'jwt-123')
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('createSseParser', () => {
  it('emits one frame per blank line', () => {
    const parser = createSseParser()
    expect(parser.push('event: delta\ndata: {"a":1}\n\nevent: done\ndata: {}\n\n')).toEqual([
      { event: 'delta', data: '{"a":1}' },
      { event: 'done', data: '{}' },
    ])
  })

  it('holds a frame that a chunk cut in half', () => {
    const parser = createSseParser()
    expect(parser.push('event: delta\ndata: {"te')).toEqual([])
    expect(parser.push('xt":"hi"}\n\n')).toEqual([{ event: 'delta', data: '{"text":"hi"}' }])
  })

  it('survives a CRLF split between chunks', () => {
    const parser = createSseParser()
    expect(parser.push('event: delta\r\ndata: 1\r')).toEqual([])
    expect(parser.push('\n\r\n')).toEqual([{ event: 'delta', data: '1' }])
  })

  it('joins multi-line data and ignores comment keep-alives', () => {
    const parser = createSseParser()
    expect(parser.push(': ping\n\nevent: x\ndata: a\ndata: b\n\n')).toEqual([{ event: 'x', data: 'a\nb' }])
  })

  it('flushes a final frame that never got its blank line', () => {
    const parser = createSseParser()
    expect(parser.push('event: done\ndata: {}')).toEqual([])
    expect(parser.flush()).toEqual([{ event: 'done', data: '{}' }])
  })
})

describe('toChatEvent', () => {
  it('reads the tool name from `tool`, because `name` is the discriminator on the wire', () => {
    expect(toChatEvent({ event: 'tool_call', data: '{"name":"tool_call","tool":"search_resources","args":{"q":"x"}}' })).toEqual({
      type: 'tool_call',
      tool: 'search_resources',
      args: { q: 'x' },
    })
  })

  it('defaults `replace` to false and reads it when true', () => {
    expect(toChatEvent({ event: 'delta', data: '{"text":"a"}' })).toEqual({ type: 'delta', text: 'a', replace: false })
    expect(toChatEvent({ event: 'delta', data: '{"text":"a","replace":true}' })).toEqual({
      type: 'delta',
      text: 'a',
      replace: true,
    })
  })

  it('drops citations of an unknown kind or without an id', () => {
    expect(toChatEvent({ event: 'citation', data: '{"kind":"user","id":"1","title":"x","url":"/"}' })).toBeNull()
    expect(toChatEvent({ event: 'citation', data: '{"kind":"resource","title":"x","url":"/"}' })).toBeNull()
  })

  it('ignores unknown events and unreadable payloads', () => {
    expect(toChatEvent({ event: 'surprise', data: '{}' })).toBeNull()
    expect(toChatEvent({ event: 'delta', data: 'not json' })).toBeNull()
  })

  it('requires a toolCallId on a confirmation', () => {
    expect(toChatEvent({ event: 'confirm_required', data: '{"tool":"create_task","humanSummary":"x"}' })).toBeNull()
  })
})

describe('readChatError', () => {
  it('reads FastAPI `detail`', () => {
    const error = readChatError(429, { detail: { code: 'BUDGET_EXCEEDED', userMessage: 'Slow down.' } }, '12')
    expect(error).toMatchObject({ status: 429, code: 'BUDGET_EXCEEDED', message: 'Slow down.', retryAfter: 12 })
  })

  it('reads the catch-all 500 shape', () => {
    expect(readChatError(500, { code: 'UPSTREAM_UNAVAILABLE', userMessage: 'Broke.' }, null).message).toBe('Broke.')
  })

  it('reads a rejected write', () => {
    const error = readChatError(422, { ok: false, error: { code: 'VALIDATION', userMessage: 'Title is too long.' } }, null)
    expect(error).toMatchObject({ code: 'VALIDATION', message: 'Title is too long.' })
  })

  it('maps a bare 401 (no userMessage) to a session-ended code with readable copy', () => {
    const error = readChatError(401, { detail: { code: 'AUTH_EXPIRED', reason: 'expired' } }, null)
    expect(error.code).toBe('AUTH_EXPIRED')
    expect(error.message).toMatch(/sign in/i)
  })

  it('never surfaces FastAPI validation detail to the student', () => {
    const error = readChatError(422, { detail: [{ loc: ['body', 'message'], msg: 'String should have at most 4000 characters' }] }, null)
    expect(error.message).not.toMatch(/String should/)
  })

  it('ignores a non-numeric Retry-After', () => {
    expect(readChatError(429, {}, 'soon').retryAfter).toBeNull()
  })
})

describe('streamChat', () => {
  it('sends the bearer token and the message, and omits an unknown session', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(streamOf([frame('done', { usage: {} })]))
    vi.stubGlobal('fetch', fetchMock)
    await streamChat({ message: 'hello' }, { onEvent: () => undefined })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://localhost:4000/chat')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-123')
    expect((init.headers as Record<string, string>).Accept).toBe('text/event-stream')
    expect(JSON.parse(init.body as string)).toEqual({ message: 'hello' })
  })

  it('sends the session id when there is one', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(streamOf([frame('done', { usage: {} })]))
    vi.stubGlobal('fetch', fetchMock)
    await streamChat({ message: 'hello', sessionId: 's1' }, { onEvent: () => undefined })
    expect(JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string)).toEqual({
      message: 'hello',
      sessionId: 's1',
    })
  })

  it('reports the session and turn ids from the response headers', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(streamOf([frame('done', { usage: {} })], { 'X-Session-Id': 's9', 'X-Turn-Id': 't9' })))
    const onOpen = vi.fn<(open: StreamOpen) => void>()
    await streamChat({ message: 'x' }, { onOpen, onEvent: () => undefined })
    expect(onOpen).toHaveBeenCalledWith({ sessionId: 's9', turnId: 't9' })
  })

  it('delivers events in order, with a multi-byte character cut across chunks', async () => {
    const encoder = new TextEncoder()
    const bytes = encoder.encode(frame('delta', { text: 'café ☕' }) + frame('done', { usage: { ms: 5 } }))
    const cut = bytes.indexOf(0xe2) + 1 // inside the three-byte "☕"
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut))
        controller.enqueue(bytes.slice(cut))
        controller.close()
      },
    })
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })))

    const events: ChatEvent[] = []
    await streamChat({ message: 'x' }, { onEvent: (event) => events.push(event) })
    expect(events.map((e) => e.type)).toEqual(['delta', 'done'])
    expect(events[0]).toMatchObject({ text: 'café ☕' })
  })

  it('stops reading at the first terminal event', async () => {
    const events = await collect([
      frame('error', { code: 'TOOL_TIMEOUT', userMessage: 'Too slow.' }),
      frame('delta', { text: 'late' }),
    ])
    expect(events).toEqual([{ type: 'error', code: 'TOOL_TIMEOUT', userMessage: 'Too slow.' }])
  })

  it('turns a stream that closes without done into an error, so the UI never hangs', async () => {
    const events = await collect([frame('delta', { text: 'half an ans' })])
    expect(events.map((e) => e.type)).toEqual(['delta', 'error'])
    expect(events[1]).toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' })
  })

  it('rejects with the service error before a stream opens', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(json({ detail: { code: 'BUDGET_EXCEEDED', userMessage: 'Wait.' } }, 429, { 'Retry-After': '20' })),
    )
    await expect(streamChat({ message: 'x' }, { onEvent: () => undefined })).rejects.toMatchObject({
      status: 429,
      code: 'BUDGET_EXCEEDED',
      retryAfter: 20,
    })
  })

  it('does not treat a 401 as a global logout by itself', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(json({ detail: { code: 'AUTH_EXPIRED' } }, 401)))
    await expect(streamChat({ message: 'x' }, { onEvent: () => undefined })).rejects.toBeInstanceOf(ChatApiError)
    // The chatbot may be wrong about the token; the store asks the API before ending the session.
    expect(localStorage.getItem(TOKEN_KEY)).toBe('jwt-123')
  })

  it('maps a network failure to a readable error', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(streamChat({ message: 'x' }, { onEvent: () => undefined })).rejects.toMatchObject({
      status: 0,
      code: 'UPSTREAM_UNAVAILABLE',
    })
  })

  it('ends quietly when the caller aborts mid-stream', async () => {
    const controller = new AbortController()
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        stream.enqueue(new TextEncoder().encode(frame('delta', { text: 'a' })))
        // never closes: the caller aborts instead
      },
      cancel() {},
    })
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })))

    const events: ChatEvent[] = []
    const run = streamChat(
      { message: 'x', signal: controller.signal },
      {
        onEvent: (event) => {
          events.push(event)
          controller.abort()
        },
      },
    )
    // Aborting a pending read must not surface as an error event.
    await Promise.race([run, new Promise((resolve) => setTimeout(resolve, 200))])
    expect(events.map((e) => e.type)).toEqual(['delta'])
  })
})

describe('chatApi', () => {
  it('confirm reports an executed write', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(json({ ok: true, data: { id: 'task1' }, meta: { created: true } }, 200)))
    await expect(chatApi.confirm({ sessionId: 's', toolCallId: 'c', approved: true })).resolves.toEqual({
      executed: true,
      data: { id: 'task1' },
    })
  })

  it('confirm reports a rejection as not executed', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(json({ approved: false, executed: false }, 200)))
    await expect(chatApi.confirm({ sessionId: 's', toolCallId: 'c', approved: false })).resolves.toEqual({ executed: false })
  })

  it.each([
    [403, 'FORBIDDEN'],
    [409, 'VALIDATION'],
  ])('confirm surfaces a %i as a ChatApiError', async (status, code) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(json({ detail: { code, userMessage: 'No.' } }, status)))
    await expect(chatApi.confirm({ sessionId: 's', toolCallId: 'c', approved: true })).rejects.toMatchObject({ status, code })
  })

  it('session keeps only readable user and assistant turns', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        json(
          {
            sessionId: 's1',
            turns: [
              { role: 'user', text: 'hi' },
              { role: 'tool', text: 'secret' },
              { role: 'assistant', text: '' },
              { role: 'assistant', text: 'hello' },
            ],
          },
          200,
        ),
      ),
    )
    await expect(chatApi.session('s1')).resolves.toEqual({
      sessionId: 's1',
      turns: [
        { role: 'user', text: 'hi' },
        { role: 'assistant', text: 'hello' },
      ],
    })
  })

  it('encodes the session id in the path', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await chatApi.discard('a/b')
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('http://localhost:4000/chat/session/a%2Fb')
  })
})

describe('companionApi', () => {
  it('opts in with the bearer token and an empty body, and never parses the 204', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await companionApi.optIn()
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://localhost:4000/companion/optin')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{}')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-123')
  })

  it('opts out with DELETE', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await companionApi.optOut()
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://localhost:4000/companion/optin')
    expect(init.method).toBe('DELETE')
  })

  it('reads the digest, dropping unknown priorities and anything that is not a same-origin path', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        json(
          {
            optedIn: true,
            digest: {
              generatedAt: '2026-12-09T08:00:00+08:00',
              empty: false,
              counts: { agenda: 1 },
              items: [
                { priority: 'overdue', text: 'Overdue by 1 day: Essay', url: '/planner/tasks/t1', source: 'agenda' },
                { priority: 'urgent', text: 'Unknown band', url: '/x', source: 'x' },
                { priority: 'unread', text: 'Off-site', url: 'https://evil.example', source: 'notifications' },
                { priority: 'unread', text: 'Protocol-relative', url: '//evil.example', source: 'notifications' },
                { priority: 'new_content', text: '  ', url: '/resources/r1', source: 'content' },
              ],
            },
          },
          200,
        ),
      ),
    )
    await expect(companionApi.takeDigest()).resolves.toEqual({
      optedIn: true,
      digest: {
        generatedAt: '2026-12-09T08:00:00+08:00',
        items: [
          { priority: 'overdue', text: 'Overdue by 1 day: Essay', url: '/planner/tasks/t1', source: 'agenda' },
          { priority: 'unread', text: 'Off-site', url: null, source: 'notifications' },
          { priority: 'unread', text: 'Protocol-relative', url: null, source: 'notifications' },
        ],
      },
    })
  })

  it('treats an empty digest and a missing one alike', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(json({ optedIn: true, digest: { generatedAt: 'x', empty: true, items: [] } }, 200)),
    )
    await expect(companionApi.takeDigest()).resolves.toEqual({ optedIn: true, digest: null })
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(json({ optedIn: false, digest: null }, 200)))
    await expect(companionApi.takeDigest()).resolves.toEqual({ optedIn: false, digest: null })
  })

  it('maps service failures to ChatApiError', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(json({ detail: 'Redis unavailable' }, 503)))
    await expect(companionApi.takeDigest()).rejects.toMatchObject({ name: 'ChatApiError', status: 503 })
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(json({ detail: 'expired' }, 401)))
    await expect(companionApi.optIn()).rejects.toMatchObject({ status: 401, code: 'AUTH_EXPIRED' })
  })
})
