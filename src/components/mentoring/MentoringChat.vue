<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { ApiError } from '@/lib/http'
import { mentoringChatApi, type ChatMessage } from '@/lib/mentoring-api'
import { useMentoringStore } from '@/stores/mentoring'
import { useMeStore } from '@/stores/me'

/**
 * Chat inside a mentoring space is the workspace module's chat (09-realtime.md
 * §4). There is no `/mentoring/.../messages` route: this panel speaks to
 * `/workspaces/:chatWorkspaceId/messages` and the `/workspace` socket, joins on
 * mount, leaves on unmount, and falls back to REST when the socket is down.
 */
const props = defineProps<{
  chatWorkspaceId: string
  /** False for a closed program or a viewer the server has not given a role. */
  canSend?: boolean
  counterpartName: string
}>()

const store = useMentoringStore()
const me = useMeStore()

const messages = ref<ChatMessage[]>([])
const loading = ref(true)
const loadingOlder = ref(false)
const failed = ref(false)
const failureMessage = ref('')
const revoked = ref(false)
const nextCursor = ref<string | null>(null)
const hasMore = ref(false)

const draft = ref('')
const sending = ref(false)
const sendError = ref('')
const rateLimitedUntil = ref(0)
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | null = null

const listEl = ref<HTMLElement | null>(null)
const myId = computed(() => me.profile?.id ?? null)

const lockedOut = computed(() => now.value < rateLimitedUntil.value)
const rateSeconds = computed(() => Math.max(0, Math.ceil((rateLimitedUntil.value - now.value) / 1000)))
const canSendText = computed(
  () =>
    props.canSend !== false &&
    !revoked.value &&
    !sending.value &&
    !lockedOut.value &&
    draft.value.trim().length > 0,
)

function uniqueById(rows: ChatMessage[]): ChatMessage[] {
  const seen = new Set<string>()
  const out: ChatMessage[] = []
  for (const row of rows) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    out.push(row)
  }
  return out
}

async function scrollToBottom(smooth = false) {
  await nextTick()
  const el = listEl.value
  if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
}

async function loadLatest() {
  loading.value = true
  failed.value = false
  failureMessage.value = ''
  try {
    // desc: newest first, so the first page is the end of the conversation.
    const page = await mentoringChatApi.page(props.chatWorkspaceId, { limit: 30, order: 'desc' })
    messages.value = uniqueById([...page.data].reverse())
    nextCursor.value = page.meta.nextCursor
    hasMore.value = page.meta.hasMore
    await scrollToBottom()
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      revoked.value = true
      failureMessage.value = 'You no longer have access to this chat.'
    } else if (error instanceof ApiError && error.status === 400) {
      // An unparseable cursor means restart, never loop.
      failureMessage.value = 'The conversation could not be read. Try again.'
    } else {
      failureMessage.value = 'The conversation could not be loaded. Try again.'
    }
    failed.value = true
  } finally {
    loading.value = false
  }
}

async function loadOlder() {
  if (!nextCursor.value || loadingOlder.value) return
  loadingOlder.value = true
  const el = listEl.value
  const before = el?.scrollHeight ?? 0
  try {
    const page = await mentoringChatApi.page(props.chatWorkspaceId, {
      limit: 30,
      order: 'desc',
      cursor: nextCursor.value,
    })
    const older = [...page.data].reverse()
    messages.value = uniqueById([...older, ...messages.value])
    nextCursor.value = page.meta.nextCursor
    hasMore.value = page.meta.hasMore
    await nextTick()
    // Preserve the reader's place: the list grew upward.
    if (el) el.scrollTop = el.scrollHeight - before
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) {
      nextCursor.value = null
      hasMore.value = false
    }
  } finally {
    loadingOlder.value = false
  }
}

function onSocketMessage(raw: unknown) {
  const message = raw as ChatMessage | null
  if (!message?.id || !message.content) return
  if (messages.value.some((row) => row.id === message.id)) return
  const atBottom = (() => {
    const el = listEl.value
    if (!el) return true
    return el.scrollHeight - el.scrollTop - el.clientHeight < 80
  })()
  messages.value = uniqueById([...messages.value, message])
  if (atBottom) void scrollToBottom(true)
}

