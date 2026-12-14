import { describe, expect, it } from 'vitest'
import { citationHref, parseBlocks, parseInline, safeHref } from '@/lib/chat-text'

describe('safeHref', () => {
  it('allows same-app paths and https', () => {
    expect(safeHref('/resources/abc')).toEqual({ href: '/resources/abc', internal: true })
    expect(safeHref('https://example.com/a')).toEqual({ href: 'https://example.com/a', internal: false })
  })

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'http://example.com',
    '//evil.example',
    '/\\evil.example',
    '/path with space',
    '',
    'vbscript:x',
  ])('refuses %j', (value) => {
    expect(safeHref(value)).toBeNull()
  })
})

describe('parseInline', () => {
  it('reads bold, code and a markdown link', () => {
    expect(parseInline('a **b** `c` [d](/resources/1)')).toEqual([
      { t: 'text', v: 'a ' },
      { t: 'bold', v: 'b' },
      { t: 'text', v: ' ' },
      { t: 'code', v: 'c' },
      { t: 'text', v: ' ' },
      { t: 'link', v: 'd', href: '/resources/1', internal: true },
    ])
  })

  it('shows only the label when a link target is unsafe', () => {
    expect(parseInline('[click me](javascript:alert)')).toEqual([{ t: 'text', v: 'click me' }])
  })

  it('never produces a link from a script URL, even with nested parentheses', () => {
    // A stray ")" may remain as text; what must hold is that nothing is clickable.
    const parts = parseInline('[click me](javascript:alert(1))')
    expect(parts.some((part) => part.t === 'link')).toBe(false)
  })

  it('links a bare app path but leaves trailing punctuation outside it', () => {
    expect(parseInline('See /resources/abc-1.')).toEqual([
      { t: 'text', v: 'See ' },
      { t: 'link', v: '/resources/abc-1', href: '/resources/abc-1', internal: true },
      { t: 'text', v: '.' },
    ])
  })

  it('does not link a path in the middle of a word', () => {
    expect(parseInline('and/resources/x')).toEqual([{ t: 'text', v: 'and/resources/x' }])
  })

  it('links a bare https URL without the closing punctuation', () => {
    expect(parseInline('(see https://example.com/a).')).toEqual([
      { t: 'text', v: '(see ' },
      { t: 'link', v: 'https://example.com/a', href: 'https://example.com/a', internal: false },
      { t: 'text', v: ').' },
    ])
  })

  it('keeps HTML as literal text', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([{ t: 'text', v: '<img src=x onerror=alert(1)>' }])
  })
})

describe('parseBlocks', () => {
  it('splits paragraphs on a blank line and keeps single line breaks', () => {
    expect(parseBlocks('one\ntwo\n\nthree')).toEqual([
      { t: 'p', inline: [{ t: 'text', v: 'one' }, { t: 'br' }, { t: 'text', v: 'two' }] },
      { t: 'p', inline: [{ t: 'text', v: 'three' }] },
    ])
  })

  it('groups consecutive list lines and tells bullets from numbers', () => {
    const blocks = parseBlocks('- a\n- b\n1. c\n2. d')
    expect(blocks).toEqual([
      { t: 'list', ordered: false, items: [[{ t: 'text', v: 'a' }], [{ t: 'text', v: 'b' }]] },
      { t: 'list', ordered: true, items: [[{ t: 'text', v: 'c' }], [{ t: 'text', v: 'd' }]] },
    ])
  })

  it('keeps a fenced block verbatim, markup included', () => {
    expect(parseBlocks('```\n**not bold**\n- not a list\n```')).toEqual([{ t: 'code', v: '**not bold**\n- not a list' }])
  })

  it('does not hang on an unclosed fence', () => {
    expect(parseBlocks('```\nabc')).toEqual([{ t: 'code', v: 'abc' }])
  })

  it('shows a heading as a bold line', () => {
    expect(parseBlocks('## Title')).toEqual([{ t: 'p', inline: [{ t: 'bold', v: 'Title' }] }])
  })

  it('returns nothing for empty text', () => {
    expect(parseBlocks('')).toEqual([])
  })
})

describe('citationHref', () => {
  it('uses the server path when it is in-app', () => {
    expect(citationHref({ kind: 'resource', id: '1', url: '/resources/1' })).toBe('/resources/1')
  })

  it('rebuilds from kind and id when the url is unsafe or missing', () => {
    expect(citationHref({ kind: 'mentor', id: 'u 1', url: 'javascript:x' })).toBe('/mentors/u%201')
    expect(citationHref({ kind: 'discussion', id: '7', url: '' })).toBe('/discussions/7')
  })
})
