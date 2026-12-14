<script setup lang="ts">
/**
 * The loading placeholder for any single record — a thread, a file, a mentor,
 * a task, a room. It is not a generic spinner: it occupies the same shape the
 * real content will, so the page never jumps when the answer arrives.
 */
withDefaults(defineProps<{ replies?: number }>(), { replies: 2 })

const bodyWidths = ['w-full', 'w-11/12', 'w-4/5']
</script>

<template>
  <div class="space-y-6" aria-hidden="true">
    <div class="sk h-3 w-24"></div>

    <div class="flex items-start gap-4">
      <div class="sk size-11 shrink-0 rounded-full"></div>
      <div class="min-w-0 flex-1 space-y-2.5">
        <div class="sk h-6 w-3/5"></div>
        <div class="sk h-3 w-2/5"></div>
      </div>
    </div>

    <div class="space-y-3 border-t border-[color:var(--line)] pt-6">
      <div v-for="(width, index) in bodyWidths" :key="index" class="sk h-3.5" :class="width"></div>
    </div>

    <div class="space-y-3">
      <div
        v-for="n in replies"
        :key="n"
        class="tone tcard rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]"
      >
        <div class="flex gap-3.5">
          <div class="sk size-8 shrink-0 rounded-full"></div>
          <div class="min-w-0 flex-1 space-y-2">
            <div class="sk h-3 w-28"></div>
            <div class="sk h-3.5" :class="n % 2 ? 'w-5/6' : 'w-2/3'"></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
