import { readToken } from './http'

/**
 * The assistant is a separate service (FastAPI, port 4000), not part of the
 * StudentHub API. It receives the caller's own JWT and forwards it, so this
 * client sends the same bearer token the rest of the app uses and never mints
 * or stores a credential of its own.
 *
 * `fetch` is used here directly, and only here, because the reply is a
 * `text/event-stream` behind a POST with an Authorization header: `EventSource`
 * can do neither, and `lib/client.ts` buffers whole bodies.
 */
const BASE = (import.meta.env.VITE_CHAT_URL ?? 'http://localhost:4000').replace(/\/+$/, '')

/** `ChatRequest.message` on the service: 1 to 4000 characters. */
export const CHAT_MESSAGE_MAX = 4000

export type ChatErrorCode =
  | 'AUTH_EXPIRED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'THROTTLED'
  | 'UPSTREAM_UNAVAILABLE'
  | 'BUDGET_EXCEEDED'
  | 'TOOL_TIMEOUT'

export interface ChatCitation {
  kind: 'resource' | 'discussion' | 'mentor'
  id: string
  title: string
  url: string
  courseCode?: string | null
}

export interface ChatUsage {
  input_tokens: number
  output_tokens: number
  tool_calls: number
  ms: number
}

/** One decoded server-sent event. `done` and `error` are terminal. */
export type ChatEvent =
  | { type: 'retrieving'; query: string }
  | { type: 'tool_call'; tool: string; args: Record<string, unknown> }
  | { type: 'delta'; text: string; replace: boolean }
  | ({ type: 'citation' } & ChatCitation)
  | {
      type: 'confirm_required'
      toolCallId: string
      tool: string
      args: Record<string, unknown>
      humanSummary: string
    }
  | { type: 'error'; code: string; userMessage: string }
  | { type: 'done'; usage: ChatUsage }

const DEFAULT_MESSAGES: Record<string, string> = {
  AUTH_EXPIRED: 'Your session has ended. Sign in again to keep chatting.',
  FORBIDDEN: 'That conversation is not yours. Start a new one.',
  NOT_FOUND: 'That conversation has expired. Start a new one.',
  VALIDATION: 'The assistant could not use that request. Try again.',
  THROTTLED: 'Too many requests right now. Try again in a minute.',
  BUDGET_EXCEEDED: 'You have reached the chat limit for now. Try again shortly.',
  TOOL_TIMEOUT: 'That took too long. Try again.',
  UPSTREAM_UNAVAILABLE: 'The assistant is unavailable right now. Try again in a moment.',
}

export class ChatApiError extends Error {
  status: number
  code: ChatErrorCode | string
  /** Seconds, from `Retry-After`, when the service asked the client to wait. */
  retryAfter: number | null

