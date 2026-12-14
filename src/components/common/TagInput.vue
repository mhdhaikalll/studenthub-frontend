<script setup lang="ts">
import { computed, ref } from 'vue'
import { MAX_INTERESTS, MAX_SLUG_LENGTH, normalizeTag, stripHash } from '@/composables/useTags'

const props = withDefaults(
  defineProps<{
    max?: number
    prefix?: string
    placeholder?: string
    disabled?: boolean
    hint?: string
    /** Used for `aria-describedby` wiring by the parent form field. */
    describedBy?: string
  }>(),
  { max: MAX_INTERESTS, prefix: '', placeholder: 'Add a tag and press Enter' },
)

const model = defineModel<string[]>({ default: () => [] })

const draft = ref('')
const inputEl = ref<{ inputRef?: HTMLInputElement } | null>(null)

const full = computed(() => model.value.length >= props.max)
const canonical = computed(() => normalizeTag(draft.value))
const duplicate = computed(() => Boolean(canonical.value) && model.value.includes(canonical.value))
const canAdd = computed(() => Boolean(canonical.value) && !duplicate.value && !full.value && !props.disabled)

function add() {
  if (!canAdd.value) return
  model.value = [...model.value, canonical.value]
  draft.value = ''
  focus()
}

function focus() {
  const el = inputEl.value?.inputRef
  if (el instanceof HTMLInputElement) el.focus()
}

function remove(index: number) {
  model.value = model.value.filter((_, i) => i !== index)
}

/** Order is positional weight — moving a tag is a real editorial action, not cosmetics. */
function move(index: number, direction: -1 | 1) {
  const target = index + direction
  if (target < 0 || target >= model.value.length) return
  const next = [...model.value]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item!)
  model.value = next
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ',' || event.key === 'Tab') {
    if (!canAdd.value) return
    event.preventDefault()
    add()
  }
  if (event.key === 'Backspace' && !draft.value && model.value.length) {
    model.value = model.value.slice(0, -1)
  }
}
</script>

<template>
  <div>
    <div
      class="flex min-h-11 flex-wrap items-center gap-2.5 rounded-[6px] bg-[var(--canvas)] px-3 py-2.5 ring-1 ring-inset ring-[var(--rule)] transition-[box-shadow] duration-150 focus-within:ring-2 focus-within:ring-[var(--accent-ink)]"
      :class="disabled ? 'cursor-not-allowed bg-[var(--canvas-sunk)]' : ''"
      @click="focus"
    >
      <span
        v-for="(tag, index) in model"
        :key="tag"
        class="group inline-flex h-7 items-center gap-2 rounded-[4px] bg-[var(--accent-wash)] pl-3 pr-2 text-[15px] text-[var(--accent-ink)] font-medium"
      >
        <span class="tnum text-[15px] font-semibold text-[var(--accent-ink)]/60">{{ index + 1 }}</span>
        <span class="font-medium">{{ prefix }}{{ stripHash(tag) }}</span>
        <span v-if="!disabled" class="flex items-center">
          <button
            type="button"
            class="grid size-5 place-items-center rounded-[3px] text-[var(--accent-ink)]/70 transition-colors hover:bg-[var(--accent)]/12 hover:text-[var(--accent-ink)] disabled:opacity-30"
            :disabled="index === 0"
            :aria-label="`Move ${prefix}${stripHash(tag)} earlier`"
            @click.stop="move(index, -1)"
          >
            <UIcon name="i-lucide-chevron-left" class="size-3" />
          </button>
          <button
            type="button"
            class="grid size-5 place-items-center rounded-[3px] text-[var(--accent-ink)]/70 transition-colors hover:bg-[var(--accent)]/12 hover:text-[var(--accent-ink)] disabled:opacity-30"
            :disabled="index === model.length - 1"
            :aria-label="`Move ${prefix}${stripHash(tag)} later`"
            @click.stop="move(index, 1)"
          >
            <UIcon name="i-lucide-chevron-right" class="size-3" />
          </button>
          <button
            type="button"
            class="grid size-5 place-items-center rounded-[3px] text-[var(--accent-ink)]/70 transition-colors hover:bg-[var(--signal-wash)] hover:text-[var(--signal)]"
            :aria-label="`Remove ${prefix}${stripHash(tag)}`"
            @click.stop="remove(index)"
          >
            <UIcon name="i-lucide-x" class="size-3" />
          </button>
        </span>
      </span>

      <UInput
        ref="inputEl"
        v-model="draft"
        :placeholder="full ? 'Maximum reached' : placeholder"
        :disabled="disabled || full"
        variant="none"
        size="sm"
        class="min-w-[9rem] flex-1"
        :maxlength="MAX_SLUG_LENGTH + 1"
        :aria-describedby="describedBy"
        :aria-invalid="duplicate ? 'true' : undefined"
        :ui="{ base: 'h-8 w-full bg-transparent px-2.5 text-[17px] ring-0 focus:ring-0' }"
        @keydown="onKeydown"
        @blur="add"
      />
    </div>

    <div class="mt-2.5 flex items-start justify-between gap-4 text-[15px] font-medium">
      <p class="leading-snug text-[var(--ink-faint)]">
        <span v-if="duplicate" class="text-[var(--signal)]">{{ prefix }}{{ canonical }} is already on the list. </span>
        <span v-else-if="hint">{{ hint }}</span>
        <span v-else>Order matters: the first tag carries the most weight.</span>
      </p>
      <span class="tnum shrink-0 text-[var(--ink-faint)]">{{ model.length }}/{{ max }}</span>
    </div>
  </div>
</template>
