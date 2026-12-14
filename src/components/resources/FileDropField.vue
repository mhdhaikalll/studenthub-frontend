<script setup lang="ts">
import { computed, ref } from 'vue'
import ResourcePlate from '@/components/resources/ResourcePlate.vue'
import { RESOURCE_LIMITS, type ResourceFileType } from '@/lib/resources-api'
import { fileExtension, fileTypeSpec, formatFileSize, sizeShare } from '@/lib/resource-format'

/**
 * 04-resources.md §Page 3 — the file is the subject of this page, so it gets the
 * whole panel rather than a field row. Client-side checks are fast feedback only:
 * the server still enforces MIME, extension and size.
 */
const file = defineModel<File | null>({ default: null })

const dragDepth = ref(0)
const error = ref('')
const input = ref<HTMLInputElement | null>(null)

const dragging = computed(() => dragDepth.value > 0)

const typeOf = computed<ResourceFileType | null>(() => {
  if (!file.value) return null
  const ext = fileExtension(file.value.name, '')
  return (RESOURCE_LIMITS.fileTypes as readonly string[]).includes(ext) ? (ext as ResourceFileType) : null
})

const spec = computed(() => (typeOf.value ? fileTypeSpec(typeOf.value) : null))
const share = computed(() => (file.value ? sizeShare(file.value.size, RESOURCE_LIMITS.fileMaxBytes) : 0))

function isAllowed(name: string): boolean {
  const ext = fileExtension(name, '')
  return (RESOURCE_LIMITS.fileTypes as readonly string[]).includes(ext)
}

function accept(selected: File | null | undefined) {
  error.value = ''
  if (!selected) return

  if (!isAllowed(selected.name)) {
    error.value = `Only ${RESOURCE_LIMITS.fileTypes.join(', ').toUpperCase()} files are accepted. That was .${fileExtension(
      selected.name,
      'unknown',
    )}.`
    return
  }
  if (selected.size > RESOURCE_LIMITS.fileMaxBytes) {
    error.value = `${formatFileSize(selected.size)} is over the 20 MB limit. Compress it, or split the document.`
    return
  }
  if (selected.size === 0) {
    error.value = 'That file is empty.'
    return
  }
  file.value = selected
}

function onPick(event: Event) {
  const target = event.target as HTMLInputElement
  accept(target.files?.[0])
  target.value = ''
}

function onDrop(event: DragEvent) {
  dragDepth.value = 0
  accept(event.dataTransfer?.files?.[0])
}

function onEnter() {
  dragDepth.value += 1
}

function onLeave() {
  dragDepth.value = Math.max(0, dragDepth.value - 1)
}

function openPicker() {
  input.value?.click()
}

function clear() {
  file.value = null
  error.value = ''
}

defineExpose({ openPicker })
</script>

