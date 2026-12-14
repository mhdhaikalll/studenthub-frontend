<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import type { CompanionItem, CompanionPriority } from '@/lib/chat-api'

/**
 * "Since you were last here": the chatbot service's daily digest
 * (15-companion.md). Up to five lines, in the server's order, each opening the
 * page it is about. The card only exists when there is something to say: no
 * skeleton, no empty state, no error state (the digest is optional).
 */
const props = defineProps<{ items: CompanionItem[] }>()
const emit = defineEmits<{ dismiss: [] }>()

const router = useRouter()

/** Hue is status only: overdue is the one line that earns the signal colour. */
const ICONS: Record<CompanionPriority, { name: string; tone: string }> = {
  overdue: { name: 'i-lucide-alarm-clock', tone: 'text-[var(--signal)]' },
  due_soon: { name: 'i-lucide-clock', tone: 'text-[var(--ink-10)]' },
  unread: { name: 'i-lucide-bell-dot', tone: 'text-[var(--ink-10)]' },
  new_content: { name: 'i-lucide-file-plus', tone: 'text-[var(--ink-10)]' },
}

/** A path the app has no page for renders as plain text rather than a dead link. */
function linkFor(url: string | null): string | null {
  if (!url) return null
  try {
    return router.resolve(url).name === 'not-found' ? null : url
  } catch {
    return null
  }
}

const rows = computed(() =>
  props.items.slice(0, 5).map((item, index) => ({
    key: `${index}:${item.text}`,
    text: item.text,
    to: linkFor(item.url),
    icon: ICONS[item.priority],
  })),
)
</script>

<template>
  <section
    aria-labelledby="digest-heading"
    class="tone rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]"
  >
    <header class="flex items-baseline justify-between gap-3 border-b-[length:var(--hairline)] border-[color:var(--line)] px-4 py-3">
      <h2 id="digest-heading" class="text-[length:var(--text-title)] leading-[var(--leading-title)] tracking-[-0.01em] text-[var(--ink-12)]">
        Since you were last here
      </h2>
      <button
        type="button"
        class="shrink-0 rounded-[var(--radius-xs)] text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--ink-11)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        @click="emit('dismiss')"
      >
        Dismiss
      </button>
    </header>

    <ol class="divide-y-[length:var(--hairline)] divide-[color:var(--line)]">
      <li v-for="row in rows" :key="row.key" class="px-4 py-3">
        <RouterLink
          v-if="row.to"
          :to="row.to"
          class="flex items-start gap-3 rounded-[var(--radius-xs)] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <span class="flex w-4 shrink-0 justify-center pt-[3px]">
            <UIcon :name="row.icon.name" class="size-4" :class="row.icon.tone" aria-hidden="true" />
          </span>
          <span class="min-w-0">{{ row.text }}</span>
        </RouterLink>
        <p v-else class="flex items-start gap-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
          <span class="flex w-4 shrink-0 justify-center pt-[3px]">
            <UIcon :name="row.icon.name" class="size-4" :class="row.icon.tone" aria-hidden="true" />
          </span>
          <span class="min-w-0">{{ row.text }}</span>
        </p>
      </li>
    </ol>
  </section>
</template>
