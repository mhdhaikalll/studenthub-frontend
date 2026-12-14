<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import ChatComposer from '@/components/workspaces/ChatComposer.vue'
import MessageLane from '@/components/workspaces/MessageLane.vue'
import { useCooldown } from '@/composables/useCooldown'
import { ApiError } from '@/lib/http'
import {
  asMessage,
  isAtBottom,
  mergeMessages,
  optimisticId,
  type ChatRow,
} from '@/lib/workspace-chat'
import { WORKSPACE_LIMITS, workspacesApi, type WorkspaceDetail } from '@/lib/workspaces-api'
import { useMeStore } from '@/stores/me'
import { describeChatFailure, useSocketStore } from '@/stores/socket'

/**
 * 06-workspaces.md §Page 3 — the room's chat. Cursor pagination only, the socket
 * when it is live and REST when it is not, optimistic rows replaced by their
 * broadcast, and a revoked membership that evicts the pane immediately
 * (09-realtime.md §4). The component never creates a socket: it subscribes to the
 * shared store and closes the room on unmount.
 */
const props = defineProps<{
  workspace: WorkspaceDetail
  /** Filled from the roster where the viewer is a member; used for sender names. */
  names?: Record<string, string>
}>()

const emit = defineEmits<{ revoked: [] }>()

const me = useMeStore()
const sockets = useSocketStore()

const LIMIT = WORKSPACE_LIMITS.chatPage

const rows = ref<ChatRow[]>([])
const loading = ref(true)
const loadingOlder = ref(false)
const failed = ref(false)
const failureMessage = ref('')
const hasMore = ref(false)
const nextCursor = ref<string | null>(null)

const draft = ref('')
const sending = ref(false)
const sendError = ref('')
const cooldown = useCooldown()
const cooldownSeconds = computed(() => cooldown.seconds.value)

const listWrap = ref<HTMLElement | null>(null)
const composer = ref<InstanceType<typeof ChatComposer> | null>(null)

const myId = computed(() => me.profile?.id ?? null)
const canSend = computed(
  () => Boolean(props.workspace.viewerIsMember && !props.workspace.isLocked),
)

const senderNames = computed<Record<string, string>>(() => {
  const map: Record<string, string> = { ...props.names }
  for (const member of props.workspace.members) map[member.userId] = member.user.fullName
  if (me.profile) map[me.profile.id] = me.profile.fullName
  return map
})

/**
 * Honest about the transport: a live room delivers messages without a refetch,
 * while the REST fallback still sends, just without push. A refused socket is not
 * presented as a broken session.
 */
const liveHint = computed(() =>
  sockets.chatLive ? 'Messages arrive as they are sent' : 'Real-time updates are unavailable; the room still refreshes',
)

const composerHint = computed(() =>
  !props.workspace.viewerIsMember
    ? 'Join this group to send messages.'
    : 'This group is read-only right now.',
)

function scroller(): HTMLElement | null {
  return listWrap.value?.querySelector<HTMLElement>('.chat-scroll') ?? null
}

async function scrollToEnd(smooth = false) {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  const el = scroller()
  if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
}

/** The latest page ends the conversation; older pages prepend above it. */
async function loadLatest() {
  loading.value = rows.value.length === 0
  failed.value = false
  failureMessage.value = ''
  try {
    const page = await workspacesApi.messages(props.workspace.id, { limit: LIMIT, order: 'desc' })
    rows.value = mergeMessages([], [...page.data].reverse())
    nextCursor.value = page.meta.nextCursor
    hasMore.value = page.meta.hasMore
    await scrollToEnd()
  } catch (error) {
    failed.value = true
    if (error instanceof ApiError && error.status === 404) {
      failureMessage.value = 'You no longer have access to this group.'
      emit('revoked')
      return
    }
    failureMessage.value = describeChatFailure(error)
  } finally {
    loading.value = false
  }
}

/** The cursor from the page just fetched, never `meta` re-read after a prepend. */
async function loadOlder() {
  if (!nextCursor.value || loadingOlder.value) return
  loadingOlder.value = true
  const el = scroller()
  const before = el?.scrollHeight ?? 0
  const cursor = nextCursor.value
  try {
    const page = await workspacesApi.messages(props.workspace.id, { limit: LIMIT, order: 'desc', cursor })
    rows.value = mergeMessages(rows.value, [...page.data].reverse())
    nextCursor.value = page.meta.nextCursor
    hasMore.value = page.meta.hasMore && Boolean(page.meta.nextCursor)
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    if (el) el.scrollTop = el.scrollHeight - before
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) {
      // An unparseable cursor means restart, never loop (06-workspaces.md §Page 3).
      nextCursor.value = null
      hasMore.value = false
      sendError.value = 'The earlier messages could not be read. The latest ones are shown.'
    } else {
      sendError.value = describeChatFailure(error)
    }
  } finally {
    loadingOlder.value = false
  }
}

