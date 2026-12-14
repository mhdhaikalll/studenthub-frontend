<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from '@nuxt/ui/composables/useToast'
import EmptyState from '@/components/common/EmptyState.vue'
import { useItemReveal } from '@/composables/useMotion'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import TagList from '@/components/common/TagList.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import VoteRail from '@/components/discussions/VoteRail.vue'
import ReportDialog from '@/components/moderation/ReportDialog.vue'
import { campusInstant } from '@/composables/useCampusClock'
import { ApiError } from '@/lib/http'
import {
  DISCUSSION_LIMITS,
  discussionsApi,
  type Discussion,
  type DiscussionComment,
} from '@/lib/discussions-api'
import { useAuthStore } from '@/stores/auth'
import { useDiscussionVotes } from '@/stores/discussions'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const me = useMeStore()
const votes = useDiscussionVotes()
const personalization = usePersonalizationStore()
const toast = useToast()

const discussion = ref<Discussion | null>(null)
const comments = ref<DiscussionComment[]>([])

/** Replies settle in once per thread; a new vote never replays them. */
const reveal = useItemReveal(() => comments.value.map((comment) => comment.id).join('|'))
reveal.follow(() => comments.value)
const commentCount = ref(0)
const loading = ref(true)
const commentsLoading = ref(true)
const notFound = ref(false)
const failed = ref(false)
const commentsFailed = ref(false)

const meId = computed(() => me.profile?.id ?? auth.user?.id ?? null)
const isOwner = computed(() => Boolean(discussion.value && meId.value && discussion.value.authorId === meId.value))

const voteState = computed(() => (discussion.value ? votes.stateOf(discussion.value.id) : null))
const score = computed(() => voteState.value?.score ?? discussion.value?.score ?? 0)
const viewerVote = computed(() => voteState.value?.viewerVote ?? discussion.value?.viewerVote ?? 0)
const votePending = computed(() => voteState.value?.pending ?? false)

const paragraphs = computed(() => {
  const raw = discussion.value?.content ?? ''
  return raw.split(/\n{2,}/).map((block) => block.trimEnd()).filter((block) => block.length > 0)
})

// ── Comment composer ─────────────────────────────────────────────────────────
const draft = ref('')
const posting = ref(false)
const composerError = ref('')
const draftEl = ref<HTMLTextAreaElement | null>(null)

const draftLength = computed(() => draft.value.trim().length)
const canPost = computed(
  () =>
    auth.isAuthenticated &&
    !posting.value &&
    draftLength.value >= DISCUSSION_LIMITS.commentMin &&
    draftLength.value <= DISCUSSION_LIMITS.commentMax,
)

async function post() {
  if (!canPost.value || !discussion.value) return
  composerError.value = ''
  posting.value = true
  try {
    const created = await discussionsApi.addComment(discussion.value.id, draft.value.trim())
    // API order is oldest first; append rather than re-sort.
    comments.value = [...comments.value, created]
    commentCount.value += 1
    draft.value = ''
    personalization.invalidate()
  } catch (error) {
    composerError.value =
      error instanceof ApiError
        ? error.status === 429
          ? 'Too many comments. Wait a moment and try again.'
          : error.message
        : 'Your comment was not posted. Try again.'
  } finally {
    posting.value = false
  }
}

// ── Comment edit / delete ────────────────────────────────────────────────────
const editingId = ref<string | null>(null)
const editDraft = ref('')
const editSaving = ref(false)
const editError = ref('')
const confirmingCommentId = ref<string | null>(null)
const removingCommentId = ref<string | null>(null)

function beginEdit(comment: DiscussionComment) {
  editingId.value = comment.id
  editDraft.value = comment.content
  editError.value = ''
  confirmingCommentId.value = null
}

function cancelEdit() {
  editingId.value = null
  editDraft.value = ''
  editError.value = ''
}

