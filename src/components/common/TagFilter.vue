<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { normalizeTag, stripHash } from '@/composables/useTags'

/**
 * One-tag filter (00-foundation.md §Shared component contracts). Emits a
 * canonical slug or null.
 *
 * The list of tags itself comes from the page: the pills are the tags that are
 * actually in the library, so filtering never proposes a tag with no results.
 * The field stays for tags outside that shortlist, and malformed input never
 * leaves the component because a bad `?tag=` is a 400 from the API.
 */
const model = defineModel<string | null>({ default: null })
const props = withDefaults(
  defineProps<{
    label?: string
    describedBy?: string
    /** Tags present in the current library, already ordered. */
    options?: string[]
    maxOptions?: number
  }>(),
  { label: 'Tag', options: () => [], maxOptions: 8 },
)

const draft = ref(model.value ?? '')
const invalid = ref(false)

watch(model, (value) => {
  if (!value) {
    if (draft.value && !normalizeTag(draft.value)) draft.value = ''
    return
  }
  if (normalizeTag(draft.value) !== value) draft.value = value
})

const preview = computed(() => normalizeTag(draft.value))

/** The shortlist plus the active tag, so the chosen pill is always visible. */
const pills = computed(() => {
  const list = props.options.slice(0, props.maxOptions)
  if (model.value && !list.includes(model.value)) return [model.value, ...list]
  return list
})

function pick(slug: string) {
  if (model.value === slug) {
    model.value = null
    draft.value = ''
    invalid.value = false
    return
  }
  draft.value = slug
  invalid.value = false
  model.value = slug
}

function commit() {
  const slug = normalizeTag(draft.value)
  if (!slug) {
    invalid.value = Boolean(draft.value.trim())
    if (model.value !== null) model.value = null
    return
  }
  invalid.value = false
  draft.value = slug
  if (model.value !== slug) model.value = slug
}

function clear() {
  draft.value = ''
  invalid.value = false
  model.value = null
}
</script>

<template>
  <div>
    <p class="mb-2 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
      {{ label }}
    </p>

    <div v-if="pills.length" class="flex flex-wrap gap-2">
      <button
        v-for="slug in pills"
        :key="slug"
        type="button"
        class="inline-flex h-[var(--control-h-pill)] touch-target items-center rounded-full px-3 font-mono text-[length:var(--text-body)] leading-[var(--leading-body)] transition-[transform,scale,background-color,color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
        :class="
          model === slug
            ? 'bg-[var(--root-ink-3)] text-[var(--ink-12)] shadow-none'
            : 'bg-[var(--surface-top)] text-[var(--ink-11)] shadow-[var(--shadow-toggle)] hover:text-[var(--ink-12)]'
        "
        :aria-pressed="model === slug"
        @click="pick(slug)"
      >
        #{{ stripHash(slug) }}
      </button>
    </div>

    <div
      class="mt-2 flex h-[var(--control-h)] items-center gap-1 rounded-[var(--radius-control)] bg-[var(--ink-3)] pl-3 pr-1.5 transition-[background-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)] focus-within:bg-[var(--ink-4)] focus-within:shadow-[0_0_0_2px_var(--focus-ring)]"
      :class="invalid ? 'shadow-[0_0_0_1px_var(--signal)]' : ''"
    >
      <span class="text-[length:var(--text-field)] text-[var(--ink-10)]" aria-hidden="true">#</span>
      <input
        :id="`tag-filter-${label}`"
        v-model="draft"
        type="text"
        inputmode="text"
        autocomplete="off"
        spellcheck="false"
        :placeholder="pills.length ? 'Another tag' : 'Any tag'"
        maxlength="40"
        class="h-full min-w-0 flex-1 bg-transparent text-[length:var(--text-field)] text-[var(--ink-12)] outline-none placeholder:text-[var(--ink-10)]"
        :aria-label="label"
        :aria-describedby="describedBy"
        :aria-invalid="invalid ? 'true' : undefined"
        @blur="commit"
        @keydown.enter.prevent="commit"
        @keydown.esc="clear"
      />
      <button
        v-if="draft"
        type="button"
        class="grid size-[var(--control-h-icon)] touch-target place-items-center rounded-full text-[var(--ink-10)] transition-[background-color,color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)] active:scale-[0.92]"
        aria-label="Clear tag filter"
        @click="clear"
      >
        <UIcon name="i-lucide-x" class="size-3.5" />
      </button>
    </div>

    <p class="mt-1.5 h-4 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
      <span v-if="invalid" class="text-[var(--signal)]" role="alert">Use letters, numbers and dashes.</span>
      <span v-else-if="preview && preview !== model">
        Filters on <span class="text-[var(--ink-12)]">#{{ stripHash(preview) }}</span> when you leave the field.
      </span>
    </p>
  </div>
</template>
