<script setup lang="ts">
import { computed } from 'vue'
import RelativeTime from '@/components/common/RelativeTime.vue'
import {
  destinationFor,
  KIND_ICON,
  KIND_LABEL,
  kindOf,
  type Notification,
} from '@/lib/notifications-api'

/**
 * One notification, as a ruled row of the campus log.
 *
 * The unread state is drawn in the leading marker column — an accent dot for an
 * unread row, an empty well for a read one — and never in the text weight, so a
 * scanned column of rows keeps one rhythm. The row states where it goes before
 * it is clicked: an informational row (`to === null`) is not a link at all, it is
 * a notice, and says nothing about opening.
 *
 * Three densities, one component:
 *  - `compact` — the bell panel: kind as an icon, one clamped line.
 *  - default — the page: kind word, two clamped lines, the stated destination.
 *  - `phone` — the page under 48rem: the kind word and the destination fold into
 *    the one under-line ("Mentoring · Opens your spaces"), so a row costs about
 *    four lines instead of six and a thumb can still hit it.
 */
const props = withDefaults(
  defineProps<{
    row: Notification
    compact?: boolean
    phone?: boolean
    isAdmin?: boolean
  }>(),
  { compact: false, phone: false, isAdmin: false },
)

const emit = defineEmits<{ open: [row: Notification, to: string | null] }>()

const kind = computed(() => kindOf(props.row.type))
const label = computed(() => KIND_LABEL[kind.value])
const icon = computed(() => KIND_ICON[kind.value])
const target = computed(() => destinationFor(props.row, { isAdmin: props.isAdmin }))
const interactive = computed(() => target.value.to !== null)
/** The destination in its short form: "Opens the discussion" → "the discussion". */
const shortTarget = computed(() => target.value.label?.replace(/^Opens /, '') ?? '')

function open() {
  if (!interactive.value) return
  emit('open', props.row, target.value.to)
}
</script>

<template>
  <component
    :is="interactive ? 'button' : 'div'"
    :type="interactive ? 'button' : undefined"
    class="group relative flex w-full items-start gap-3 px-3 text-left transition-colors duration-[var(--dur-hover)] ease-[var(--ease-out)]"
    :class="[
      compact ? 'py-2.5' : phone ? 'gap-2.5 px-3.5 py-3' : 'py-3.5',
      interactive ? 'hover:bg-[var(--ink-2)]' : 'cursor-default',
    ]"
    @click="open"
  >
    <!-- The unread marker: the row's state lives in this column and nowhere else. -->
    <span class="flex w-3 shrink-0 justify-center" :class="compact ? 'pt-2' : 'pt-[9px]'">
      <span v-if="!row.isRead" class="size-[6px] rounded-full bg-[var(--accent)]" aria-hidden="true"></span>
      <span v-else class="size-[6px] rounded-full bg-[var(--ink-5)]" aria-hidden="true"></span>
      <span class="sr-only">{{ row.isRead ? 'Read' : 'Unread' }}</span>
    </span>

    <span class="min-w-0 flex-1">
      <span class="flex items-baseline gap-x-3 gap-y-1" :class="compact ? '' : 'flex-wrap'">
        <!-- Compact: the kind is an icon so the title keeps the whole line. -->
        <UIcon
          v-if="compact"
          :name="icon"
          class="size-3.5 shrink-0 translate-y-[2px] text-[var(--ink-10)]"
          aria-hidden="true"
        />
        <span
          class="min-w-0 flex-1 text-[length:var(--text-body)] leading-[var(--leading-body)]"
          :class="row.isRead ? 'text-[var(--ink-11)]' : 'text-[var(--ink-12)]'"
        >
          {{ row.title }}
        </span>
        <!-- Phones do not have the width for a kind word beside the title. -->
        <span
          v-if="!compact && !phone"
          class="shrink-0 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        >
          {{ label }}
        </span>
        <RelativeTime
          :value="row.createdAt"
          mode="relative"
          class="shrink-0 text-[length:var(--text-meta)] leading-[var(--leading-meta)] font-medium text-[var(--ink-10)]"
        />
      </span>

      <span
        v-if="row.message"
        class="mt-0.5 block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]"
        :class="compact || phone ? 'line-clamp-1' : 'line-clamp-2'"
      >
        {{ row.message }}
      </span>

      <!--
        The destination, stated. Only a row with a real route gets one: a notice
        that opens nothing must not promise a journey it cannot make.
      -->
      <span
        v-if="interactive"
        class="mt-1 flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)]"
        :class="compact ? 'hidden' : ''"
      >
        <UIcon name="i-lucide-arrow-up-right" class="size-3 shrink-0" aria-hidden="true" />
        <span v-if="phone" class="min-w-0 truncate">{{ label }} · {{ shortTarget }}</span>
        <span v-else class="min-w-0 truncate">{{ target.label }}</span>
      </span>
      <!-- A notice on a phone still says what it is, once. -->
      <span
        v-else-if="phone && !compact"
        class="mt-1 block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
      >
        {{ label }}
      </span>
    </span>
  </component>
</template>
