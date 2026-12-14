/**
 * Turns the assistant's reply into a small tree the template renders node by
 * node. The reply is model output, and the model reads discussion posts and
 * file text written by other people, so it is untrusted: nothing here produces
 * HTML, and a link survives only if it points inside this app or is plain https.
 *
 * Supported: paragraphs, line breaks, `-`/`*` and `1.` lists, fenced code,
 * `#` headings (shown as a bold line), **bold**, `code`, [label](url), and bare
 * app paths such as /resources/abc. Everything else stays literal text.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'bold'; v: string }
  | { t: 'code'; v: string }
  | { t: 'br' }
  | { t: 'link'; v: string; href: string; internal: boolean }

export type Block =
  | { t: 'p'; inline: Inline[] }
  | { t: 'list'; ordered: boolean; items: Inline[][] }
  | { t: 'code'; v: string }

/** The first segment of every in-app route the assistant may link to. */
const APP_ROOTS = [
  'resources',
  'discussions',
  'mentors',
  'mentoring',
  'workspaces',
  'planner',
  'saved',
  'notifications',
  'profile',
  'users',
]

const BARE_PATH = APP_ROOTS.join('|')

export interface SafeHref {
  href: string
  internal: boolean
}

/** Same-app path or https URL; anything else (javascript:, data:, //host) is refused. */
export function safeHref(raw: string): SafeHref | null {
  const value = raw.trim()
  if (!value) return null
  if (value.startsWith('/')) {
    if (value.startsWith('//') || value.includes('\\') || /[\s<>"]/.test(value)) return null
    return { href: value, internal: true }
  }
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:') return null
    return { href: url.toString(), internal: false }
  } catch {
    return null
  }
}

const INLINE = new RegExp(
  [
    '\\*\\*([^*\\n]+)\\*\\*', // 1 bold
    '`([^`\\n]+)`', // 2 code
    '\\[([^\\]\\n]+)\\]\\(([^)\\s]+)\\)', // 3 label, 4 url
    '(https:\\/\\/[^\\s<>()]+)', // 5 bare https
    `(\\/(?:${BARE_PATH})(?:\\/[A-Za-z0-9_-]+)*)`, // 6 bare app path
  ].join('|'),
  'g',
)

const TRAILING = /[.,;:!?]+$/

export function parseInline(source: string): Inline[] {
  const out: Inline[] = []
  let last = 0
  const push = (v: string) => {
    if (!v) return
    const tail = out[out.length - 1]
    if (tail && tail.t === 'text') tail.v += v
    else out.push({ t: 'text', v })
  }

  INLINE.lastIndex = 0
  for (let match = INLINE.exec(source); match; match = INLINE.exec(source)) {
    const start = match.index
    let end = start + match[0].length

    // A bare path must start a word: "and/resources" is not a link.
    if (match[6] !== undefined && start > 0 && !/[\s([]/.test(source[start - 1] ?? '')) {
      continue
    }

    push(source.slice(last, start))

    if (match[1] !== undefined) {
      out.push({ t: 'bold', v: match[1] })
    } else if (match[2] !== undefined) {
      out.push({ t: 'code', v: match[2] })
    } else if (match[3] !== undefined && match[4] !== undefined) {
      const href = safeHref(match[4])
      if (href) out.push({ t: 'link', v: match[3], ...href })
      else push(match[3])
    } else {
      let raw = (match[5] ?? match[6]) as string
      const trimmed = raw.replace(TRAILING, '')
      end -= raw.length - trimmed.length
      raw = trimmed
      const href = safeHref(raw)
      if (href) out.push({ t: 'link', v: raw, ...href })
      else push(raw)
    }
    last = end
    INLINE.lastIndex = end
  }
  push(source.slice(last))
  return out
}

const BULLET = /^\s*[-*•]\s+(.*)$/
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/
const HEADING = /^\s*#{1,6}\s+(.*)$/

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = []
  const lines = source.replace(/\r\n?/g, '\n').split('\n')

  let paragraph: string[] = []
  let list: { ordered: boolean; items: Inline[][] } | null = null

  const flushParagraph = () => {
    if (!paragraph.length) return
    const inline: Inline[] = []
    paragraph.forEach((line, index) => {
      if (index > 0) inline.push({ t: 'br' })
      inline.push(...parseInline(line))
    })
    blocks.push({ t: 'p', inline })
    paragraph = []
  }
  const flushList = () => {
    if (list) blocks.push({ t: 'list', ordered: list.ordered, items: list.items })
    list = null
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? ''

    if (line.trimStart().startsWith('```')) {
      flushParagraph()
      flushList()
      const body: string[] = []
      i += 1
      while (i < lines.length && !(lines[i] ?? '').trimStart().startsWith('```')) {
        body.push(lines[i] ?? '')
        i += 1
      }
      blocks.push({ t: 'code', v: body.join('\n') })
      continue
    }

    if (!line.trim()) {
      flushParagraph()
      flushList()
      continue
    }

    const bullet = BULLET.exec(line)
    const numbered = bullet ? null : NUMBERED.exec(line)
    if (bullet || numbered) {
      flushParagraph()
      const ordered = Boolean(numbered)
      if (list && list.ordered !== ordered) flushList()
      list ??= { ordered, items: [] }
      list.items.push(parseInline((bullet ?? numbered)![1] ?? ''))
      continue
    }

    flushList()
    const heading = HEADING.exec(line)
    if (heading) {
      flushParagraph()
      blocks.push({ t: 'p', inline: [{ t: 'bold', v: (heading[1] ?? '').replace(/\*\*/g, '') }] })
      continue
    }
    paragraph.push(line)
  }

  flushParagraph()
  flushList()
  return blocks
}

/** In-app target for a citation: the server's own path if safe, else built from kind and id. */
export function citationHref(citation: { kind: 'resource' | 'discussion' | 'mentor'; id: string; url: string }): string {
  const given = safeHref(citation.url)
  if (given?.internal) return given.href
  const root = citation.kind === 'resource' ? 'resources' : citation.kind === 'discussion' ? 'discussions' : 'mentors'
  return `/${root}/${encodeURIComponent(citation.id)}`
}
