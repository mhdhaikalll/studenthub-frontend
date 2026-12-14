<script setup lang="ts">
defineProps<{ title: string; description?: string }>()
</script>

<template>
  <header class="reveal">
    <h1 class="text-[1.72rem] font-semibold leading-[1.15] tracking-[-0.022em] text-balance sm:text-[1.9rem]">
      {{ title }}
    </h1>
    <p v-if="description" class="mt-3.5 max-w-[46ch] text-[18px] leading-[1.6] text-[var(--ink-soft)]">
      {{ description }}
    </p>
  </header>
</template>
