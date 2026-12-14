import type { ResourceFileType } from '@/lib/resources-api'

/** Bytes to `KB`/`MB` with one decimal, as 04-resources.md §Page 1 requires. */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  const kb = bytes / 1024
  if (kb < 1024) return `${Math.max(0.1, kb).toFixed(1)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

/** Percentage of the 20 MB ceiling, clamped for the capacity bar. */
export function sizeShare(bytes: number, max: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0
  return Math.min(100, Math.max(1, Math.round((bytes / max) * 100)))
}

export interface FileTypeSpec {
  label: string
  /** What the type is, in a student's words — not a MIME string. */
  description: string
}

const SPECS: Record<ResourceFileType, FileTypeSpec> = {
  pdf: { label: 'PDF', description: 'Fixed layout, opens anywhere' },
  docx: { label: 'DOCX', description: 'Editable Word document' },
  pptx: { label: 'PPTX', description: 'Slides you can present' },
  csv: { label: 'CSV', description: 'Plain rows for a spreadsheet' },
}

export function fileTypeSpec(type: string): FileTypeSpec {
  return SPECS[type as ResourceFileType] ?? { label: type.toUpperCase(), description: 'Shared document' }
}

export const FILE_TYPE_OPTIONS: { value: ResourceFileType; label: string }[] = [
  { value: 'pdf', label: 'PDF' },
  { value: 'docx', label: 'DOCX' },
  { value: 'pptx', label: 'PPTX' },
  { value: 'csv', label: 'CSV' },
]

/** The extension a student actually recognises, from the stored name. */
export function fileExtension(name: string, fallback: string): string {
  const match = /\.([a-z0-9]{1,5})$/i.exec(name.trim())
  return (match?.[1] ?? fallback).toLowerCase()
}

/** "3 downloads" / "1 bookmark" — counts are always tabular in the template. */
export function plural(count: number, one: string, many = `${one}s`): string {
  return count === 1 ? one : many
}
