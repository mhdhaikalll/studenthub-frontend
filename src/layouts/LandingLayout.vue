<script setup lang="ts">
/**
 * The landing page's own shell. It is deliberately not the application chrome:
 * a visitor who has not signed in should never see a rail full of empty
 * modules. It only owns the skip link and the `<main>` landmark so the page
 * keeps the app's accessibility contract.
 */
</script>

<template>
  <a
    href="#top"
    class="fixed left-4 top-4 z-[100] -translate-y-24 rounded-[var(--radius-control)] bg-[var(--ink)] px-4 py-3 text-[var(--text-body)] text-[var(--canvas)] transition-transform focus:translate-y-0"
  >
    Skip to content
  </a>
  <slot />
</template>