  constructor(status: number, code: string, userMessage: string, retryAfter: number | null = null) {
    super(userMessage)
    this.name = 'ChatApiError'
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

function defaultCode(status: number): string {
  if (status === 401) return 'AUTH_EXPIRED'
  if (status === 403) return 'FORBIDDEN'
  if (status === 404) return 'NOT_FOUND'
  if (status === 429) return 'BUDGET_EXCEEDED'
  if (status === 0 || status >= 500) return 'UPSTREAM_UNAVAILABLE'
  return 'VALIDATION'
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

/**
 * The service answers with three shapes before a stream opens:
 * `{ detail: { code, userMessage } }` (FastAPI `HTTPException`),
 * `{ code, userMessage }` (its catch-all 500) and `{ ok: false, error: {...} }`
 * (a rejected approved write). FastAPI's own validation failure is
 * `{ detail: [...] }`, which carries nothing a student should read.
 */
export function readChatError(status: number, body: unknown, retryAfterHeader: string | null): ChatApiError {
  const root = asRecord(body)
  const candidates = [asRecord(root?.detail), root, asRecord(root?.error)]
  let code: string | null = null
  let message: string | null = null
  for (const item of candidates) {
    if (!item) continue
    if (!code && typeof item.code === 'string') code = item.code
    if (!message && typeof item.userMessage === 'string' && item.userMessage.trim()) message = item.userMessage
  }
  const resolved = code ?? defaultCode(status)
  const wait = retryAfterHeader ? Number(retryAfterHeader) : NaN
  return new ChatApiError(
    status,
    resolved,
    message ?? DEFAULT_MESSAGES[resolved] ?? DEFAULT_MESSAGES.UPSTREAM_UNAVAILABLE!,
    Number.isFinite(wait) && wait > 0 ? wait : null,
  )
}

// ── SSE parsing ────────────────────────────────────────────────────────────

export interface SseFrame {
  event: string
  data: string
}

/**
 * Incremental `text/event-stream` parser. Network chunks cut frames anywhere,
 * including between a CR and its LF, so it keeps whatever is incomplete and
 * only ever emits whole frames. Comment lines (keep-alives) are dropped.
 */
export function createSseParser() {
  let buffer = ''

  function parseFrame(raw: string): SseFrame | null {
    let event = 'message'
    const data: string[] = []
    let sawField = false
    for (const line of raw.split('\n')) {
      if (!line || line.startsWith(':')) continue
      const colon = line.indexOf(':')
      const field = colon === -1 ? line : line.slice(0, colon)
      let value = colon === -1 ? '' : line.slice(colon + 1)
      if (value.startsWith(' ')) value = value.slice(1)
      if (field === 'event') {
        event = value
        sawField = true
      } else if (field === 'data') {
        data.push(value)
        sawField = true
      }
    }
    return sawField ? { event, data: data.join('\n') } : null
  }

  return {
    push(chunk: string): SseFrame[] {
      buffer += chunk
      // A trailing CR may be the first half of a CRLF split across chunks.
      const held = buffer.endsWith('\r') ? '\r' : ''
      const text = (held ? buffer.slice(0, -1) : buffer).replace(/\r\n?/g, '\n')
      const parts = text.split('\n\n')
      buffer = (parts.pop() ?? '') + held
      const frames: SseFrame[] = []
      for (const part of parts) {
        const frame = parseFrame(part)
        if (frame) frames.push(frame)
      }
      return frames
    },
    /** Whatever was left when the stream closed, if it was a complete frame. */
    flush(): SseFrame[] {
      const rest = buffer.replace(/\r\n?/g, '\n')
      buffer = ''
      const frame = rest.trim() ? parseFrame(rest) : null
      return frame ? [frame] : []
    },
  }
}

const str = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback)

/** Frame to typed event. Unknown event names and unreadable payloads are ignored. */
export function toChatEvent(frame: SseFrame): ChatEvent | null {
  let payload: Record<string, unknown> | null = null
  try {
    payload = asRecord(JSON.parse(frame.data))
  } catch {
    return null
  }
  if (!payload) return null

  switch (frame.event) {
    case 'retrieving':
      return { type: 'retrieving', query: str(payload.query) }
    case 'tool_call':
      return { type: 'tool_call', tool: str(payload.tool), args: asRecord(payload.args) ?? {} }
    case 'delta':
      return { type: 'delta', text: str(payload.text), replace: payload.replace === true }
    case 'citation': {
      const kind = payload.kind
      if (kind !== 'resource' && kind !== 'discussion' && kind !== 'mentor') return null
      const id = str(payload.id)
      if (!id) return null
      return {
        type: 'citation',
        kind,
        id,
        title: str(payload.title, 'Untitled'),
        url: str(payload.url),
        courseCode: typeof payload.courseCode === 'string' ? payload.courseCode : null,
      }
    }
    case 'confirm_required': {
      const toolCallId = str(payload.toolCallId)
      if (!toolCallId) return null
      return {
        type: 'confirm_required',
        toolCallId,
        tool: str(payload.tool),
        args: asRecord(payload.args) ?? {},
        humanSummary: str(payload.humanSummary),
      }
    }
    case 'error':
      return {
        type: 'error',
        code: str(payload.code, 'UPSTREAM_UNAVAILABLE'),
        userMessage: str(payload.userMessage, DEFAULT_MESSAGES.UPSTREAM_UNAVAILABLE),
      }
    case 'done': {
      const usage = asRecord(payload.usage) ?? {}
      const num = (key: string) => (typeof usage[key] === 'number' ? (usage[key] as number) : 0)
      return {
        type: 'done',
        usage: {
          input_tokens: num('input_tokens'),
          output_tokens: num('output_tokens'),
          tool_calls: num('tool_calls'),
          ms: num('ms'),
        },
      }
    }
    default:
      return null
  }
}

// ── Requests ───────────────────────────────────────────────────────────────

async function chatFetch(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  options: { body?: unknown; signal?: AbortSignal; stream?: boolean } = {},
): Promise<Response> {
  const token = readToken()
  const headers: Record<string, string> = {
    Accept: options.stream ? 'text/event-stream' : 'application/json',
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  const init: RequestInit = { method, headers, signal: options.signal }
  if (options.body !== undefined) init.body = JSON.stringify(options.body)

  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, init)
  } catch (caught) {
    // An abort is the caller's own doing and must stay distinguishable.
    if (caught instanceof DOMException && caught.name === 'AbortError') throw caught
    throw new ChatApiError(0, 'UPSTREAM_UNAVAILABLE', 'The assistant could not be reached. Check your connection and try again.')
  }

  if (!response.ok) {
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }
    throw readChatError(response.status, body, response.headers.get('Retry-After'))
  }
  return response
}