async function saveEdit(comment: DiscussionComment) {
  if (!discussion.value || editSaving.value) return
  const content = editDraft.value.trim()
  if (content.length < DISCUSSION_LIMITS.commentMin) {
    editError.value = `At least ${DISCUSSION_LIMITS.commentMin} characters.`
    return
  }
  editSaving.value = true
  editError.value = ''
  try {
    const updated = await discussionsApi.updateComment(discussion.value.id, comment.id, content)
    comments.value = comments.value.map((row) =>
      row.id === comment.id ? { ...row, content: updated.content, updatedAt: updated.updatedAt } : row,
    )
    cancelEdit()
  } catch (error) {
    editError.value = error instanceof ApiError ? error.message : 'Could not save the edit. Try again.'
  } finally {
    editSaving.value = false
  }
}

async function removeComment(comment: DiscussionComment) {
  if (!discussion.value || removingCommentId.value) return
  removingCommentId.value = comment.id
  try {
    await discussionsApi.removeComment(discussion.value.id, comment.id)
    comments.value = comments.value.filter((row) => row.id !== comment.id)
    commentCount.value = Math.max(0, commentCount.value - 1)
    confirmingCommentId.value = null
  } catch (error) {
    toast.add({
      title: 'Comment not deleted',
      description: error instanceof ApiError ? error.message : 'Try again.',
      color: 'error',
      icon: 'i-lucide-circle-alert',
    })
  } finally {
    removingCommentId.value = null
  }
}

// ── Owner actions ────────────────────────────────────────────────────────────
const confirmingDelete = ref(false)
const deleting = ref(false)
const deleteError = ref('')

/**
 * 12-reports.md §Call sites — the thread is the reportable target, never a
 * comment inside it: the server resolves the owner from the discussion id, so a
 * comment id would answer 404. The action is hidden from the author because the
 * server refuses a report of your own content.
 */
const reportOpen = ref(false)

async function removeDiscussion() {
  if (!discussion.value || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await discussionsApi.remove(discussion.value.id)
    votes.forget(discussion.value.id)
    personalization.invalidate()
    toast.add({ title: 'Discussion deleted', color: 'primary', icon: 'i-lucide-trash-2' })
    void router.replace('/discussions')
  } catch (error) {
    deleteError.value =
      error instanceof ApiError && error.message ? error.message : 'Could not delete this discussion.'
    deleting.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && confirmingDelete.value) confirmingDelete.value = false
}

// ── Data ────────────────────────────────────────────────────────────────────
const discussionId = computed(() => String(route.params.id ?? ''))

/**
 * Publishing lands here with a marker rather than a bare page: a thread you just
 * posted is confirmed in place, so the visitor is not left wondering whether it
 * went through. The marker is cleared immediately so a reload does not repeat it.
 */

function confirmPublish() {
  const state = route.query.published
  if (state !== 'created' && state !== 'updated') return
  toast.add({
    title: state === 'created' ? 'Question posted' : 'Changes saved',
    description: state === 'created' ? 'It is on the board now. Answers will appear here.' : 'Everyone sees the new version.',
    icon: 'i-lucide-circle-check',
    color: 'success',
  })
  const query = { ...route.query }
  delete query.published
  void router.replace({ path: route.path, query, hash: route.hash })
}

async function load() {
  loading.value = true
  notFound.value = false
  failed.value = false
  discussion.value = null

  try {
    const data = await discussionsApi.detail(discussionId.value)
    discussion.value = data
    commentCount.value = data.commentCount
    votes.adopt(data.id, data.score, data.viewerVote)
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else failed.value = true
    loading.value = false
    return
  }

  loading.value = false
  confirmPublish()
  void loadComments()
}

async function loadComments() {
  commentsLoading.value = true
  commentsFailed.value = false
  try {
    // Render the API order (oldest first). Never client-sort.
    comments.value = await discussionsApi.comments(discussionId.value)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound.value = true
    else commentsFailed.value = true
  } finally {
    commentsLoading.value = false
  }
}

onMounted(() => {
  void load()
  if (auth.isAuthenticated && !me.profile) void me.load().catch(() => undefined)
  window.addEventListener('keydown', onKeydown)
})

