<script setup lang="ts">
/**
 * The admin page bar. With the desks now in the layout's sidebar, this carries
 * only the page's own identity: its title, one line of what the page is for,
 * and the page's single action on the right. It sticks under the console bar so
 * neither the name of the page nor its action leaves while a ledger scrolls.
 */
defineProps<{
  title: string
  summary: string
}>()
</script>

<template>
  <header
    class="sticky top-[3.25rem] z-20 -mx-5 -mt-11 border-b border-[color:var(--line)] bg-[var(--canvas)]/92 backdrop-blur-md sm:-mx-7"
  >
    <div class="px-5 sm:px-7">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-3">
        <div class="min-w-0">
          <h1 class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]">
            {{ title }}
          </h1>
          <p class="mt-0.5 max-w-[70ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
            {{ summary }}
          </p>
        </div>

        <div v-if="$slots.actions" class="flex shrink-0 flex-wrap items-center gap-2">
          <slot name="actions" />
        </div>
      </div>
    </div>
  </header>
</template>
