<script setup lang="ts">
import { computed } from 'vue'
import { MAX_INTERESTS, stripHash } from '@/composables/useTags'

/**
 * The levers behind the brief. Interest position is the whole mechanism
 * (10-personalization.md: the first tag carries the most positional weight), so
 * the list is drawn as ordered weights — length reads position, never a score the
 * scorer does not publish. Server order is preserved verbatim; this component
 * never sorts, and offers no reordering of its own: retuning happens on the
 * interest editor, the one explicit control the contract allows.
 */
const props = defineProps<{ interests: string[] }>()

const ranked = computed(() =>
  props.interests.map((tag, index) => ({
    tag,
    index,
    // Weight is positional: first of N is full length, last is one step above nothing.
    share: 100 - (index * 70) / Math.max(props.interests.length - 1, 1),
  })),
)

const slots = computed(() => MAX_INTERESTS - props.interests.length)
</script>

<template>
  <section class="tone rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
    <div class="flex items-baseline justify-between gap-3">
      <h2 class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[0.14em] text-[var(--ink-10)]">
        Your field
      </h2>
      <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        {{ interests.length }} of {{ MAX_INTERESTS }}
      </span>
    </div>

    <ol v-if="ranked.length" class="mt-3.5 space-y-2.5">
      <li v-for="entry in ranked" :key="entry.tag" class="flex items-center gap-3">
        <span class="tnum w-3 shrink-0 text-right text-[length:var(--text-meta)] leading-none text-[var(--ink-10)]">
          {{ entry.index + 1 }}
        </span>
        <span class="w-[6.5rem] shrink-0 truncate text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">
          {{ stripHash(entry.tag) }}
        </span>
        <span class="h-1 min-w-0 flex-1 rounded-[1px] bg-[var(--ink-3)]" aria-hidden="true">
          <span
            class="block h-full rounded-[1px] bg-[var(--accent)]"
            :style="{ width: `${Math.max(entry.share, 8)}%` }"
          ></span>
        </span>
      </li>
    </ol>

    <p v-else class="mt-3 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
      No interests yet, so every list is in its default order.
    </p>

    <p class="mt-3.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      {{ slots > 0 ? `Room for ${slots} more.` : 'Your list is full.' }} Position sets the weight, not the order you
      wrote them in.
    </p>

    <RouterLink
      :to="`/profile/edit`"
      class="mt-2.5 inline-flex items-center gap-1 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--accent-ink)] underline decoration-transparent underline-offset-[3px] hover:decoration-[var(--accent-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
    >
      <UIcon name="i-lucide-sliders-horizontal" class="size-3.5" aria-hidden="true" />
      {{ ranked.length ? 'Retune interests' : 'Add interests' }}
    </RouterLink>
  </section>
</template>
