<script setup lang="ts">
import { computed } from 'vue'
import TagFilter from '@/components/common/TagFilter.vue'

/**
 * The filter panel, matching the resources library: a raised panel of wells and
 * pills. Category is a set of pills on discussions because the backend exposes
 * no category list — these are the handful of headings a campus board actually
 * uses and any other value can still be typed into the field.
 */
const props = defineProps<{
  category: string
  courseCode: string
  tag: string | null
  author: string
  /** Tags that exist on the board, for the pill shortlist. */
  tagOptions?: string[]
}>()

const emit = defineEmits<{
  'update:category': [value: string]
  'update:courseCode': [value: string]
  'update:tag': [value: string | null]
  clearAuthor: []
  clearAll: []
}>()

const SUGGESTED_CATEGORIES = ['Coursework', 'Exams', 'Projects', 'Internship', 'Campus life']

const active = computed(() => Boolean(props.category || props.courseCode || props.tag || props.author))

function toggleCategory(value: string) {
  emit('update:category', props.category === value ? '' : value)
}

const well =
  'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] focus-visible:outline-none'
</script>

<template>
  <div class="tcard space-y-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Filter</h2>
      <button
        v-if="active"
        type="button"
        class="h-[var(--control-h-inline)] rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97]"
        @click="emit('clearAll')"
      >
        Reset all
      </button>
    </div>

    <fieldset>
      <legend class="mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Category
      </legend>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="option in SUGGESTED_CATEGORIES"
          :key="option"
          type="button"
          class="inline-flex h-[var(--control-h-pill)] touch-target items-center rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[transform,scale,background-color,color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
          :class="
            category === option
              ? 'bg-[var(--root-ink-3)] text-[var(--ink-12)] shadow-none'
              : 'bg-[var(--surface-top)] text-[var(--ink-11)] shadow-[var(--shadow-toggle)] hover:text-[var(--ink-12)]'
          "
          :aria-pressed="category === option"
          @click="toggleCategory(option)"
        >
          {{ option }}
        </button>
      </div>
    </fieldset>

    <div class="space-y-1.5">
      <label for="discussion-category" class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Other category
      </label>
      <UInput
        id="discussion-category"
        :model-value="category"
        type="text"
        maxlength="60"
        placeholder="Any category"
        variant="none"
        size="md"
        class="w-full"
        :ui="{ base: well }"
        @update:model-value="emit('update:category', String($event).trim())"
      />
    </div>

    <div class="space-y-1.5">
      <label for="discussion-course" class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Course code
      </label>
      <UInput
        id="discussion-course"
        :model-value="courseCode"
        type="text"
        maxlength="20"
        placeholder="e.g. CSC584"
        variant="none"
        size="md"
        class="w-full"
        :ui="{ base: `${well} tnum uppercase placeholder:normal-case` }"
        @update:model-value="emit('update:courseCode', String($event))"
      />
    </div>

    <TagFilter :model-value="tag" :options="tagOptions" @update:model-value="emit('update:tag', $event)" />

    <div v-if="author" class="rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3 py-2.5">
      <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Showing one student's threads.
      </p>
      <button
        type="button"
        class="mt-1 h-[var(--control-h-inline)] rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-12)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-4)] active:scale-[0.97]"
        @click="emit('clearAuthor')"
      >
        Show everyone
      </button>
    </div>

    <p class="border-t border-[color:var(--line)] pt-3.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      Tag order is weight. The first tag on a thread counts most when ranking.
    </p>
  </div>
</template>
