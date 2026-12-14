import { defineStore } from 'pinia'
import { reactive } from 'vue'
import { discussionsApi, type VoteResult } from '@/lib/discussions-api'
import { usePersonalizationStore } from '@/stores/personalization'

export interface VoteState {
  score: number
  viewerVote: number
  /** Last value the server confirmed — the revert target when a request fails. */
  serverScore: number
  serverVote: number
  pending: boolean
}

/**
 * Vote state is the one discussion value that must outlive navigation: a card
 * voted on in the feed and then opened must show the same score, and a failed
 * request must restore the last server truth rather than an optimistic guess.
 * Everything else stays page-local.
 *
 * The server owns the toggle. We mirror its rule for the single optimistic tick,
 * then adopt the response verbatim (03-discussions.md §Voting semantics).
 */
export const useDiscussionVotes = defineStore('discussion-votes', () => {
  const votes = reactive<Record<string, VoteState>>({})
  const personalization = usePersonalizationStore()

  function seed(id: string, score: number, viewerVote: number) {
    const existing = votes[id]
    if (existing?.pending) return
    votes[id] = {
      score,
      viewerVote,
      serverScore: score,
      serverVote: viewerVote,
      pending: false,
    }
  }

  function stateOf(id: string) {
    return votes[id] ?? null
  }

  function apply(id: string, result: VoteResult) {
    const state = votes[id]
    if (!state) return
    state.score = result.score
    state.viewerVote = result.viewerVote
    state.serverScore = result.score
    state.serverVote = result.viewerVote
  }

  /** Returns true when the request landed, false when it was reverted. */
  async function vote(id: string, value: 1 | -1): Promise<boolean> {
    const state = votes[id]
    if (!state || state.pending) return false

    const turningOff = state.viewerVote === value
    const previous = { score: state.score, viewerVote: state.viewerVote }

    state.pending = true
    state.viewerVote = turningOff ? 0 : value
    state.score = state.score - previous.viewerVote + state.viewerVote

    try {
      const result = await discussionsApi.vote(id, value)
      apply(id, result)
      personalization.invalidate()
      return true
    } catch {
      state.score = previous.score
      state.viewerVote = previous.viewerVote
      state.serverScore = previous.score
      state.serverVote = previous.viewerVote
      return false
    } finally {
      state.pending = false
    }
  }

  /** Used when the API returns `viewerVote` on the detail payload after a refetch. */
  function adopt(id: string, score: number, viewerVote: number) {
    const state = votes[id]
    if (!state) return seed(id, score, viewerVote)
    if (state.pending) return
    state.score = score
    state.viewerVote = viewerVote
    state.serverScore = score
    state.serverVote = viewerVote
  }

  function forget(id: string) {
    delete votes[id]
  }

  function clear() {
    for (const key of Object.keys(votes)) delete votes[key]
  }

  return { votes, seed, stateOf, adopt, vote, forget, clear }
})
