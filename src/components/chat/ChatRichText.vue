<script setup lang="ts">
import { computed } from 'vue'
import { parseBlocks } from '@/lib/chat-text'
import ChatInline from './ChatInline.vue'

const props = defineProps<{ text: string }>()

const blocks = computed(() => parseBlocks(props.text))
</script>

<template>
  <div class="min-w-0 space-y-2 break-words [overflow-wrap:anywhere]">
    <template v-for="(block, index) in blocks" :key="index">
      <p v-if="block.t === 'p'"><ChatInline :parts="block.inline" /></p>

      <ol v-else-if="block.t === 'list' && block.ordered" class="list-decimal space-y-1 pl-5 marker:text-[var(--ink-10)]">
        <li v-for="(item, i) in block.items" :key="i"><ChatInline :parts="item" /></li>
      </ol>
      <ul v-else-if="block.t === 'list'" class="list-disc space-y-1 pl-5 marker:text-[var(--ink-10)]">
        <li v-for="(item, i) in block.items" :key="i"><ChatInline :parts="item" /></li>
      </ul>

      <pre
        v-else
        class="overflow-x-auto rounded-[var(--radius-control)] bg-[var(--ink-3)] p-2.5 font-mono text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-12)]"
      ><code>{{ block.v }}</code></pre>
    </template>
  </div>
</template>
