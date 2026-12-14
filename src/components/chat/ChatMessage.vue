<script setup lang="ts">
import { computed } from 'vue'
import { citationHref } from '@/lib/chat-text'
import type { ChatMessage } from '@/stores/chat'
import ChatConfirm from './ChatConfirm.vue'
import ChatRichText from './ChatRichText.vue'

const props = defineProps<{ message: ChatMessage; canRetry: boolean }>()
const emit = defineEmits<{ retry: []; resolve: [approved: boolean] }>()

const SHOWN_CITATIONS = 6

const KIND_ICON = {
  resource: 'i-lucide-library',
  discussion: 'i-lucide-messages-square',
  mentor: 'i-lucide-heart-handshake',
} as const

const citations = computed(() => props.message.citations.slice(0, SHOWN_CITATIONS))
const hiddenCitations = computed(() => Math.max(0, props.message.citations.length - SHOWN_CITATIONS))
</script>

<template>
  <div v-if="message.role === 'user'" class="flex justify-end">
    <p
      class="max-w-[85%] whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-[var(--radius-container)] bg-[var(--ink-3)] px-3 py-2 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]"
    >
      {{ message.text }}
    </p>
  </div>

  <div v-else class="min-w-0 space-y-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
    <p
      v-if="message.activity && message.status === 'streaming' && !message.text"
      class="flex items-center gap-2 text-[var(--ink-11)]"
      role="status"
    >
      <UIcon name="i-lucide-loader-circle" class="size-3.5 shrink-0 motion-safe:animate-spin" />
      {{ message.activity }}
    </p>

    <ChatRichText v-if="message.text" :text="message.text" />

    <ul v-if="citations.length" class="space-y-1.5" aria-label="Sources">
      <li v-for="citation in citations" :key="`${citation.kind}:${citation.id}`">
        <RouterLink
          :to="citationHref(citation)"
          class="touch-target flex min-h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-2.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.99]"
        >
          <UIcon :name="KIND_ICON[citation.kind]" class="size-3.5 shrink-0 text-[var(--ink-10)]" />
          <span class="min-w-0 flex-1 truncate">{{ citation.title }}</span>
          <span v-if="citation.courseCode" class="tnum shrink-0 text-[var(--ink-10)]">{{ citation.courseCode }}</span>
        </RouterLink>
      </li>
      <li v-if="hiddenCitations" class="px-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        and {{ hiddenCitations }} more
      </li>
    </ul>

    <ChatConfirm v-if="message.confirm" :confirm="message.confirm" @resolve="emit('resolve', $event)" />

    <p v-if="message.status === 'stopped'" class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      Stopped.
    </p>

    <div v-if="message.error" role="alert" class="space-y-2">
      <p class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--signal)]">{{ message.error.userMessage }}</p>
      <button
        v-if="canRetry && message.error.code !== 'AUTH_EXPIRED'"
        type="button"
        class="touch-target inline-flex h-[var(--control-h-compact)] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-2.5 text-[length:var(--text-meta)] font-medium text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
        @click="emit('retry')"
      >
        <UIcon name="i-lucide-rotate-ccw" class="size-3.5 text-[var(--ink-10)]" />
        Try again
      </button>
    </div>
  </div>
</template>
