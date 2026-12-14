import { api } from '@/lib/client'
import { ApiError, readToken } from '@/lib/http'
import type { RankedMeta } from '@/lib/discussions-api'

/** Mirrors `src/resources/dto/resource-response.dto.ts` one-to-one. */

export type ResourceSort = 'relevance' | 'recent' | 'popular'
/** The client accepts four formats. TXT is deliberately not one of them. */
export type ResourceFileType = 'pdf' | 'docx' | 'pptx' | 'csv'

export interface ResourceUploader {
  id: string
  fullName: string
  avatarUrl: string | null
}

export interface Resource {
  id: string
  title: string
  description: string | null
  fileName: string
  fileType: string
  /** Bytes. */
  fileSize: number
  courseCode: string | null
  category: string
  /** Ordered by centrality — never sort. Bare slugs, no leading `#`. */
  tags: string[]
  createdAt: string
  updatedAt: string
  uploaderId: string
  uploader: ResourceUploader
  _count: { bookmarks: number; downloads: number }
  /** Constant 1 from the server; render it, never recompute it. */
  downloadCost: number
  viewerHasAccess: boolean
  viewerHasBookmarked: boolean
  matchScore?: number
}

export interface ResourcePage {
  data: Resource[]
  meta: RankedMeta
}

export interface ResourceListQuery {
  q?: string
  category?: string
  courseCode?: string
  uploader?: string
  fileType?: ResourceFileType
  tag?: string
  sort: ResourceSort
  page?: number
  limit?: number
}

export interface ResourcePayload {
  title: string
  description?: string
  courseCode?: string
  category: string
  tags?: string[]
}

export type UpdateResourcePayload = Partial<ResourcePayload>

export interface DuplicateRef {
  id: string
  title: string
  similarity?: number
}

/** DTO bounds from `src/resources/dto/resource.dto.ts` and `file-validation.ts`. */
export const RESOURCE_LIMITS = {
  titleMin: 3,
  titleMax: 200,
  descriptionMax: 2_000,
  courseCodeMax: 20,
  categoryMin: 1,
  categoryMax: 60,
  tagCount: 5,
  tagLength: 40,
  fileMaxBytes: 20 * 1024 * 1024,
  fileTypes: ['pdf', 'docx', 'pptx', 'csv'] as const,
} as const

export const RESOURCE_SORTS: { value: ResourceSort; label: string; hint: string }[] = [
  { value: 'relevance', label: 'For you', hint: 'Ranked by your interests' },
  { value: 'recent', label: 'Recent', hint: 'Newest uploads first' },
  { value: 'popular', label: 'Popular', hint: 'Most downloaded first' },
]

export interface UploadProgress {
  loaded: number
  total: number
  percent: number
}

const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '')

function parseDispositionFilename(header: string | null): string | null {
  if (!header) return null
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim())
    } catch {
      return encoded[1].trim()
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain?.[1]?.trim() ?? null
}

/**
 * `fetch` cannot report upload progress, so the multipart POST is an XHR. The
 * browser sets the multipart boundary; we only add the bearer header. Response
 * and error shapes are parsed into the same `ApiError` the fetch client throws,
 * so 409 `level`/`duplicates` reaches the dialog intact.
 */
function uploadWithProgress(
  path: string,
  form: FormData,
  onProgress?: (progress: UploadProgress) => void,
): Promise<Resource> {
  return new Promise<Resource>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${BASE}${path}`)
    xhr.responseType = 'json'
    const token = readToken()
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('Accept', 'application/json')

    xhr.upload.onprogress = (event) => {
      if (!onProgress) return
      const total = event.lengthComputable ? event.total : 0
      onProgress({
        loaded: event.loaded,
        total,
        percent: total ? Math.min(99, Math.round((event.loaded / total) * 100)) : 0,
      })
    }

    xhr.onerror = () =>
      reject(new ApiError(0, 'The server could not be reached. Check your connection and try again.'))
    xhr.onabort = () => reject(new ApiError(0, 'The upload was cancelled.'))
    xhr.onload = () => {
      const body = (xhr.response ?? null) as Record<string, unknown> | null
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.({ loaded: 1, total: 1, percent: 100 })
        resolve(body as unknown as Resource)
        return
      }

      const raw = body?.message
      const message = Array.isArray(raw)
        ? raw.filter((entry): entry is string => typeof entry === 'string').join('. ')
        : typeof raw === 'string'
          ? raw
          : xhr.statusText || 'Upload failed'

      const extras: Record<string, unknown> = {}
      for (const key of ['required', 'balance', 'level', 'duplicates'] as const) {
        if (body && key in body) extras[key] = body[key]
      }
      reject(new ApiError(xhr.status, message, extras))
    }

    xhr.send(form)
  })
}

export const resourcesApi = {
  list: (query: ResourceListQuery) => api.get<ResourcePage>('/resources', { ...query }),

  detail: (id: string) => api.get<Resource>(`/resources/${id}`),

  upload: (form: FormData, onProgress?: (progress: UploadProgress) => void) =>
    uploadWithProgress('/resources', form, onProgress),

  update: (id: string, payload: UpdateResourcePayload) =>
    api.patch<Resource>(`/resources/${id}`, payload),

  remove: (id: string) => api.del<void>(`/resources/${id}`),

  bookmark: (id: string) => api.post<void>(`/resources/${id}/bookmark`),

  unbookmark: (id: string) => api.del<void>(`/resources/${id}/bookmark`),

  /** Blob fetch with the bearer header; the storage key is never exposed. */
  async download(id: string, fallbackName: string) {
    const response = await api.downloadResponse(`/resources/${id}/download`)
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as Record<string, unknown> | null
      const raw = body?.message
      const message = typeof raw === 'string' ? raw : response.statusText || 'Download failed'
      const extras: Record<string, unknown> = {}
      for (const key of ['required', 'balance'] as const) {
        if (body && key in body) extras[key] = body[key]
      }
      throw new ApiError(response.status, message, extras)
    }
    const blob = await response.blob()
    return {
      blob,
      fileName: parseDispositionFilename(response.headers.get('content-disposition')) ?? fallbackName,
    }
  },
}
