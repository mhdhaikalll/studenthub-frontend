import { stripHash } from '@/composables/useTags'
import type { PlannerTask } from '@/lib/planner-api'

/**
 * The home brief's copy rules, kept out of the page so they can be tested and so
 * nothing here can drift into a client-side ranking.
 *
 * Everything below reads the server's own ordering and the server's own flags.
 * The only thing derived is a *sentence*: which signal is visible on a card
 * (10-personalization.md §5/§7 — the first tag on an item weighs most, so the
 * reason names the first tag, or the student's first interest that the row
 * carries, in that order). No number is scored, compared or re-ranked here.
 */

/** The first tag an item carries that also appears on the student's list, in item order. */
export function matchedTag(itemTags: string[], interests: string[]): string | null {
  if (!itemTags.length || !interests.length) return null
  const wanted = new Set(interests.map(stripHash))
  for (const tag of itemTags) {
    if (wanted.has(stripHash(tag))) return stripHash(tag)
  }
  return null
}

/**
 * The reason line for one pick, or `null` when the page must stay silent.
 * `personalized` is `meta.personalized` verbatim: when the server did not rank,
 * the feed has no reason to give and says nothing.
 *
 * `alreadySaid` lets the page break a run: five cards in a row each printing
 * "Matches your #machine-learning interest" reads as a stutter, so a repeat
 * falls back to the broader sentence. Nothing about the ranking changes.
 */
export function reasonFor(
  itemTags: string[],
  interests: string[],
  personalized: boolean,
  alreadySaid: string | null = null,
): string | null {
  if (!personalized) return null
  if (!interests.length) return null

  const tag = matchedTag(itemTags, interests)
  if (tag && `Matches your #${tag} interest` !== alreadySaid) return `Matches your #${tag} interest`

  const top = stripHash(interests[0] ?? '')
  if (!top) return null
  return `Ranked by your interest in #${top} and recent activity`
}

interface DueLike {
  dueDate: string | null
  daysUntilDue: number | null
  isOverdue: boolean
  status: string
}

/** The deadline's own words, read from the server's `daysUntilDue` — never the browser clock. */
export function dueWord(row: DueLike): string {
  if (!row.dueDate) return 'No date'
  if (row.status === 'COMPLETED') return 'Done'
  if (row.daysUntilDue === null) return ''
  if (row.isOverdue) {
    const past = Math.abs(row.daysUntilDue)
    return past === 1 ? '1 day overdue' : `${past} days overdue`
  }
  if (row.daysUntilDue === 0) return 'Due today'
  if (row.daysUntilDue === 1) return 'Due tomorrow'
  return `Due in ${row.daysUntilDue} days`
}

/**
 * One sentence about the day, built only from numbers the server sent. The
 * headline names the nearest fixed point; the overdue count is stated only when
 * it is above zero, because a zero is not news.
 */
export function briefHeadline(input: {
  openTasks: number
  overdueTasks: number
  nextTask: PlannerTask | null
  pendingIncoming: number
}): string {
  const parts: string[] = []
  // An undated task is not a fixed point; it is only ever counted as open work.
  const next = input.nextTask?.dueDate ? input.nextTask : null

  if (next?.isOverdue) {
    parts.push(`${next.title} is past its deadline`)
  } else if (next) {
    const word = dueWord(next)
    parts.push(word ? `${next.title} — ${word.toLowerCase()}` : next.title)
  }

  if (input.overdueTasks > 0) {
    parts.push(input.overdueTasks === 1 ? '1 task is overdue' : `${input.overdueTasks} tasks are overdue`)
  }
  if (input.pendingIncoming > 0) {
    parts.push(input.pendingIncoming === 1 ? '1 request is waiting on you' : `${input.pendingIncoming} requests are waiting on you`)
  }
  if (input.openTasks > 0 && parts.length === 0) {
    parts.push(input.openTasks === 1 ? '1 task is open' : `${input.openTasks} tasks are open`)
  }

  if (!parts.length) return 'Nothing is due and nothing is waiting on you.'

  const sentence = parts.slice(0, 2).join(', and ')
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`
}

/**
 * The ranked window is not a result count (10-personalization.md §2). The brief
 * states the window it was ranked from and discloses truncation when the server
 * says more rows exist outside it.
 */
export function windowNote(meta: { personalized?: boolean; candidateWindow?: number; total?: number; truncated?: boolean }): string {
  if (!meta.personalized) return ''
  const size = meta.candidateWindow ?? meta.total ?? 0
  if (!size) return ''
  return meta.truncated
    ? `Ranked from the first ${size} matches; more exist beyond the window.`
    : `Ranked across ${size} matches.`
}