function onRevoked(workspaceId: string) {
  if (workspaceId !== props.chatWorkspaceId) return
  revoked.value = true
  messages.value = []
}

async function send() {
  const text = draft.value.trim()
  if (!text || !canSendText.value) return
  sending.value = true
  sendError.value = ''

  const socket = store.socket
  try {
    if (socket?.connected) {
      const ack = await new Promise<{ ok?: boolean; error?: string; message?: ChatMessage }>((resolve) => {
        const timer = setTimeout(() => resolve({ ok: false, error: 'timeout' }), 6000)
        socket.emit('workspace:message', { workspaceId: props.chatWorkspaceId, content: text }, (reply: { ok?: boolean; error?: string; message?: ChatMessage }) => {
          clearTimeout(timer)
          resolve(reply ?? { ok: false, error: 'rejected' })
        })
      })
      if (ack?.ok && ack.message) {
        onSocketMessage(ack.message)
        draft.value = ''
        return
      }
      if (ack?.error === 'rate_limited') {
        rateLimitedUntil.value = Date.now() + 60_000
        sendError.value = 'Slow down: 30 messages a minute. Your draft is kept.'
        return
      }
      if (ack?.error === 'unauthenticated') {
        store.chatError = 'auth'
        sendError.value = 'Your session ended. Sign in again.'
        return
      }
      // Any other refusal falls through to REST, which reports the real reason.
    }

    const created = await mentoringChatApi.send(props.chatWorkspaceId, text)
    onSocketMessage(created)
    draft.value = ''
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 429) {
        rateLimitedUntil.value = Date.now() + 60_000
        sendError.value = 'Slow down: 30 messages a minute. Your draft is kept.'
      } else if (error.status === 403) {
        sendError.value = 'This space is read-only.'
      } else if (error.status === 404) {
        revoked.value = true
        sendError.value = 'You no longer have access to this chat.'
      } else if (error.status === 400) {
        sendError.value = 'That message is too long. Keep it under 4000 characters.'
      } else {
        sendError.value = error.message
      }
    } else {
      sendError.value = 'The message was not sent. Try again.'
    }
  } finally {
    sending.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    void send()
  }
}

onMounted(async () => {
  if (!me.profile) void me.load().catch(() => undefined)
  clock = setInterval(() => (now.value = Date.now()), 1000)
  await loadLatest()
  store.bindChatEvents(onSocketMessage, onRevoked)
  const socket = await store.chatSocket()
  socket?.emit('workspace:join', { workspaceId: props.chatWorkspaceId })
})

onBeforeUnmount(() => {
  if (clock) clearInterval(clock)
  store.socket?.emit('workspace:leave', { workspaceId: props.chatWorkspaceId })
  store.unbindChatEvents()
})

const connectionLabel = computed(() => {
  if (revoked.value) return ''
  if (store.chatError === 'auth') return 'Session ended'
  return store.connected ? 'Live' : 'Reconnecting…'
})

const canLoadOlder = computed(() => hasMore.value && !revoked.value)
</script>

