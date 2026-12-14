<script setup lang="ts">
import { computed } from 'vue'
import UserAvatar from '@/components/common/UserAvatar.vue'
import { campusClock, campusDayKey, dayLabel, startsGroup, type ChatRow } from '@/lib/workspace-chat'

/**
 * The channel lane (06-workspaces.md §Page 3), drawn as a messenger: your
 * messages are bubbles on the right, everyone else's on the left with their
 * name on the first bubble of a run and their avatar beside the last. Every
 * bubble carries its own send time, and a delivery state is never hover-only.
 */
const props = defineProps<{
  rows: ChatRow[]
  myId: string | null
  /** Member names keyed by user id, for rows whose sender is not in the roster. */
  names: Record<string, string>
  loading: boolean
  loadingOlder: boolean
  hasMore: boolean
  failed: boolean
  failureMessage: string
  emptyTitle: string
  emptyBody: string
}>()

const emit = defineEmits<{
  older: []
  retry: []
  resend: [row: ChatRow]
}>()

interface LaneGroup {
  key: string
  day: string
  dayKey: string
  speaker: ChatRow
  mine: boolean
  rows: ChatRow[]
}

/** Day rules break the lane; inside a day, consecutive messages by one person group. */
const groups = computed<LaneGroup[]>(() => {
  const out: LaneGroup[] = []
  let previous: ChatRow | undefined
  let previousDay = ''
  for (const row of props.rows) {
    const dayKey = campusDayKey(row.createdAt)
    const newDay = dayKey !== previousDay
    if (newDay || startsGroup(previous, row)) {
      out.push({
        key: `${dayKey}-${row.id}`,
        day: newDay ? dayLabel(dayKey) : '',
        dayKey,
        speaker: row,
        mine: row.sender.id === props.myId,
        rows: [row],
      })
    } else {
      out[out.length - 1]!.rows.push(row)
    }
    previous = row
    previousDay = dayKey
  }
  return out
})

/** The words in a bubble's corner: the send time, or what went wrong. */
function stampLabel(row: ChatRow): string {
  if (row.delivery === 'sending') return ''
  if (row.delivery === 'failed') return 'Not sent'
  return campusClock(row.createdAt)
}

/** Whether the corner also carries an icon (clock, alert, or the sent tick). */
function stampIcon(row: ChatRow, mine: boolean): boolean {
  return Boolean(row.delivery) || mine
}

function speakerName(row: ChatRow): string {
  return props.names[row.sender.id] ?? row.sender.fullName
}
</script>

