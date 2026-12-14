<script setup lang="ts">
/**
 * The loading placeholder for a page that is a list of records — threads,
 * files, groups, mentors, tasks. It is the page's own shapes made quiet: the
 * same row height, the same leading column, the same trailing meta, so the
 * list does not jump when the answer lands.
 */
withDefaults(
  defineProps<{
    rows?: number
    /** A leading plate or avatar before each row. */
    leading?: 'none' | 'square' | 'circle' | 'index'
    /** Variant of the real rows: a card is taller and has a description line. */
    variant?: 'card' | 'compact' | 'ruled'
  }>(),
  { rows: 4, leading: 'square', variant: 'card' },
)

const widths = ['w-4/5', 'w-11/12', 'w-3/5', 'w-2/3', 'w-5/6', 'w-7/12']
</script>

<template>
  <div class="flex flex-col gap-3" aria-hidden="true">
    <div
      v-for="n in rows"
      :key="n"
      class="tone flex gap-4 rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]"
      :class="variant === 'card' ? 'p-4' : variant === 'ruled' ? 'rounded-none px-4 py-3.5 shadow-none' : 'px-3.5 py-3'"
    >
      <div v-if="leading === 'index'" class="sk h-3 w-6 shrink-0 self-start"></div>
      <div
        v-else-if="leading !== 'none'"
        class="sk shrink-0"
        :class="[
          leading === 'circle' ? 'rounded-full' : 'rounded-[var(--radius-sm)]',
          variant === 'card' ? 'size-12' : 'size-8',
        ]"
      ></div>

      <div class="min-w-0 flex-1 space-y-2.5">
        <div class="sk h-3.5" :class="widths[(n - 1) % widths.length]"></div>
        <div v-if="variant !== 'compact'" class="sk h-3" :class="n % 2 ? 'w-1/3' : 'w-2/5'"></div>
        <div v-if="variant === 'card'" class="sk h-3 w-2/3"></div>
        <div v-else-if="variant === 'ruled'" class="sk h-3 w-8"></div>
      </div>

      <div v-if="variant !== 'compact'" class="sk hidden h-8 w-20 shrink-0 self-center rounded-[var(--radius-control)] sm:block"></div>
    </div>
  </div>
</template>