<template>
  <div>
    <input
      ref="input"
      type="file"
      class="sr-only"
      :accept="RESOURCE_LIMITS.fileTypes.map((type) => `.${type}`).join(',')"
      aria-label="Choose a document to upload"
      @change="onPick"
    />

    <!-- Empty: one drop surface, the whole panel, keyboard-reachable button inside it -->
    <div
      v-if="!file"
      class="tone relative rounded-[var(--radius-container)] border-[length:var(--hairline)] border-dashed px-6 py-10 text-center shadow-[var(--shadow-card)] transition-[background-color,border-color,box-shadow] duration-[var(--dur-hover)] ease-[var(--ease-out)]"
      :class="
        error
          ? 'border-[color:var(--signal)] bg-[var(--signal-wash)]'
          : dragging
            ? 'border-[color:var(--accent-ink)] bg-[var(--accent-wash)]'
            : 'border-[color:var(--line)] bg-[var(--surface-top)] hover:border-[color:var(--ink-8)]'
      "
      @dragenter.prevent="onEnter"
      @dragover.prevent
      @dragleave.prevent="onLeave"
      @drop.prevent="onDrop"
    >
      <span class="mx-auto grid size-11 place-items-center rounded-full bg-[var(--ink-3)]">
        <UIcon :name="dragging ? 'i-lucide-download' : 'i-lucide-upload'" class="size-5" :class="dragging ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-soft)]'" />
      </span>

      <p class="mt-4 text-[length:var(--text-title)] leading-[var(--leading-title)] text-[var(--ink-12)]">
        {{ dragging ? 'Drop the document' : 'Drop a document here' }}
      </p>
      <p class="mx-auto mt-2 max-w-[38ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
        One file. PDF, DOCX, PPTX or CSV, up to 20 MB.
      </p>

      <button
        type="button"
        class="tone mt-5 inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--surface-top)] px-3.5 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
        @click="openPicker"
      >
        <UIcon name="i-lucide-folder-open" class="size-3.5" />
        Choose a file
      </button>

      <p class="mt-3.5 text-[15px] text-[var(--ink-faint)] font-medium">or drag it onto this panel</p>
    </div>

    <!-- Chosen: the file gets a real object slot, with its own capacity reading -->
    <div v-else class="rounded-[10px] border border-[var(--rule)] bg-[var(--canvas)] p-5">
      <div class="flex items-start gap-4.5">
        <ResourcePlate :file-type="typeOf ?? fileExtension(file.name, 'pdf')" :file-name="file.name" size="lg" />

        <div class="min-w-0 flex-1">
          <p class="truncate text-[18px] font-medium" :title="file.name">{{ file.name }}</p>
          <p class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px] text-[var(--ink-faint)] font-medium">
            <span class="tnum font-medium text-[var(--ink-soft)]">{{ formatFileSize(file.size) }}</span>
            <span aria-hidden="true">·</span>
            <span>{{ spec?.label }}</span>
            <span aria-hidden="true">·</span>
            <span>{{ spec?.description }}</span>
          </p>

          <div class="mt-4">
            <div class="flex items-center justify-between gap-4 text-[15px] text-[var(--ink-faint)] font-medium">
              <span>Size against the 20 MB limit</span>
              <span class="tnum">{{ share }}%</span>
            </div>
            <div class="mt-2 h-1 overflow-hidden rounded-full bg-[var(--canvas-sunk)]" role="presentation">
              <div
                class="h-full rounded-full transition-[width] duration-300"
                :class="share > 85 ? 'bg-[var(--signal)]' : 'bg-[var(--accent-ink)]'"
                :style="{ width: `${share}%` }"
              ></div>
            </div>
          </div>
        </div>

        <div class="flex shrink-0 flex-col items-end gap-2.5">
          <button
            type="button"
            class="inline-flex h-7 items-center rounded-[5px] border border-[var(--rule)] px-3 text-[15px] font-medium text-[var(--ink-soft)] transition-colors hover:border-[var(--ink-faint)] hover:text-[var(--ink)]"
            @click="openPicker"
          >
            Replace
          </button>
          <button
            type="button"
            class="inline-flex h-7 items-center gap-2 rounded-[5px] px-3 text-[15px] font-medium text-[var(--ink-faint)] transition-colors hover:bg-[var(--signal-wash)] hover:text-[var(--signal)]"
            @click="clear"
          >
            <UIcon name="i-lucide-x" class="size-3" />
            Remove
          </button>
        </div>
      </div>
    </div>

    <p v-if="error" class="mt-3 flex items-start gap-2.5 text-[15px] leading-snug text-[var(--signal)] font-medium" role="alert">
      <UIcon name="i-lucide-circle-alert" class="mt-px size-3.5 shrink-0" />
      {{ error }}
    </p>
    <p v-else-if="!file" class="mt-3 text-[15px] leading-snug text-[var(--ink-faint)] font-medium">
      Your original filename is kept. The file itself cannot be replaced after upload.
    </p>
  </div>
</template>