<template>
  <div class="lane-wrap">
    <div
      class="chat-scroll"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      aria-label="Messages"
      tabindex="0"
    >
      <!-- Loading skeleton -->
      <div v-if="loading" class="space-y-5 pt-4" aria-busy="true" aria-live="polite">
        <div v-for="n in 5" :key="n" class="flex gap-3">
          <div class="size-8 shrink-0 animate-pulse rounded-full bg-[var(--ink-3)]"></div>
          <div class="min-w-0 flex-1 space-y-2 pt-1">
            <div class="h-3 w-28 animate-pulse rounded-[3px] bg-[var(--ink-3)]"></div>
            <div class="h-3.5 animate-pulse rounded-[3px] bg-[var(--ink-3)]" :class="n % 3 ? 'w-4/5' : 'w-3/5'"></div>
            <div v-if="n === 2" class="h-3.5 w-2/5 animate-pulse rounded-[3px] bg-[var(--ink-3)]"></div>
          </div>
        </div>
      </div>

      <!-- Error -->
      <div
        v-else-if="failed"
        class="mx-auto mt-10 max-w-[34rem] rounded-[var(--radius-container)] border-[length:var(--hairline)] border-dashed border-[color:var(--line)] px-5 py-5 text-center"
      >
        <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">{{ failureMessage }}</p>
        <button
          type="button"
          class="mt-3 inline-flex h-[var(--control-h-compact)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--primary-bg)] px-3.5 text-[length:var(--text-body)] text-[var(--primary-fg)] shadow-[var(--shadow-primary)] transition-[transform,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
          @click="emit('retry')"
        >
          <UIcon name="i-lucide-rotate-cw" class="size-3.5" />
          Try again
        </button>
      </div>

      <!-- Empty -->
      <div v-else-if="!rows.length" class="mx-auto mt-12 max-w-[30rem] text-center">
        <span class="mx-auto grid size-10 place-items-center rounded-full bg-[var(--ink-3)]">
          <UIcon name="i-lucide-message-circle-dashed" class="size-5 text-[var(--ink-11)]" />
        </span>
        <p class="mt-4 text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">{{ emptyTitle }}</p>
        <p class="mx-auto mt-2 max-w-[38ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">{{ emptyBody }}</p>
      </div>

      <template v-else>
        <!-- Older pages load upward; the list keeps the reader's place -->
        <div v-if="hasMore" class="mb-2 flex justify-center pt-2">
          <button
            type="button"
            class="inline-flex h-[var(--control-h-compact)] items-center gap-2 rounded-full bg-[var(--surface-top)] px-3.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] shadow-[var(--shadow-button)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97] disabled:opacity-60"
            :disabled="loadingOlder"
            @click="emit('older')"
          >
            <UIcon
              :name="loadingOlder ? 'i-lucide-loader-circle' : 'i-lucide-arrow-up'"
              class="size-3.5"
              :class="loadingOlder ? 'animate-spin' : ''"
            />
            {{ loadingOlder ? 'Loading earlier messages' : 'Earlier messages' }}
          </button>
        </div>

        <ol class="lane">
          <template v-for="group in groups" :key="group.key">
            <li v-if="group.day" class="day-rule" :data-day="group.dayKey">
              <span>{{ group.day }}</span>
            </li>

            <li class="group" :class="group.mine ? 'group-mine' : 'group-theirs'">
              <!-- Their avatar sits at the foot of the group, beside the last bubble. -->
              <div v-if="!group.mine" class="gutter">
                <UserAvatar
                  :name="speakerName(group.speaker)"
                  :avatar-url="group.speaker.sender.avatarUrl"
                  :size="32"
                  tone="ink"
                />
              </div>

              <div class="stack">
                <div
                  v-for="(row, index) in group.rows"
                  :key="row.id"
                  class="bubble"
                  :class="[
                    row.delivery ? `bubble-${row.delivery}` : '',
                    index === 0 ? 'is-first' : '',
                    index === group.rows.length - 1 ? 'is-last' : '',
                  ]"
                >
                  <p v-if="index === 0 && !group.mine" class="who">{{ speakerName(group.speaker) }}</p>
                  <!--
                    The time is pinned to the bubble's corner; an invisible copy at the
                    end of the text reserves its room, so it shares the last line when
                    it fits and wraps under the text when it does not.
                  -->
                  <p class="text">{{ row.content }}<span class="stamp-space" aria-hidden="true">{{ stampLabel(row) }}<i v-if="stampIcon(row, group.mine)"></i></span></p>
                  <span class="stamp tnum" :title="campusClock(row.createdAt)">
                    <UIcon v-if="row.delivery === 'sending'" name="i-lucide-clock-3" class="size-3" aria-hidden="true" />
                    <UIcon v-else-if="row.delivery === 'failed'" name="i-lucide-circle-alert" class="size-3" aria-hidden="true" />
                    {{ stampLabel(row) }}
                    <span v-if="row.delivery === 'sending'" class="sr-only">Sending</span>
                    <UIcon v-if="!row.delivery && group.mine" name="i-lucide-check" class="size-3" aria-label="Sent" />
                  </span>
                  <button v-if="row.delivery === 'failed'" type="button" class="resend" @click="emit('resend', row)">
                    <UIcon name="i-lucide-rotate-cw" class="size-3" />
                    Resend
                  </button>
                </div>
              </div>
            </li>
          </template>
        </ol>
      </template>
    </div>
  </div>
</template>

<style scoped>
/*
  The lane is the only scroller inside the room: it must be allowed to shrink
  inside the flex column (`min-height: 0`), or the message list grows the plane
  past the viewport and the pinned composer is pushed off a phone screen.
*/
.lane-wrap {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}