watch(discussionId, () => {
  void load()
})

function onVote(value: 1 | -1) {
  if (!discussion.value || !auth.isAuthenticated) return
  void votes.vote(discussion.value.id, value)
}

const commentTime = (value: string) => campusInstant(value)
</script>

<template>
  <div class="mx-auto max-w-[78rem]">
    <!-- Loading: the thread's own shape, quiet until the answer lands -->
    <SkeletonBlock v-if="loading" aria-busy="true" :replies="2" />

    <!-- 404: hidden, deleted, or malformed id — never "forbidden" -->
    <div v-else-if="notFound" class="py-13">
      <EmptyState
        icon="i-lucide-message-square-dashed"
        title="This discussion is not available"
        description="It may have been removed, or the link may be wrong."
        action-label="Back to discussions"
        @action="router.push('/discussions')"
      />
    </div>

    <ErrorState
      v-else-if="failed"
      title="This discussion could not be loaded"
      message="Try again in a moment."
      @retry="load"
    />

    <article v-else-if="discussion" class="grid gap-x-11 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div class="min-w-0">
        <RouterLink
          to="/discussions"
          class="inline-flex items-center gap-2.5 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
        >
          <UIcon name="i-lucide-arrow-left" class="size-3.5" />
          All discussions
        </RouterLink>

        <header class="mt-5 border-b border-[var(--rule)] pb-7">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2.5">
            <span class="inline-flex h-5 items-center rounded-[4px] bg-[var(--canvas-sunk)] px-2.5 text-[15px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-soft)]">
              {{ discussion.category }}
            </span>
            <span
              v-if="discussion.courseCode"
              class="tnum inline-flex h-5 items-center rounded-[4px] border border-[var(--rule)] px-2.5 text-[15px] font-medium text-[var(--ink-faint)]"
            >
              {{ discussion.courseCode }}
            </span>
            <span
              v-if="(discussion.matchScore ?? 0) >= 0.85"
              class="inline-flex h-5 items-center gap-2 rounded-[4px] bg-[var(--accent-wash)] px-2.5 text-[15px] font-medium text-[var(--accent-ink)]"
            >
              <UIcon name="i-lucide-sparkles" class="size-3" />
              Relevant to you
            </span>
          </div>

          <h1 class="mt-3.5 max-w-[64rem] text-[1.72rem] font-semibold leading-[1.18] tracking-[-0.022em] text-balance">
            {{ discussion.title }}
          </h1>

          <div class="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <div class="flex items-center gap-3.5">
              <UserAvatar :name="discussion.author.fullName" :avatar-url="discussion.author.avatarUrl" :size="32" />
              <div class="min-w-0">
                <RouterLink
                  :to="`/users/${discussion.author.id}`"
                  class="block text-[15px] font-medium leading-tight transition-colors hover:text-[var(--accent-ink)]"
                >
                  {{ discussion.author.fullName }}
                </RouterLink>
                <p class="mt-1.5 text-[15px] leading-tight text-[var(--ink-faint)] font-medium">
                  <time :datetime="discussion.createdAt" :title="commentTime(discussion.createdAt)">
                    {{ commentTime(discussion.createdAt) }}
                  </time>
                  <span v-if="discussion.updatedAt !== discussion.createdAt"> · edited</span>
                </p>
              </div>
            </div>

            <div v-if="isOwner" class="ml-auto flex items-center gap-2.5">
              <RouterLink
                :to="`/discussions/${discussion.id}/edit`"
                class="inline-flex h-8 items-center gap-2.5 rounded-[5px] border border-[var(--rule)] px-3.5 text-[15px] font-medium transition-colors hover:border-[var(--ink-faint)]"
              >
                <UIcon name="i-lucide-pen-line" class="size-3.5" />
                Edit
              </RouterLink>
              <button
                type="button"
                class="inline-flex h-8 items-center gap-2.5 rounded-[5px] border border-[var(--rule)] px-3.5 text-[15px] font-medium text-[var(--signal)] transition-colors hover:border-[var(--signal)]"
                @click="confirmingDelete = true"
              >
                <UIcon name="i-lucide-trash-2" class="size-3.5" />
                Delete
              </button>
            </div>

            <!--
              Report: the one flow for all modules. A signed-in student who did
              not write the thread can file it; an anonymous visitor is offered
              sign-in instead of a button that would 401.
            -->
            <div v-else-if="auth.isAuthenticated" class="ml-auto">
              <button
                type="button"
                class="inline-flex h-8 items-center gap-2.5 rounded-[5px] border border-[var(--rule)] px-3.5 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--ink-faint)] hover:text-[var(--ink)]"
                @click="reportOpen = true"
              >
                <UIcon name="i-lucide-flag" class="size-3.5" />
                Report
              </button>
            </div>
          </div>

          <div v-if="discussion.tags.length" class="mt-5">
            <TagList :tags="discussion.tags" prefix="#" size="md" />
          </div>
        </header>

        <!-- Vote rail on desktop; inline under the body on mobile -->
        <div class="flex gap-6 pt-7">
          <VoteRail
            class="hidden lg:flex"
            :score="score"
            :viewer-vote="viewerVote"
            :pending="votePending"
            :disabled="!auth.isAuthenticated"
            @vote="onVote"
          />

          <div class="min-w-0 flex-1">
            <div class="space-y-5">
              <p
                v-for="(block, index) in paragraphs"
                :key="index"
                class="max-w-[72ch] whitespace-pre-line text-[18px] leading-[1.68] text-[var(--ink)]"
              >
                {{ block }}
              </p>
            </div>

            <div class="mt-6 flex flex-wrap items-center gap-5 border-t border-[var(--rule)] pt-5 lg:hidden">
              <VoteRail
                orientation="inline"
                :score="score"
                :viewer-vote="viewerVote"
                :pending="votePending"
                :disabled="!auth.isAuthenticated"
                @vote="onVote"
              />
              <p v-if="!auth.isAuthenticated" class="text-[15px] text-[var(--ink-faint)] font-medium">
                <RouterLink to="/login" class="font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]">
                  Sign in
                </RouterLink>
                to vote.
              </p>
            </div>

            <!-- Comments -->
            <section class="mt-11" aria-labelledby="comments-heading">
              <div class="flex items-baseline justify-between gap-4">
                <h2 id="comments-heading" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
                  {{ commentCount }} {{ commentCount === 1 ? 'comment' : 'comments' }}
                </h2>
                <span class="text-[15px] text-[var(--ink-faint)] font-medium">Oldest first</span>
              </div>

              <div v-if="commentsLoading" class="mt-5 space-y-4" aria-busy="true">
                <div v-for="n in 2" :key="n" class="flex gap-4 rounded-[var(--radius-control)] border border-[color:var(--line)] p-4">
                  <div class="sk size-8 shrink-0 rounded-full"></div>
                  <div class="min-w-0 flex-1 space-y-3">
                    <div class="sk h-3 w-32"></div>
                    <div class="sk h-3 w-full"></div>
                  </div>
                </div>
              </div>

              <div v-else-if="commentsFailed" class="mt-5 rounded-[6px] border border-[var(--rule)] px-5 py-4">
                <p class="text-[15px] text-[var(--ink-soft)] font-medium">Comments could not be loaded.</p>
                <button
                  type="button"
                  class="mt-2.5 text-[15px] font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]"
                  @click="loadComments"
                >
                  Try again
                </button>
              </div>

              <p v-else-if="comments.length === 0" class="mt-5 border-y border-[var(--rule)] py-7 text-[17px] leading-[1.6] text-[var(--ink-soft)] font-medium">
                No replies yet.
                <template v-if="auth.isAuthenticated">An answer here is worth more than a view.</template>
                <template v-else>
                  <RouterLink to="/login" class="font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]">
                    Sign in
                  </RouterLink>
                  to answer.
                </template>
              </p>

              <ol v-else class="mt-5 space-y-4">
                <li
                  v-for="comment in comments"
                      :ref="reveal.row"
                  :key="comment.id"
                  class="rounded-[8px] border border-[var(--rule)] bg-[var(--canvas)] px-5 py-4.5"
                >
                  <div class="flex items-start gap-4">
                    <UserAvatar :name="comment.author.fullName" :avatar-url="comment.author.avatarUrl" :size="28" tone="ink" />

                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-baseline gap-x-3.5 gap-y-2">
                        <RouterLink
                          :to="`/users/${comment.author.id}`"
                          class="text-[15px] font-medium transition-colors hover:text-[var(--accent-ink)]"
                        >
                          {{ comment.author.fullName }}
                        </RouterLink>
                        <span class="tnum text-[15px] text-[var(--ink-faint)] font-medium" :title="commentTime(comment.createdAt)">
                          {{ commentTime(comment.createdAt) }}
                        </span>
                        <span v-if="comment.updatedAt !== comment.createdAt" class="text-[15px] text-[var(--ink-faint)] font-medium">edited</span>
                      </div>

                      <div v-if="editingId === comment.id" class="mt-3">
                        <textarea
                          v-model="editDraft"
                          rows="3"
                          :maxlength="DISCUSSION_LIMITS.commentMax"
                          class="w-full resize-y rounded-[6px] bg-[var(--canvas)] px-4 py-3 text-[17px] leading-[1.6] text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] outline-none transition-[box-shadow] focus:ring-2 focus:ring-[var(--accent-ink)] font-medium"
                          aria-label="Edit comment"
                        ></textarea>
                        <p v-if="editError" class="mt-2 text-[15px] text-[var(--signal)] font-medium">{{ editError }}</p>
                        <div class="mt-3 flex items-center gap-3">
                          <button
                            type="button"
                            class="inline-flex h-8 items-center gap-2.5 rounded-[5px] bg-[var(--accent)] px-4 text-[15px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)] disabled:opacity-55"
                            :disabled="editSaving"
                            @click="saveEdit(comment)"
                          >
                            <UIcon v-if="editSaving" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
                            Save
                          </button>
                          <button
                            type="button"
                            class="inline-flex h-8 items-center rounded-[5px] px-3.5 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--canvas-sunk)]"
                            @click="cancelEdit"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>

                      <p v-else class="mt-2 whitespace-pre-line text-[17px] leading-[1.6] text-[var(--ink)] font-medium">
                        {{ comment.content }}
                      </p>
                    </div>

                    <!-- Owner-only controls; the server still decides -->
                    <div
                      v-if="meId && comment.authorId === meId && editingId !== comment.id"
                      class="flex shrink-0 items-center gap-1.5"
                    >
                      <button
                        type="button"
                        class="grid size-7 place-items-center rounded-[4px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--canvas-sunk)] hover:text-[var(--ink)]"
                        aria-label="Edit your comment"
                        @click="beginEdit(comment)"
                      >
                        <UIcon name="i-lucide-pen-line" class="size-3.5" />
                      </button>
                      <button
                        v-if="confirmingCommentId !== comment.id"
                        type="button"
                        class="grid size-7 place-items-center rounded-[4px] text-[var(--ink-faint)] transition-colors hover:bg-[var(--signal-wash)] hover:text-[var(--signal)]"
                        aria-label="Delete your comment"
                        @click="confirmingCommentId = comment.id"
                      >
                        <UIcon name="i-lucide-trash-2" class="size-3.5" />
                      </button>
                    </div>
                  </div>

                  <div
                    v-if="confirmingCommentId === comment.id"
                    class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[6px] bg-[var(--signal-wash)] px-4 py-3"
                  >
                    <p class="text-[15px] text-[var(--ink)] font-medium">Delete this comment?</p>
                    <div class="flex items-center gap-3">
                      <button
                        type="button"
                        class="inline-flex h-7 items-center rounded-[5px] px-3 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:bg-[var(--canvas-sunk)]"
                        @click="confirmingCommentId = null"
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        class="inline-flex h-7 items-center gap-2.5 rounded-[5px] bg-[var(--signal)] px-3.5 text-[15px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-55"
                        :disabled="removingCommentId === comment.id"
                        @click="removeComment(comment)"
                      >
                        <UIcon v-if="removingCommentId === comment.id" name="i-lucide-loader-circle" class="size-3 animate-spin" />
                        Delete
                      </button>
                    </div>
                  </div>
                </li>
              </ol>

              <!-- New comment -->
              <form v-if="auth.isAuthenticated" class="mt-6" novalidate @submit.prevent="post">
                <label for="comment-body" class="mb-2.5 block text-[15px] font-medium text-[var(--ink-soft)]">Add your answer</label>
                <textarea
                  id="comment-body"
                  ref="draftEl"
                  v-model="draft"
                  rows="3"
                  :maxlength="DISCUSSION_LIMITS.commentMax"
                  placeholder="What do you know about this? Concrete beats polite."
                  class="w-full resize-y rounded-[6px] bg-[var(--canvas)] px-4.5 py-4 text-[18px] leading-[1.6] text-[var(--ink)] ring-1 ring-inset ring-[var(--rule)] outline-none transition-[box-shadow] placeholder:text-[var(--ink-faint)] hover:ring-[var(--ink-faint)] focus:ring-2 focus:ring-[var(--accent-ink)]"
                ></textarea>

                <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p class="text-[15px] leading-snug font-medium" :class="composerError ? 'text-[var(--signal)]' : 'text-[var(--ink-faint)]'">
                    {{ composerError || `Plain text, ${DISCUSSION_LIMITS.commentMin}–${DISCUSSION_LIMITS.commentMax} characters.` }}
                  </p>
                  <div class="flex items-center gap-4">
                    <span class="tnum text-[15px] font-medium" :class="draftLength > DISCUSSION_LIMITS.commentMax ? 'text-[var(--signal)]' : 'text-[var(--ink-faint)]'">
                      {{ draftLength }}/{{ DISCUSSION_LIMITS.commentMax }}
                    </span>
                    <button
                      type="submit"
                      class="inline-flex h-9 items-center gap-2.5 rounded-[6px] bg-[var(--accent)] px-4.5 text-[15px] font-medium text-[var(--on-accent)] transition-[background-color,transform] duration-150 hover:bg-[var(--accent-deep)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
                      :disabled="!canPost"
                    >
                      <UIcon v-if="posting" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
                      {{ posting ? 'Posting…' : 'Post answer' }}
                    </button>
                  </div>
                </div>
              </form>

              <div v-else class="mt-6 rounded-[6px] border border-dashed border-[var(--panel-line)] px-5 py-4.5">
                <p class="text-[15px] text-[var(--ink-soft)] font-medium">
                  <RouterLink to="/login" class="font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]">
                    Sign in
                  </RouterLink>
                  to answer this question.
                </p>
              </div>
            </section>
          </div>
        </div>
      </div>

      <!-- Context rail -->
      <aside class="mt-11 space-y-6 border-t border-[var(--rule)] pt-7 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-9 lg:pt-0">
        <section aria-labelledby="thread-stats">
          <h2 id="thread-stats" class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">
            This thread
          </h2>
          <dl class="mt-3.5 divide-y divide-[var(--rule)] border-y border-[var(--rule)] text-[15px] font-medium">
            <div class="flex items-baseline justify-between gap-4 py-3.5">
              <dt class="text-[var(--ink-soft)]">Score</dt>
              <dd class="tnum font-semibold" :class="score > 0 ? 'text-[var(--accent-ink)]' : score < 0 ? 'text-[var(--signal)]' : ''">
                {{ score }}
              </dd>
            </div>
            <div class="flex items-baseline justify-between gap-4 py-3.5">
              <dt class="text-[var(--ink-soft)]">Comments</dt>
              <dd class="tnum font-semibold">{{ commentCount }}</dd>
            </div>
            <div class="flex items-baseline justify-between gap-4 py-3.5">
              <dt class="text-[var(--ink-soft)]">Asked</dt>
              <dd class="text-right font-medium">
                <RelativeTime :value="discussion.createdAt" mode="absolute" />
              </dd>
            </div>
          </dl>
        </section>

        <section v-if="discussion.tags.length">
          <h2 class="text-[15px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-faint)]">Tags</h2>
          <p class="mt-3 text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
            In the order the author set them. The first carries the most weight in ranking.
          </p>
          <div class="mt-3">
            <TagList :tags="discussion.tags" prefix="#" />
          </div>
        </section>

        <section class="mt-5 rounded-[8px] border border-[var(--rule)] px-4.5 py-4">
          <h2 class="text-[15px] font-semibold text-[var(--ink)]">Reporting this thread</h2>
          <p class="mt-2 text-[15px] leading-[1.55] text-[var(--ink-soft)] font-medium">
            A report reaches the campus admins, not the author, and your name is not shown to them. Replies are not
            separate targets: reporting the thread covers them.
          </p>
          <button
            v-if="auth.isAuthenticated && !isOwner"
            type="button"
            class="mt-3 inline-flex h-8 items-center gap-2.5 rounded-[5px] border border-[var(--rule)] bg-[var(--surface-top)] px-3.5 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--ink-faint)] hover:text-[var(--ink)]"
            @click="reportOpen = true"
          >
            <UIcon name="i-lucide-flag" class="size-3.5" />
            Report this discussion
          </button>
          <p v-else-if="isOwner" class="mt-3 text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
            This is your thread, so it cannot be reported from here.
          </p>
          <RouterLink
            v-if="auth.isAuthenticated"
            to="/reports"
            class="mt-3 inline-flex items-center gap-1.5 text-[15px] leading-[1.5] font-medium text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)]"
          >
            What you have reported
            <UIcon name="i-lucide-arrow-up-right" class="size-3" />
          </RouterLink>
        </section>
      </aside>
    </article>

    <!-- 12-reports.md §Call sites — one dialog for every module -->
    <ReportDialog
      v-if="discussion"
      v-model:open="reportOpen"
      target-type="DISCUSSION"
      :target-id="discussion.id"
      :target-label="discussion.title"
    />

    <!-- Delete confirmation: consequences stated before the action -->
    <div
      v-if="confirmingDelete && discussion"
      class="fixed inset-0 z-50 grid place-items-center bg-[var(--rail)]/45 px-5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-title"
      @click.self="confirmingDelete = false"
    >
      <div class="w-full max-w-[26rem] rounded-[10px] border border-[var(--rule)] bg-[var(--canvas)] p-6 shadow-[0_18px_50px_-20px_rgba(16,24,8,0.55)]">
        <h2 id="delete-title" class="text-[1.15rem] font-semibold tracking-[-0.015em]">Delete this discussion?</h2>
        <p class="mt-3 text-[15px] leading-[1.6] text-[var(--ink-soft)] font-medium">
          This also deletes all {{ commentCount }} {{ commentCount === 1 ? 'comment' : 'comments' }}. It cannot be undone.
        </p>
        <p v-if="deleteError" class="mt-3 text-[15px] text-[var(--signal)] font-medium">{{ deleteError }}</p>
        <div class="mt-5 flex items-center justify-end gap-3">
          <button
            type="button"
            class="inline-flex h-9 items-center rounded-[6px] border border-[var(--rule)] px-4.5 text-[15px] font-medium transition-colors hover:border-[var(--ink-faint)]"
            @click="confirmingDelete = false"
          >
            Keep it
          </button>
          <button
            type="button"
            class="inline-flex h-9 items-center gap-2.5 rounded-[6px] bg-[var(--signal)] px-4.5 text-[15px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-55"
            :disabled="deleting"
            @click="removeDiscussion"
          >
            <UIcon v-if="deleting" name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            {{ deleting ? 'Deleting…' : 'Delete discussion' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>




