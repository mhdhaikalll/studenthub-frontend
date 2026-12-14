<script setup lang="ts">
import { computed } from 'vue'
import TagFilter from '@/components/common/TagFilter.vue'
import { FILE_TYPE_OPTIONS } from '@/lib/resource-format'
import type { ResourceFileType } from '@/lib/resources-api'

/**
 * The filter panel: a white raised panel of wells and pills. Each control is
 * a Nuxt UI primitive so focus, invalid state and large type button behave the
 * way the rest of the app expects.
 */
const props = defineProps<{
  category: string
  courseCode: string
  fileType: ResourceFileType | null
  tag: string | null
  uploader: string
  /** Tags that exist in the library, for the pill shortlist. */
  tagOptions?: string[]
}>()

const emit = defineEmits<{
  'update:category': [value: string]
  'update:courseCode': [value: string]
  'update:fileType': [value: ResourceFileType | null]
  'update:tag': [value: string | null]
  clearUploader: []
  clearAll: []
}>()

const active = computed(() =>
  Boolean(props.category || props.courseCode || props.fileType || props.tag || props.uploader),
)

function toggleType(value: ResourceFileType) {
  emit('update:fileType', props.fileType === value ? null : value)
}

const pill =
  'inline-flex h-[var(--control-h-pill)] touch-target items-center gap-1.5 rounded-full px-3 text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[transform,scale,background-color,color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]'

const well =
  'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] focus-visible:outline-none'
</script>

<template>
  <div class="tone tcard space-y-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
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
        File type
      </legend>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="option in FILE_TYPE_OPTIONS"
          :key="option.value"
          type="button"
          :class="[
            pill,
            fileType === option.value
              ? 'bg-[var(--ink-4)] text-[var(--ink-12)]'
              : 'bg-[var(--surface-top)] text-[var(--ink-11)] shadow-[var(--shadow-toggle)] hover:text-[var(--ink-12)]',
          ]"
          :aria-pressed="fileType === option.value"
          @click="toggleType(option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </fieldset>

    <div class="space-y-1.5">
      <label for="resource-category" class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Category
      </label>
      <UInput
        id="resource-category"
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
      <label for="resource-course" class="block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Course code
      </label>
      <UInput
        id="resource-course"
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

    <div v-if="uploader" class="rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3 py-2.5">
      <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Showing one student's uploads.
      </p>
      <button
        type="button"
        class="mt-1 h-[var(--control-h-inline)] rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-12)] transition-[background-color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-4)] active:scale-[0.97]"
        @click="emit('clearUploader')"
      >
        Show everyone
      </button>
    </div>

    <p class="border-t border-[color:var(--line)] pt-3.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      Tag order is weight. The first tag on a file counts most when ranking.
    </p>
  </div>
</template>
