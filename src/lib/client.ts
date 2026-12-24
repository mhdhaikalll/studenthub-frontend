import { ApiError, expireSession, readToken } from './http'

const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '')

type Query = Record<string, unknown>

function encodeQuery(query?: Query): string {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, raw] of Object.entries(query)) {
    if (raw === undefined || raw === null || raw === '') continue
    if (Array.isArray(raw)) {
      for (const item of raw) params.append(key, String(item))
      continue
    }
    params.append(key, typeof raw === 'boolean' ? String(raw) : String(raw))
  }
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

async function toError(response: Response): Promise<ApiError> {
  let body: Record<string, unknown> | null = null
  try {
    body = (await response.json()) as Record<string, unknown>
  } catch {
    body = null
  }

  const raw = body?.message
  const message = Array.isArray(raw)
    ? raw.filter((entry): entry is string => typeof entry === 'string').join('. ')
    : typeof raw === 'string'
      ? raw
      : response.statusText || 'Something went wrong'

  const extras: Record<string, unknown> = {}
  for (const key of ['required', 'balance', 'level', 'duplicates'] as const) {
    if (body && key in body) extras[key] = body[key]
  }

  return new ApiError(response.status, message, extras)
}

async function send(
  method: string,
  path: string,
  body?: unknown,
  query?: Query,
): Promise<Response> {
  const token = readToken()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(`${BASE}${path}${encodeQuery(query)}`, {
      method,
      headers,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'The server could not be reached. Check your connection and try again.')
  }

  if (response.status === 401 && token) {
    expireSession()
    throw await toError(response)
  }

  return response
}

async function request<T>(method: string, path: string, body?: unknown, query?: Query): Promise<T> {
  const response = await send(method, path, body, query)

  if (!response.ok) throw await toError(response)
  if (response.status === 204) return undefined as T

  const type = response.headers.get('content-type') ?? ''
  if (!type.includes('application/json')) return (await response.blob()) as T
  const text = await response.text()
  // A 200/201 with an empty or truncated body must not resolve to `null` and
  // read as a successful create that produced nothing. Treat it as a failure.
  if (!text.trim()) {
    throw new ApiError(response.status, 'The server returned an empty response. Try again.')
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ApiError(response.status, 'The server returned an unreadable response. Try again.')
  }
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, undefined, query),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  /** `DELETE /push/subscribe` carries a JSON body; most callers send none. */
  del: <T>(path: string, body?: unknown, query?: Query) => request<T>('DELETE', path, body, query),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, form),
  download: (path: string) => request<Blob>('GET', path),
  /** Raw response, for callers that need `Content-Disposition` beside the bytes. */
  downloadResponse: (path: string) => send('GET', path),
}

export { ApiError }
