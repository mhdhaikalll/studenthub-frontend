/** Mirrors backend `src/common/tags.ts` exactly. */
export const MAX_SLUG_LENGTH = 24
export const MAX_CONTENT_TAGS = 5
export const MAX_INTERESTS = 10

export function normalizeTag(input: string): string {
  return input
    .trim()
    .replace(/^#/, '')
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-|-$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-$/, '')
}

/** Dedupes and caps while preserving the order the user typed (order is semantic). */
export function normalizeAll(tags: string[], max: number): string[] {
  return [...new Set(tags.map(normalizeTag).filter(Boolean))].slice(0, max)
}

export function normalizeInterests(tags: string[]): string[] {
  return normalizeAll(tags, MAX_INTERESTS).map((tag) => `#${tag}`)
}

/** The `#` is display chrome; the stored value keeps it, the input does not need it twice. */
export function stripHash(tag: string): string {
  return tag.startsWith('#') ? tag.slice(1) : tag
}