/* The only scroller in the room, on a faint dotted wallpaper so bubbles lift off it. */
.chat-scroll {
  flex: 1 1 0%;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.5rem 0.75rem 0.75rem;
  box-sizing: border-box;
  background-color: var(--canvas);
  background-image: radial-gradient(color-mix(in oklab, var(--ink-6) 55%, transparent) 1px, transparent 1px);
  background-size: 18px 18px;
  scrollbar-width: thin;
  scrollbar-color: var(--ink-7) transparent;
  scroll-padding-block: 3rem;
  -webkit-overflow-scrolling: touch;
}

.chat-scroll:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}

@media (width >= 40rem) {
  .chat-scroll {
    padding-inline: 1.5rem;
  }
}

.lane {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-width: 52rem;
  margin-inline: auto;
  padding-block: 0.5rem 0.25rem;
}

/* The day: a centred pill, as a messenger shows it. */
.day-rule {
  position: sticky;
  top: 0.25rem;
  z-index: 1;
  display: flex;
  justify-content: center;
  margin: 0.5rem 0 0.25rem;
}

.day-rule span {
  padding: 3px 10px;
  border-radius: 999px;
  background: color-mix(in oklab, var(--surface-top) 88%, transparent);
  box-shadow: var(--shadow-button);
  backdrop-filter: blur(6px);
  font-size: 12px;
  line-height: 16px;
  font-weight: 600;
  color: var(--ink-11);
}

.group {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
}

.group-mine {
  justify-content: flex-end;
}

.gutter {
  flex: none;
  /* Keeps the avatar beside the last bubble while a long run scrolls past. */
  position: sticky;
  bottom: 0.25rem;
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  max-width: min(78%, 34rem);
}

.group-mine .stack {
  align-items: flex-end;
}

.group-theirs .stack {
  align-items: flex-start;
}

.bubble {
  position: relative;
  max-width: 100%;
  font-weight: 400;
  padding: 6px 10px 6px;
  border-radius: 16px;
  box-shadow: 0 1px 1px rgb(0 0 0 / 0.08);
}

.group-theirs .bubble {
  background: var(--surface-top);
  color: var(--ink-12);
  border-top-left-radius: 6px;
  border-bottom-left-radius: 6px;
}

.group-theirs .bubble.is-first {
  border-top-left-radius: 16px;
}

.group-theirs .bubble.is-last {
  border-bottom-left-radius: 4px;
}

.group-mine .bubble {
  background: var(--accent-wash);
  color: var(--ink-12);
  border-top-right-radius: 6px;
  border-bottom-right-radius: 6px;
}

.group-mine .bubble.is-first {
  border-top-right-radius: 16px;
}

.group-mine .bubble.is-last {
  border-bottom-right-radius: 4px;
}

.who {
  margin-bottom: 1px;
  font-size: 13px;
  line-height: 17px;
  font-weight: 600;
  color: var(--accent-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.text {
  margin: 0;
  font-size: 15px;
  line-height: 21px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.stamp {
  position: absolute;
  right: 10px;
  bottom: 5px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  line-height: 14px;
  color: var(--ink-10);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* Same size as the stamp, never seen: it only holds the stamp's place in the text. */
.stamp-space {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 10px;
  font-size: 11px;
  line-height: 14px;
  visibility: hidden;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.stamp-space i {
  display: inline-block;
  width: 12px;
  height: 12px;
}

.group-mine .stamp {
  color: color-mix(in oklab, var(--accent-ink) 75%, var(--ink-10));
}

/* A delivery state is the state of the message, never hover-only. */
.bubble-sending {
  opacity: 0.7;
}

.bubble-failed {
  background: var(--signal-wash) !important;
}

.bubble-failed .stamp {
  color: var(--signal);
  font-weight: 600;
}

.resend {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  min-height: 28px;
  margin-top: 2px;
  font-size: 13px;
  line-height: 16px;
  font-weight: 600;
  color: var(--signal);
  text-decoration: underline;
  text-decoration-color: color-mix(in oklab, var(--signal) 40%, transparent);
  text-underline-offset: 3px;
}

.resend:hover {
  text-decoration-color: currentColor;
}

@media (width < 48rem) {
  .chat-scroll {
    padding: 0.25rem 0.5rem 0.5rem;
  }

  .stack {
    max-width: 82%;
  }
}
</style>
