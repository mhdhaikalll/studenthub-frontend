<script setup lang="ts">
/**
 * One record in the home brief's ranked field. It carries the page's signature
 * move: `reason` is a single accent-inked sentence naming the signal the server
 * ranked the row on — the first tag on the item against the first tag on the
 * student's interest list (10-personalization.md §5: tags are positional).
 * When the row was not ranked (`reason === null`) the line is omitted; the page
 * never invents a reason.
 */
withDefaults(
  defineProps<{
    to: string
    kind: string
    title: string
    /** The one line under the title: counts, course, size, age. */
    meta: string
    tags?: string[]
    reason?: string | null
    /** A trailing action hint; the whole row is the link, this is its label. */
    action?: string
    relevant?: boolean
  }>(),
  { tags: () => [], reason: null, action: 'Open', relevant: false },
)
</script>

<template>
  <RouterLink
    :to="to"
    class="tone group flex flex-col gap-2 bg-[var(--surface-top)] px-4 py-3.5 transition-colors duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
  >
    <div class="flex items-baseline justify-between gap-3">
      <span class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] tracking-[0.08em] uppercase text-[var(--ink-10)]">
        {{ kind }}
      </span>
      <span
        v-if="relevant"
        class="inline-flex h-[var(--badge-h)] shrink-0 items-center rounded-[var(--radius-xs)] bg-[var(--accent-wash)] px-1.5 text-[length:var(--text-meta)] leading-none text-[var(--accent-ink)]"
      >
        Relevant
      </span>
    </div>

    <p class="text-[length:var(--text-title)] leading-[var(--leading-title)] tracking-[-0.01em] text-[var(--ink-12)]">
      {{ title }}
    </p>

    <p
      v-if="reason"
      class="flex items-center gap-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--accent-ink)]"
    >
      <UIcon name="i-lucide-crosshair" class="size-3 shrink-0" aria-hidden="true" />
      <span class="min-w-0 truncate">{{ reason }}</span>
    </p>

    <!-- Server order: never sort this list. -->
    <ul v-if="tags.length" class="flex flex-wrap items-center gap-1.5">
      <li
        v-for="tag in tags"
        :key="tag"
        class="inline-flex h-[var(--key-chip)] items-center rounded-[var(--radius-xs)] bg-[var(--ink-3)] px-1.5 text-[length:var(--text-meta)] leading-none text-[var(--ink-11)]"
      >
        #{{ tag }}
      </li>
    </ul>

    <div class="mt-auto flex items-end justify-between gap-3 pt-1">
      <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">{{ meta }}</span>
      <span class="inline-flex shrink-0 items-center gap-1 text-[length:var(--text-meta)] text-[var(--ink-11)] group-hover:text-[var(--accent-ink)]">
        {{ action }}
        <UIcon name="i-lucide-arrow-up-right" class="size-3" aria-hidden="true" />
      </span>
    </div>
  </RouterLink>
</template>
