<script setup lang="ts">
import { computed } from 'vue'
import TagFilter from '@/components/common/TagFilter.vue'
import { WORKSPACE_LIMITS, WORKSPACE_SCOPES, WORKSPACE_SORTS, type WorkspaceScope, type WorkspaceSort } from '@/lib/workspaces-api'

/**
 * The index rail (06-workspaces.md §Page 1): scope, search, course, tag, visibility
 * and order. Scope tabs also exist above the list on a phone, so this rail is the
 * desktop instrument and stays a disclosure on narrow screens.
 */
const props = defineProps<{
  scope: WorkspaceScope
  search: string
  courseCode: string
  tag: string | null
  visibility: 'PUBLIC' | 'PRIVATE' | null
  sort: WorkspaceSort
  resultCount: number | null
  personalized: boolean
}>()

const emit = defineEmits<{
  'update:scope': [value: WorkspaceScope]
  'update:courseCode': [value: string]
  'update:tag': [value: string | null]
  'update:visibility': [value: 'PUBLIC' | 'PRIVATE' | null]
  'update:sort': [value: WorkspaceSort]
  clearAll: []
}>()

const active = computed(
  () => props.scope !== 'all' || Boolean(props.search || props.courseCode || props.tag || props.visibility),
)

const well =
  'h-[var(--control-h)] w-full rounded-[var(--radius-control)] border-0 bg-[var(--ink-3)] px-3 text-[length:var(--text-field)] text-[var(--ink-12)] placeholder:text-[var(--ink-10)] transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] focus:bg-[var(--ink-4)] focus:shadow-[0_0_0_2px_var(--focus-ring)] focus-visible:outline-none'

function toggleVisibility(value: 'PUBLIC' | 'PRIVATE') {
  emit('update:visibility', props.visibility === value ? null : value)
}
</script>

<template>
  <div class="tcard flex flex-col gap-5 rounded-[var(--radius-container)] bg-[var(--surface-top)] p-4 shadow-[var(--shadow-card)]">
    <div class="flex items-center justify-between gap-3">
      <div class="min-w-0">
        <h2 class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]">Filter</h2>
        <p v-if="resultCount !== null" class="mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
          <span class="tnum">{{ resultCount }}</span> {{ resultCount === 1 ? 'group' : 'groups' }}
          <span v-if="personalized" class="text-[var(--accent-ink)]">· ranked</span>
        </p>
      </div>
      <button
        v-if="active"
        type="button"
        class="h-[var(--control-h-inline)] shrink-0 rounded-[var(--radius-control)] px-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.97]"
        @click="emit('clearAll')"
      >
        Reset
      </button>
    </div>

    <fieldset>
      <legend class="mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">Scope</legend>
      <div class="flex rounded-full bg-[var(--ink-3)] p-1" role="group" aria-label="Group scope">
        <button
          v-for="option in WORKSPACE_SCOPES"
          :key="option.value"
          type="button"
          class="h-[var(--control-h-pill)] flex-1 rounded-full px-2 text-[length:var(--text-body)] leading-none transition-[background-color,color,scale] duration-[var(--dur-hover)] active:scale-[0.97]"
          :class="scope === option.value ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]' : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'"
          :aria-pressed="scope === option.value"
          :title="option.hint"
          @click="emit('update:scope', option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </fieldset>

    <div>
      <label for="ws-course" class="mb-2 block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
        Course
      </label>
      <input
        id="ws-course"
        :value="courseCode"
        type="text"
        :maxlength="WORKSPACE_LIMITS.courseCodeMax"
        placeholder="e.g. CSC584"
        class="tnum uppercase placeholder:normal-case"
        :class="well"
        @input="emit('update:courseCode', ($event.target as HTMLInputElement).value)"
      />
    </div>

    <TagFilter
      id="ws-tag"
      :model-value="tag"
      label="Tag"
      @update:model-value="(value) => emit('update:tag', value)"
    />

    <fieldset>
      <legend class="mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">Visibility</legend>
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="inline-flex h-[var(--control-h-pill)] items-center justify-center gap-1.5 rounded-full text-[length:var(--text-body)] leading-none transition-[background-color,color,box-shadow,transform] duration-[var(--dur-hover)] active:scale-[0.97]"
          :class="visibility === 'PUBLIC' ? 'bg-[var(--root-ink-3)] text-[var(--ink-12)]' : 'bg-[var(--surface-top)] text-[var(--ink-11)] shadow-[var(--shadow-toggle)] hover:text-[var(--ink-12)]'"
          :aria-pressed="visibility === 'PUBLIC'"
          @click="toggleVisibility('PUBLIC')"
        >
          <UIcon name="i-lucide-globe" class="size-3.5" />
          Public
        </button>
        <button
          type="button"
          class="inline-flex h-[var(--control-h-pill)] items-center justify-center gap-1.5 rounded-full text-[length:var(--text-body)] leading-none transition-[background-color,color,box-shadow,transform] duration-[var(--dur-hover)] active:scale-[0.97]"
          :class="visibility === 'PRIVATE' ? 'bg-[var(--root-ink-3)] text-[var(--ink-12)]' : 'bg-[var(--surface-top)] text-[var(--ink-11)] shadow-[var(--shadow-toggle)] hover:text-[var(--ink-12)]'"
          :aria-pressed="visibility === 'PRIVATE'"
          @click="toggleVisibility('PRIVATE')"
        >
          <UIcon name="i-lucide-lock" class="size-3.5" />
          Private
        </button>
      </div>
    </fieldset>

    <div>
      <span class="mb-2 block text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">Order</span>
      <div class="flex flex-col gap-0.5" role="radiogroup" aria-label="Order groups">
        <button
          v-for="option in WORKSPACE_SORTS"
          :key="option.value"
          type="button"
          role="radio"
          class="flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] px-2.5 text-left text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[background-color,color,scale] duration-[var(--dur-hover)] active:scale-[0.98]"
          :class="sort === option.value ? 'bg-[var(--ink-3)] text-[var(--ink-12)]' : 'text-[var(--ink-11)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]'"
          :aria-checked="sort === option.value"
          @click="emit('update:sort', option.value)"
        >
          <UIcon
            :name="sort === option.value ? 'i-lucide-circle-dot' : 'i-lucide-circle'"
            class="size-3.5 shrink-0"
            :class="sort === option.value ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-9)]'"
          />
          <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