export interface StreamOpen {
  sessionId: string | null
  turnId: string | null
}

export interface StreamInput {
  message: string
  sessionId?: string | null
  signal?: AbortSignal
}

/**
 * Runs one turn. Resolves when the stream ends (cleanly, or because the caller
 * aborted). Rejects with `ChatApiError` only for a failure before the stream
 * opened; once it is open, failures arrive as an `error` event, as the service
 * promises. A stream that closes without `done` or `error` is reported as one,
 * so the interface never waits on a connection that is gone.
 */
export async function streamChat(
  input: StreamInput,
  handlers: { onOpen?: (open: StreamOpen) => void; onEvent: (event: ChatEvent) => void },
): Promise<void> {
  const body: Record<string, string> = { message: input.message }
  if (input.sessionId) body.sessionId = input.sessionId

  const response = await chatFetch('POST', '/chat', { body, signal: input.signal, stream: true })
  handlers.onOpen?.({
    sessionId: response.headers.get('X-Session-Id'),
    turnId: response.headers.get('X-Turn-Id'),
  })

  if (!response.body) {
    handlers.onEvent({ type: 'error', code: 'UPSTREAM_UNAVAILABLE', userMessage: DEFAULT_MESSAGES.UPSTREAM_UNAVAILABLE! })
    return
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const parser = createSseParser()
  let terminal = false

  const dispatch = (frames: SseFrame[]) => {
    for (const frame of frames) {
      if (terminal) return
      const event = toChatEvent(frame)
      if (!event) continue
      if (event.type === 'done' || event.type === 'error') terminal = true
      handlers.onEvent(event)
    }
  }

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      dispatch(parser.push(decoder.decode(value, { stream: true })))
      if (terminal) break
    }
    if (!terminal) {
      dispatch(parser.push(decoder.decode()))
      dispatch(parser.flush())
    }
  } catch (caught) {
    if (input.signal?.aborted || (caught instanceof DOMException && caught.name === 'AbortError')) return
    if (!terminal) {
      terminal = true
      handlers.onEvent({ type: 'error', code: 'UPSTREAM_UNAVAILABLE', userMessage: 'The connection was interrupted. Try again.' })
    }
    return
  } finally {
    // Release the connection whether we finished, were aborted or gave up early.
    reader.cancel().catch(() => undefined)
  }

  if (!terminal && !input.signal?.aborted) {
    handlers.onEvent({ type: 'error', code: 'UPSTREAM_UNAVAILABLE', userMessage: 'The connection was interrupted. Try again.' })
  }
}

