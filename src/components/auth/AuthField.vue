<script setup lang="ts">
defineProps<{
  name: string
  label: string
  type?: string
  placeholder?: string
  autocomplete?: string
  required?: boolean
  hint?: string
  error?: string
  invalid?: boolean
  disabled?: boolean
  inputmode?: 'text' | 'email' | 'numeric' | 'tel'
}>()

const model = defineModel<string>({ default: '' })
</script>

<template>
  <UFormField
    :name="name"
    :label="label"
    :error="error"
    :required="required"
    size="md"
    :ui="{
      label: 'mb-2.5 text-[15px] font-medium text-[var(--ink)]',
      error: 'mt-2.5 text-[15px] leading-snug text-[var(--signal)]',
      container: 'relative',
    }"
  >
    <template v-if="hint" #hint>
      <span class="text-[15px] text-[var(--ink-faint)] font-medium">{{ hint }}</span>
    </template>

    <UInput
      v-model="model"
      :type="type ?? 'text'"
      :placeholder="placeholder"
      :autocomplete="autocomplete"
      :disabled="disabled"
      :inputmode="inputmode"
      :aria-invalid="invalid ? 'true' : undefined"
      variant="none"
      size="md"
      class="w-full"
      :ui="{
        base: [
          'h-11 w-full rounded-[6px] bg-[var(--canvas)] px-4.5 text-[18px] text-[var(--ink)]',
          'ring-1 ring-inset ring-[var(--rule)] placeholder:text-[var(--ink-faint)]',
          'transition-[box-shadow,background-color] duration-150',
          'hover:ring-[var(--ink-faint)]',
          'focus:ring-2 focus:ring-[var(--accent-ink)] focus:outline-none',
          'disabled:cursor-not-allowed disabled:bg-[var(--canvas-sunk)] disabled:text-[var(--ink-faint)]',
          invalid ? 'ring-[var(--signal)]' : '',
        ].join(' '),
        trailing: 'pe-1.5',
      }"
    >
      <template v-if="$slots.trailing" #trailing>
        <slot name="trailing" />
      </template>
    </UInput>
  </UFormField>
</template>