function onBroadcast(raw: unknown) {
  const message = asMessage(raw)
  if (!message) return
  const follow = isAtBottom(scroller())
  const pending = rows.value.find((row) => row.delivery === 'sending' && row.clientId && row.sender.id === message.sender.id && row.content === message.content)
  const next: ChatRow = pending ? { ...message, clientId: pending.clientId } : message
  rows.value = mergeMessages(rows.value, [next])
  // Any traffic for this room proves the subscription is live.
  sockets.markActive(props.workspace.id)
  if (follow) void scrollToEnd(true)
}

function onRevoked(workspaceId: string) {
  if (workspaceId !== props.workspace.id) return
  rows.value = []
  failed.value = true
  failureMessage.value = 'You no longer have access to this group.'
  emit('revoked')
}

async function send(content: string) {
  if (!canSend.value || sending.value) return
  const localId = optimisticId()
  const optimistic: ChatRow = {
    id: localId,
    clientId: localId,
    content,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    sender: {
      id: myId.value ?? 'me',
      fullName: me.profile?.fullName ?? 'You',
      avatarUrl: me.profile?.avatarUrl ?? null,
    },
    delivery: 'sending',
  }

  draft.value = ''
  sendError.value = ''
  sending.value = true
  rows.value = mergeMessages(rows.value, [optimistic])
  await scrollToEnd(true)

  try {
    const ack = await sockets.sendMessage(props.workspace.id, content)
    if (ack?.ok) {
      const message = asMessage(ack.message)
      if (message) rows.value = mergeMessages(rows.value, [{ ...message, clientId: localId }])
      else markDelivered(localId)
      return
    }

    if (ack && !ack.ok) {
      if (ack.error === 'rate_limited') {
        cooldown.start(60)
        removeOptimistic(localId)
        sendError.value = 'Slow down — 30 messages a minute.'
        draft.value = content
        return
      }
      if (ack.error === 'unauthenticated') {
        removeOptimistic(localId)
        sockets.endSession()
        return
      }
      if (ack.error === 'timeout') {
        // Unknown outcome: fall through to REST only when the socket is gone.
        failOptimistic(localId)
        sendError.value = 'The message was not confirmed. Check the lane, then try again.'
        draft.value = content
        return
      }
      // `rejected`: the server tells the real reason over REST (locked, removed).
    }
  } catch {
    /* the REST fallback below reports the reason */
  }

  // REST fallback: the server broadcasts to the room, so a live socket still dedupes.
  try {
    const created = await workspacesApi.sendMessage(props.workspace.id, content)
    rows.value = mergeMessages(rows.value, [{ ...created, clientId: localId }])
  } catch (error) {
    failOptimistic(localId)
    draft.value = content
    if (error instanceof ApiError && error.status === 429) cooldown.start(60)
    sendError.value = describeChatFailure(error)
    if (error instanceof ApiError && error.status === 404) emit('revoked')
  } finally {
    sending.value = false
  }
}

function markDelivered(localId: string) {
  rows.value = rows.value.map((row) => {
    if (row.id !== localId) return row
    return { id: row.id, content: row.content, createdAt: row.createdAt, updatedAt: row.updatedAt, sender: row.sender, clientId: row.clientId }
  })
}

function failOptimistic(localId: string) {
  rows.value = rows.value.map((row) => (row.id === localId ? { ...row, delivery: 'failed' } : row))
}

function removeOptimistic(localId: string) {
  rows.value = rows.value.filter((row) => row.id !== localId)
}

function resend(row: ChatRow) {
  removeOptimistic(row.id)
  draft.value = row.content
  sendError.value = ''
  void send(row.content)
}

/**
 * A detached tab stops receiving socket traffic without disconnecting. On return,
 * focus refetches the live tail so the lane is never stale, and asks the store to
 * revive a room subscribed under an older token.
 */
const hiddenFor = ref(0)
let hiddenAt = 0

useEventListener(document, 'visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now()
    return
  }
  hiddenFor.value = Date.now() - hiddenAt
  if (hiddenFor.value > 15_000 && !revoked.value) void catchUp()
})