export type ConfirmOutcome = { executed: true; data: unknown } | { executed: false }

export const chatApi = {
  /**
   * The only write path. The server executes exactly one pending call, once,
   * and only for the user who was asked (409 stale, 403 someone else's).
   */
  async confirm(input: { sessionId: string; toolCallId: string; approved: boolean }): Promise<ConfirmOutcome> {
    const response = await chatFetch('POST', '/chat/confirm', { body: input })
    const body = asRecord(await response.json().catch(() => null))
    if (body?.executed === false || body?.approved === false) return { executed: false }
    return { executed: true, data: body?.data ?? null }
  },

  async cancel(turnId: string): Promise<void> {
    await chatFetch('POST', '/chat/cancel', { body: { turnId } })
  },

  async session(sessionId: string): Promise<{ sessionId: string; turns: { role: 'user' | 'assistant'; text: string }[] }> {
    const response = await chatFetch('GET', `/chat/session/${encodeURIComponent(sessionId)}`)
    const body = asRecord(await response.json().catch(() => null))
    const turns = Array.isArray(body?.turns) ? body.turns : []
    return {
      sessionId: str(body?.sessionId, sessionId),
      turns: turns.flatMap((turn): { role: 'user' | 'assistant'; text: string }[] => {
        const item = asRecord(turn)
        const text = str(item?.text)
        if (!text || (item?.role !== 'user' && item?.role !== 'assistant')) return []
        return [{ role: item.role, text }]
      }),
    }
  },

  async discard(sessionId: string): Promise<void> {
    await chatFetch('DELETE', `/chat/session/${encodeURIComponent(sessionId)}`)
  },
}

// ── Companion digest (15-companion.md) ─────────────────────────────────────

/** Server order is meaningful: overdue, due soon, unread, new content. */
export type CompanionPriority = 'overdue' | 'due_soon' | 'unread' | 'new_content'

export interface CompanionItem {
  priority: CompanionPriority
  text: string
  /** A same-origin path, or null when the item links nowhere. */
  url: string | null
  source: string
}

export interface CompanionDigest {
  generatedAt: string
  items: CompanionItem[]
}

/** `digest: null` with `optedIn: true` means nothing new since the last read. */
export interface CompanionStatus {
  optedIn: boolean
  digest: CompanionDigest | null
}

const COMPANION_PRIORITIES: readonly string[] = ['overdue', 'due_soon', 'unread', 'new_content']

/** Only a single-slash path is a link; anything else (`//host`, `http:`, `javascript:`) is dropped. */
function samePath(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : null
}

export function readCompanionStatus(body: unknown): CompanionStatus {
  const root = asRecord(body)
  const raw = asRecord(root?.digest)
  const items = (Array.isArray(raw?.items) ? raw.items : []).flatMap((entry): CompanionItem[] => {
    const item = asRecord(entry)
    const text = str(item?.text).trim()
    const priority = str(item?.priority)
    if (!text || !COMPANION_PRIORITIES.includes(priority)) return []
    return [{ priority: priority as CompanionPriority, text, url: samePath(item?.url), source: str(item?.source) }]
  })
  return {
    optedIn: root?.optedIn === true,
    // An empty digest is "nothing to say", the same as no digest.
    digest: raw && items.length ? { generatedAt: str(raw.generatedAt), items } : null,
  }
}

export const companionApi = {
  /** Stores this session's token for the worker; calling it again refreshes token and TTL. */
  async optIn(): Promise<void> {
    await chatFetch('POST', '/companion/optin', { body: {} })
  },

  async optOut(): Promise<void> {
    await chatFetch('DELETE', '/companion/optin')
  },

  /** Read-once: a successful call consumes the pending digest. */
  async takeDigest(): Promise<CompanionStatus> {
    const response = await chatFetch('GET', '/companion/digest')
    return readCompanionStatus(await response.json().catch(() => null))
  },
}
