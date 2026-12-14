<script setup lang="ts">
import type { Inline } from '@/lib/chat-text'

defineProps<{ parts: Inline[] }>()
</script>

<!--
  One node per token, never v-html: the text is model output built partly from
  other students' posts, so it can contain anything. Links were already filtered
  by chat-text (same-app path or https), and external ones open detached.
-->
<template>
  <template v-for="(part, index) in parts" :key="index">
    <br v-if="part.t === 'br'" />
    <strong v-else-if="part.t === 'bold'" class="font-semibold text-[var(--ink-12)]">{{ part.v }}</strong>
    <code
      v-else-if="part.t === 'code'"
      class="rounded-[var(--radius-xs)] bg-[var(--ink-3)] px-1 py-px font-mono text-[0.92em] text-[var(--ink-12)]"
    >{{ part.v }}</code>
    <RouterLink
      v-else-if="part.t === 'link' && part.internal"
      :to="part.href"
      class="break-words text-[var(--accent-ink)] underline decoration-[var(--accent-ink)]/40 underline-offset-[3px] transition-colors hover:decoration-[var(--accent-ink)]"
    >{{ part.v }}</RouterLink>
    <a
      v-else-if="part.t === 'link'"
      :href="part.href"
      target="_blank"
      rel="noopener noreferrer"
      class="break-words text-[var(--accent-ink)] underline decoration-[var(--accent-ink)]/40 underline-offset-[3px] transition-colors hover:decoration-[var(--accent-ink)]"
    >{{ part.v }}</a>
    <template v-else>{{ part.v }}</template>
  </template>
</template>
