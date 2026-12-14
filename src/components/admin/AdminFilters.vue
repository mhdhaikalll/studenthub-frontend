<script setup lang="ts">
/**
 * The console's search row: one well for text search, a slot for the page's own
 * segmented filters, and a slot for its trailing action. The row sticks under
 * the console bar while the table scrolls, so filtering never needs a scroll
 * back to the top.
 */
withDefaults(
  defineProps<{
    search: string
    searchPlaceholder: string
    searchLabel: string
    /** Hide the text well on pages whose only filters are segments. */
    hideSearch?: boolean
  }>(),
  { hideSearch: false },
)

const emit = defineEmits<{ 'update:search': [value: string] }>()

const well =
  'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] pl-9 pr-3 text-[length:var(--text-field)] text-[var(--ink-12)] outline-none transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] placeholder:text-[var(--ink-10)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] [&::-webkit-search-cancel-button]:appearance-none'
</script>

<template>
  <div class="sticky top-[6.5rem] z-10 -mx-1 space-y-3 bg-[var(--canvas)]/92 px-1 py-2 backdrop-blur-md">
    <div class="flex flex-wrap items-center gap-3">
      <div v-if="!hideSearch" class="relative min-w-[14rem] flex-1">
        <UIcon
          name="i-lucide-search"
          class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--ink-10)]"
        />
        <input
          :value="search"
          type="search"
          maxlength="200"
          :placeholder="searchPlaceholder"
          :aria-label="searchLabel"
          :class="well"
          @input="emit('update:search', ($event.target as HTMLInputElement).value)"
          @keydown.enter="emit('update:search', ($event.target as HTMLInputElement).value)"
        />
        <button
          v-if="search"
          type="button"
          class="absolute right-1.5 top-1/2 grid size-[var(--control-h-icon)] -translate-y-1/2 touch-target place-items-center rounded-full text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.92]"
          aria-label="Clear search"
          @click="emit('update:search', '')"
        >
          <UIcon name="i-lucide-x" class="size-3.5" />
        </button>
      </div>

      <slot name="selects" />

      <div v-if="$slots.trailing" class="ml-auto flex shrink-0 items-center gap-1.5">
        <slot name="trailing" />
      </div>
    </div>
    <slot />
  </div>
</template>
