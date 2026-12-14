<script setup lang="ts">
/**
 * The StudentHub mark: three figures meeting around a hexagonal S. Drawn inline
 * from public/svg/mark-mono.svg so it takes `currentColor` — rail ink on the dark
 * rail, the accent on light grounds, the raised accent in dark mode — and stays
 * sharp at every size. Decorative: the link around it carries the name.
 */
withDefaults(defineProps<{ size?: number }>(), { size: 28 })
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="6 5 52 52"
    fill="currentColor"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    class="shrink-0"
  >
    <circle cx="14" cy="20" r="4.5" />
    <circle cx="32" cy="11" r="5" />
    <circle cx="50" cy="20" r="4.5" />
    <path
      d="M10.5 29.5C10.5 28.4 11.4 27.5 12.5 27.5H15.5C16.6 27.5 17.5 28.4 17.5 29.5V39.2L32 47.6L36.2 45.2C36.8 44.8 36.8 43.9 36.2 43.5L22.5 35.6C20.9 34.7 20 33 20 31.2V25.5C20 23.7 20.9 22 22.5 21.1L30 16.8C31.2 16.1 32.8 16.1 34 16.8L51.5 26.9C52.7 27.6 53.5 28.9 53.5 30.3V41.5C53.5 42.6 52.6 43.5 51.5 43.5H48.5C47.4 43.5 46.5 42.6 46.5 41.5V31.8L32 23.4L27.8 25.8C27.2 26.2 27.2 27.1 27.8 27.5L41.5 35.4C43.1 36.3 44 38 44 39.8V45.5C44 47.3 43.1 49 41.5 49.9L34 54.2C32.8 54.9 31.2 54.9 30 54.2L12.5 44.1C11.3 43.4 10.5 42.1 10.5 40.7V29.5Z"
    />
  </svg>
</template>
