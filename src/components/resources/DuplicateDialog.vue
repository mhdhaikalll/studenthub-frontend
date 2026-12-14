<script setup lang="ts">
import { computed } from 'vue'
import type { DuplicateRef } from '@/lib/resources-api'

/**
 * 04-resources.md §Page 3 — the three duplicate levels are different facts, so
 * they get different sentences. There is no "upload anyway": the backend refuses
 * and offers no override, so the dialog never pretends otherwise.
 */
const props = defineProps<{
  open: boolean
  level: 1 | 2 | 3
  duplicates: DuplicateRef[]
}>()

const emit = defineEmits<{ 'update:open': [value: boolean]; edit: [] }>()

interface LevelCopy {
  title: string
  body: string
  /** What the duplicate actually is, in the student's terms. */
  meaning: string
  /** Whether changing metadata could ever help. Only level 3 can differ in text. */
  metadataHelps: boolean
}

const COPY: Record<1 | 2 | 3, LevelCopy> = {
  1: {
    title: 'This exact file is already here',
    body: 'The bytes are identical to a file already in the library, so the server refuses a second copy.',
    meaning: 'Identical file',
    metadataHelps: false,
  },
  2: {
    title: 'The same document already exists in another format',
    body: 'The text matches a file that is already uploaded under a different format.',
    meaning: 'Same document, other format',
    metadataHelps: false,
  },
  3: {
    title: 'A very similar document already exists',
    body: 'Most of the text overlaps an existing upload. Uploading it again would split the same notes across two pages.',
    meaning: 'Very similar text',
    metadataHelps: false,
  },
}

const copy = computed(() => COPY[props.level])
const single = computed(() => props.duplicates.length === 1)
const top = computed(() => props.duplicates[0] ?? null)

function similarityLabel(value?: number): string {
  if (typeof value !== 'number') return ''
  return `${Math.round(value * 100)}% overlap`
}

function close() {
  emit('update:open', false)
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[var(--rail)]/50 px-5 py-9 backdrop-blur-[2px]"
    role="dialog"
    aria-modal="true"
    aria-labelledby="duplicate-title"
    @click.self="close"
  >
    <div class="min-w-0 w-full max-w-[32rem] rounded-[var(--radius-container)] bg-[var(--surface-top)] tone surface-overlay shadow-[var(--shadow-modal)]">
      <!-- The result of the check is the header; there is no separate dialog shell -->
      <div class="border-b border-[var(--rule)] px-6 pb-5 pt-6">
        <div class="flex items-start gap-4">
          <span class="mt-1.5 grid size-8 shrink-0 place-items-center rounded-full bg-[var(--canvas-sunk)]">
            <UIcon name="i-lucide-copy-check" class="size-4 text-[var(--ink-soft)]" />
          </span>
          <div class="min-w-0">
            <p class="flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-faint)]">
              Duplicate check
              <span class="tnum rounded-[3px] border border-[var(--rule)] px-2 py-px text-[15px] font-semibold tracking-[0.04em] text-[var(--ink-soft)]">
                Level {{ level }} · {{ copy.meaning }}
              </span>
            </p>
            <h2 id="duplicate-title" class="mt-2.5 text-[1.15rem] font-semibold leading-[1.25] tracking-[-0.015em] text-balance">
              {{ copy.title }}
            </h2>
          </div>
        </div>
        <p class="mt-3.5 text-[15px] leading-[1.6] text-[var(--ink-soft)] font-medium">{{ copy.body }}</p>
      </div>

      <div class="max-h-[45vh] overflow-y-auto px-6 py-4">
        <p class="text-[15px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-faint)]">
          {{ duplicates.length }} existing {{ duplicates.length === 1 ? 'file' : 'files' }}
        </p>
        <ul class="mt-3 divide-y divide-[var(--rule)]">
          <li v-for="item in duplicates" :key="item.id">
            <RouterLink
              :to="`/resources/${item.id}`"
              class="group flex items-center gap-3.5 py-3.5"
              @click="close"
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate text-[17px] font-medium transition-colors group-hover:text-[var(--accent-ink)]">
                  {{ item.title }}
                </span>
                <span v-if="item.similarity !== undefined" class="tnum mt-1.5 block text-[15px] text-[var(--ink-faint)] font-medium">
                  {{ similarityLabel(item.similarity) }}
                </span>
              </span>
              <UIcon name="i-lucide-arrow-up-right" class="size-3.5 shrink-0 text-[var(--ink-faint)] transition-colors group-hover:text-[var(--accent-ink)]" />
            </RouterLink>
          </li>
        </ul>
      </div>

      <div class="border-t border-[var(--rule)] px-6 py-5">
        <p class="text-[15px] leading-[1.55] text-[var(--ink-faint)] font-medium">
          <template v-if="!copy.metadataHelps">
            Changing the title or tags will not get past this check — the file content is what matched.
          </template>
          Nothing was uploaded, and no points were awarded.
        </p>

        <div class="mt-4 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            class="inline-flex h-9 items-center gap-2.5 rounded-[6px] border border-[var(--rule)] px-4.5 text-[15px] font-medium transition-colors hover:border-[var(--ink-faint)]"
            @click="emit('edit')"
          >
            <UIcon name="i-lucide-pen-line" class="size-3.5" />
            Edit my metadata
          </button>
          <RouterLink
            v-if="single && top"
            :to="`/resources/${top.id}`"
            class="inline-flex h-9 items-center gap-2.5 rounded-[6px] bg-[var(--accent)] px-4.5 text-[15px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)]"
            @click="close"
          >
            <UIcon name="i-lucide-arrow-right" class="size-3.5" />
            Open the existing file
          </RouterLink>
          <button
            v-else
            type="button"
            class="inline-flex h-9 items-center rounded-[6px] bg-[var(--accent)] px-4.5 text-[15px] font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-deep)]"
            @click="close"
          >
            Pick one above
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
