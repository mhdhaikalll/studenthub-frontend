import { normalizeTag } from '@/composables/useTags'
import { RESOURCE_SORTS, type ResourceFileType, type ResourceSort } from '@/lib/resources-api'

export interface ResourceQueryState {
  q: string
  category: string
  courseCode: string
  fileType: ResourceFileType | null
  tag: string | null
  uploader: string
  sort: ResourceSort
  page: number
}

export type RawQuery = Record<string, string | string[] | null | undefined>

const isSort = (value: string): value is ResourceSort => RESOURCE_SORTS.some((option) => option.value === value)

const isFileType = (value: string): value is ResourceFileType =>
  (['pdf', 'docx', 'pptx', 'csv'] as const).includes(value as ResourceFileType)

function text(raw: RawQuery, key: string, max: number): string {
  const value = raw[key]
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

/**
 * 04-resources.md §Page 1 — filter state lives in the URL. `sort` is always
 * explicit; an anonymous caller can never hold `relevance`, because the server
 * would fall back and the visible tab would then lie about the order. A
 * malformed `tag` or `fileType` would be a 400, so both are validated here.
 */
export function readResourceQuery(raw: RawQuery, authenticated: boolean): ResourceQueryState {
  const sortRaw = typeof raw.sort === 'string' ? raw.sort : ''
  const requested: ResourceSort = isSort(sortRaw) ? sortRaw : authenticated ? 'relevance' : 'recent'
  const sort: ResourceSort = authenticated ? requested : requested === 'relevance' ? 'recent' : requested

  const tag = normalizeTag(typeof raw.tag === 'string' ? raw.tag : '')
  const fileTypeRaw = typeof raw.fileType === 'string' ? raw.fileType.toLowerCase() : ''

  return {
    q: text(raw, 'q', 200),
    category: text(raw, 'category', 60),
    courseCode: text(raw, 'courseCode', 20),
    fileType: isFileType(fileTypeRaw) ? fileTypeRaw : null,
    tag: tag || null,
    uploader: text(raw, 'uploader', 64),
    sort,
    page: Math.max(1, Number.parseInt(String(raw.page ?? '1'), 10) || 1),
  }
}

/** Always writes `sort` so the visible tab matches the server order. */
export function buildResourceQuery(state: ResourceQueryState): Record<string, string> {
  const query: Record<string, string> = {}
  if (state.q) query.q = state.q
  if (state.category) query.category = state.category
  if (state.courseCode) query.courseCode = state.courseCode
  if (state.fileType) query.fileType = state.fileType
  if (state.tag) query.tag = state.tag
  if (state.uploader) query.uploader = state.uploader
  query.sort = state.sort
  if (state.page > 1) query.page = String(state.page)
  return query
}

export function hasResourceFilter(state: ResourceQueryState): boolean {
  return Boolean(state.q || state.category || state.courseCode || state.fileType || state.tag || state.uploader)
}

export function clearResourceFilters(state: ResourceQueryState): ResourceQueryState {
  return { ...state, q: '', category: '', courseCode: '', fileType: null, tag: null, uploader: '', page: 1 }
}
