import { onBeforeUnmount, onMounted, watch, type ComponentPublicInstance } from 'vue'
import gsap from 'gsap'

/**
 * Motion is authored once, here, and called by name everywhere else, so every
 * module moves on the same curve. Every entrance below shares one rule from
 * DESIGN.md: it never shifts what a visitor is already focused on, and reduced
 * motion drops the travel outright rather than shortening it.
 *
 * A list can settle at any time — the first fetch, a new page, a filter, a
 * group whose chat filled in from a socket — so "the moment the items arrive"
 * is found by watching the elements rather than by trusting a loading flag.
 */

const ROW_STAGGER = 0.035
const ROW_DURATION = 0.38
const PAGE_DURATION = 0.3
const ROW_SHIFT = 10
const PAGE_SHIFT = 8

/** Exposed so a caller outside this module can honour the same preference. */
export function prefersReducedMotion(): boolean {
  return typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function animate(targets: Iterable<Element>, shift: number, duration: number) {
  if (typeof window === 'undefined' || prefersReducedMotion()) return
  const rows = Array.from(targets).filter((el) => el instanceof Element)
  if (!rows.length) return

  // A row that holds focus stays put: moving it would yank the caret or the
  // tab position out from under the visitor.
  const focused = document.activeElement
  const movable = rows.filter((el) => !el.contains(focused))
  if (!movable.length) return

  gsap.fromTo(
    movable,
    { autoAlpha: 0, y: shift },
    {
      autoAlpha: 1,
      y: 0,
      duration,
      ease: 'power2.out',
      stagger: ROW_STAGGER,
      overwrite: true,
      clearProps: 'transform,opacity,visibility',
    },
  )
}

/**
 * The item-arrival moment: newly rendered records settle in once, top to bottom,
 * and land together. The stagger stops growing with the list, so row forty
 * still arrives promptly and a long list never feels like it is loading.
 */
export function animateItems(targets: Iterable<Element>) {
  animate(targets, ROW_SHIFT, ROW_DURATION)
}

/** The page-transition moment: the new surface arrives as one quiet move, not a per-section chorus. */
export function animatePage(el: Element) {
  animate([el], PAGE_SHIFT, PAGE_DURATION)
}

/**
 * Bound helper for a list view. The template attaches `row` to the elements
 * that should arrive. Entering fires when those elements first appear, and the
 * returned `claim` re-fires it when a genuinely new set of records exists —
 * a new page, a new sort — so a vote count, a rename or a bookmark toggle
 * inside a row never replays it.
 *
 * Vue calls a non-inline function ref again with `null` whenever it re-renders
 * the node, so each batch of refs is collected and swapped in whole.
 */
export function useItemReveal(signature: () => string | number) {
  const rows = new Set<Element>()
  let incoming: Set<Element> | null = null
  let seen: string | number | null = null

  /** Accepts a DOM element, or a component instance's root element. */
  function row(el: Element | ComponentPublicInstance | null) {
    if (el instanceof Element) {
      if (!incoming) incoming = new Set()
      incoming.add(el)
      return
    }
    const root = el?.$el
    if (root instanceof Element) {
      if (!incoming) incoming = new Set()
      incoming.add(root)
      return
    }
    if (incoming) {
      rows.clear()
      for (const node of incoming) rows.add(node)
      incoming = null
      return
    }
    rows.clear()
  }

  let frame = 0
  onMounted(() => {
    seen = signature()
    frame = requestAnimationFrame(() => animateItems(rows))
  })
  onBeforeUnmount(() => cancelAnimationFrame(frame))

  /** Call after a fetch settles: a new signature is a new arrival. */
  function claim() {
    const next = signature()
    if (next === seen) return
    seen = next
    animateItems(rows)
  }

  /** Follow a source list so a fresh page lands without the page wiring it by hand. */
  function follow(source: () => unknown) {
    watch(source, () => claim(), { flush: 'post' })
  }

  return { row, reveal: () => animateItems(rows), claim, follow }
}

/**
 * The bound page-level helper. The chrome (rail, bar) persists; only the body
 * under it travels, so a route change reads as one surface being replaced
 * rather than a whole window blinking. Entering is the incoming page's own
 * hooks plus one move; exits never block the next page.
 */
export function usePageTransition() {
  function onBeforeEnter(el: Element) {
    if (typeof window === 'undefined' || prefersReducedMotion()) return
    gsap.set(el, { autoAlpha: 0, y: PAGE_SHIFT })
  }

  function onEnter(el: Element) {
    animatePage(el)
  }

  return { onBeforeEnter, onEnter }
}