<template>
  <div class="tone tcard flex h-[32rem] flex-col overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]">
    <div class="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--line)] px-4 py-3">
      <div class="min-w-0">
        <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
          Chat with {{ counterpartName }}
        </h2>
        <p class="mt-0.5 flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          <span
            class="inline-block size-1.5 rounded-full"
            :class="revoked ? 'bg-[var(--ink-8)]' : store.connected ? 'bg-[var(--accent)]' : 'bg-[var(--warn)]'"
            aria-hidden="true"
          ></span>
          {{ connectionLabel || 'Private to this program' }}
        </p>
      </div>
      <span class="tone inline-flex h-[var(--badge-h)] shrink-0 items-center gap-1 rounded-full bg-[var(--root-ink-3)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        <UIcon name="i-lucide-lock" class="size-3" />
        Private
      </span>
    </div>

    <!-- Message list: newest at the bottom, older pages prepended upward -->
    <div ref="listEl" class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
      <div v-if="loading" class="space-y-3" aria-busy="true" aria-live="polite">
        <div v-for="n in 4" :key="n" class="h-10 animate-pulse rounded-[var(--radius-control)] bg-[var(--ink-3)]" :class="n % 2 ? 'w-3/5' : 'ml-auto w-2/5'"></div>
      </div>

      <div v-else-if="revoked" class="rounded-[var(--radius-control)] bg-[var(--root-ink-3)] px-4 py-3">
        <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
          You no longer have access to this chat.
        </p>
        <p class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          Messages you sent earlier stay in the record held by the campus.
        </p>
      </div>

      <div v-else-if="failed" class="rounded-[var(--radius-control)] px-4 py-3">
        <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">{{ failureMessage }}</p>
        <button type="button" class="mt-2 text-[length:var(--text-meta)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-2 hover:decoration-current" @click="loadLatest">
          Try again
        </button>
      </div>

      <template v-else>
        <div v-if="canLoadOlder" class="mb-3 flex justify-center">
          <button
            type="button"
            class="inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3 text-[length:var(--text-meta)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] disabled:opacity-55"
            :disabled="loadingOlder"
            @click="loadOlder"
          >
            <UIcon :name="loadingOlder ? 'i-lucide-loader-circle' : 'i-lucide-chevron-up'" class="size-3.5" :class="loadingOlder ? 'animate-spin' : ''" />
            Earlier messages
          </button>
        </div>

        <p v-if="!messages.length" class="py-8 text-center text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-10)]">
          No messages yet. Say what you want out of the first session.
        </p>

        <ol class="space-y-3">
          <li
            v-for="message in messages"
            :key="message.id"
            class="flex items-end gap-2.5"
            :class="message.sender.id === myId ? 'flex-row-reverse' : ''"
          >
            <UserAvatar :name="message.sender.fullName" :avatar-url="message.sender.avatarUrl" :size="26" tone="ink" class="mb-0.5" />
            <div class="min-w-0 max-w-[78%]">
              <div
                class="rounded-[var(--radius-control)] px-3 py-2 text-[length:var(--text-body)] leading-[1.55]"
                :class="
                  message.sender.id === myId
                    ? 'bg-[var(--accent-wash)] text-[var(--ink-12)]'
                    : 'bg-[var(--ink-3)] text-[var(--ink-12)]'
                "
              >
                <p class="whitespace-pre-line break-words">{{ message.content }}</p>
              </div>
              <p class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]" :class="message.sender.id === myId ? 'text-right' : ''">
                <span v-if="message.sender.id !== myId" class="mr-1.5 text-[var(--ink-11)]">{{ message.sender.fullName.split(' ')[0] }}</span>
                <RelativeTime :value="message.createdAt" mode="relative" />
              </p>
            </div>
          </li>
        </ol>
      </template>
    </div>

    <!-- Composer -->
    <form v-if="!revoked" class="shrink-0 border-t border-[color:var(--line)] p-3" @submit.prevent="send">
      <label for="chat-draft" class="sr-only">Message</label>
      <textarea
        id="chat-draft"
        v-model="draft"
        rows="2"
        maxlength="4000"
        :disabled="canSend === false"
        :placeholder="canSend === false ? 'This program is closed. You can still read the history.' : 'Write a message. Enter sends, Shift + Enter adds a line.'"
        class="w-full resize-none rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 py-2.5 text-[length:var(--text-field)] leading-[1.55] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60"
        @keydown="onKeydown"
      ></textarea>

      <div class="mt-2 flex items-center justify-between gap-3">
        <p class="min-w-0 text-[length:var(--text-meta)] leading-[var(--leading-meta)]" :class="sendError ? 'text-[var(--signal)]' : 'text-[var(--ink-10)]'">
          <template v-if="lockedOut">Slow down: try again in <span class="tnum">{{ rateSeconds }}</span> s.</template>
          <template v-else-if="sendError">{{ sendError }}</template>
          <template v-else-if="canSend === false">Read-only history.</template>
          <template v-else>{{ draft.trim().length }}/4000</template>
        </p>
        <button
          type="submit"
          class="tone inline-flex h-[var(--control-h-compact)] shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale,opacity] duration-[var(--dur-hover)] hover:opacity-90 active:scale-[0.97] disabled:opacity-55"
          :disabled="!canSendText"
        >
          <UIcon :name="sending ? 'i-lucide-loader-circle' : 'i-lucide-send'" class="size-3.5" :class="sending ? 'animate-spin' : ''" />
          Send
        </button>
      </div>
    </form>
  </div>
</template>