async function catchUp() {
  if (!props.workspace.viewerIsMember) return
  sockets.reviveRoom()
  const el = scroller()
  const follow = isAtBottom(el)
  try {
    const page = await workspacesApi.messages(props.workspace.id, { limit: LIMIT, order: 'desc' })
    const latest = [...page.data].reverse()
    // Only the newest page is merged; the cursor for history is untouched.
    rows.value = mergeMessages(rows.value, latest)
    if (!nextCursor.value) {
      nextCursor.value = page.meta.nextCursor
      hasMore.value = page.meta.hasMore
    }
    if (follow) await scrollToEnd()
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) onRevoked(props.workspace.id)
  }
}

const revoked = ref(false)

let unregister: (() => void) | null = null
let stopReconnectWatch: (() => void) | null = null

onMounted(async () => {
  if (!me.profile) void me.load().catch(() => undefined)
  await loadLatest()
  if (props.workspace.viewerIsMember) {
    unregister = sockets.register({ onMessage: onBroadcast, onRevoked })
    await sockets.joinRoom(props.workspace.id)
    sockets.markActive(props.workspace.id)
    // A resume lost messages: refetch the authoritative tail, not a guess.
    stopReconnectWatch = watch(
      () => sockets.reconnectCount,
      (count, previous) => {
        if (count > 0 && count !== previous) void catchUp()
      },
    )
  }
})

onBeforeUnmount(() => {
  stopReconnectWatch?.()
  unregister?.()
  if (props.workspace.viewerIsMember) sockets.leaveRoom(props.workspace.id)
})

// A lock set by an admin mid-session: the composer reflects the last known flag.
watch(
  () => props.workspace.isLocked,
  (locked) => {
    if (locked) draft.value = ''
  },
)

defineExpose({ focusComposer: () => composer.value?.focus() })
</script>

<template>
  <section class="room" aria-label="Conversation">
    <!--
      The room bar above already names the room, its members and its course, so
      the chat only speaks up when something is wrong: a dropped connection.
    -->
    <p v-if="!sockets.chatLive" class="room-status" role="status" :title="liveHint">
      <i aria-hidden="true"></i>
      Reconnecting<span class="status-more">— messages still send, new ones appear when the room refreshes</span>
    </p>

    <div v-if="!workspace.viewerIsMember" class="preview-bar">
      <UIcon name="i-lucide-eye" class="size-4 shrink-0" />
      <p>
        You are previewing a public group. <strong>Join</strong> to read and send messages — the conversation opens from the start.
      </p>
    </div>

    <div ref="listWrap" class="room-body">
      <MessageLane
        :rows="rows"
        :my-id="myId"
        :names="senderNames"
        :loading="loading"
        :loading-older="loadingOlder"
        :has-more="hasMore"
        :failed="failed"
        :failure-message="failureMessage"
        empty-title="No messages yet"
        :empty-body="workspace.viewerIsMember ? 'Say what this group is starting with: the deadline, the question, the file.' : 'Members have not posted here yet.'"
        @older="loadOlder"
        @retry="loadLatest"
        @resend="resend"
      />
    </div>

    <ChatComposer
      ref="composer"
      v-model="draft"
      :can-send="canSend"
      :sending="sending"
      :cooldown="cooldownSeconds"
      :error="sendError"
      :hint="composerHint"
      @send="send"
    />
  </section>
</template>

<style scoped>
.room {
  display: flex;
  flex-direction: column;
  min-height: 0;
  /* Fill the plane, not its content: `height: 100%` cannot resolve and lets the
     lane grow past the viewport, which is why the chat never scrolled. */
  flex: 1 1 auto;
  overflow: hidden;
  background: var(--surface-top);
}

/* The lane's slot: the one child allowed to shrink, so the lane scrolls instead. */
.room-body {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
  overflow: hidden;
}

.room-status {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 16px;
  border-bottom: 0.5px solid var(--line);
  background: var(--warn-wash);
  color: var(--warn-ink);
  font-size: 13px;
  line-height: 17px;
}

.room-status i {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--warn);
}

.preview-bar {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 0.5px solid var(--line);
  background: var(--accent-wash);
  color: var(--accent-ink);
  font-size: 16px;
  line-height: 20px;
}

.preview-bar strong {
  font-weight: 600;
}

@media (width < 48rem) {
  .room-status {
    padding: 6px 12px;
  }

  .status-more {
    display: none;
  }

  .preview-bar {
    padding: 8px 12px;
    font-size: 14px;
    line-height: 19px;
  }
}
</style>
