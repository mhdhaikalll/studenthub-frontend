<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { legalDocFromHash, useLegal } from '@/composables/useLegal'
import { LEGAL, LEGAL_CONTACT_EMAIL, LEGAL_UPDATED, type LegalDoc } from '@/lib/legal-content'

/**
 * The privacy notice and terms of use, in one dialog that switches between them.
 * Long-form reading: a fixed header and footer around one scrolling column.
 */
const { current, openLegal, closeLegal } = useLegal()

const DOCS: { key: LegalDoc; label: string }[] = [
  { key: 'privacy', label: 'Privacy' },
  { key: 'terms', label: 'Terms' },
]

const doc = computed(() => (current.value ? LEGAL[current.value] : null))
const body = ref<HTMLElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
let opener: HTMLElement | null = null

function close() {
  closeLegal()
}

const panel = ref<HTMLElement | null>(null)

function onKeydown(event: KeyboardEvent) {
  if (!current.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  // Keep Tab inside the dialog: the page behind it is inert while it is open.
  if (event.key === 'Tab' && panel.value) {
    const focusable = [...panel.value.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')]
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (!first || !last) return
    const inside = panel.value.contains(document.activeElement)
    if (event.shiftKey && (document.activeElement === first || !inside)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
      event.preventDefault()
      first.focus()
    }
  }
}

watch(current, async (next, previous) => {
  if (next && !previous) {
    // Remember what opened it, so focus returns there on close.
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.documentElement.style.overflow = 'hidden'
    await nextTick()
    closeButton.value?.focus()
  } else if (!next && previous) {
    document.documentElement.style.overflow = ''
    opener?.focus()
    opener = null
  }
  // Switching documents starts the reader at the top of the new one.
  if (next) {
    await nextTick()
    if (body.value) body.value.scrollTop = 0
  }
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  const fromHash = legalDocFromHash(window.location.hash)
  if (fromHash) openLegal(fromHash)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.documentElement.style.overflow = ''
})
</script>

<template>
  <div
    v-if="doc && current"
    class="fixed inset-0 z-[60] grid place-items-center bg-[var(--rail)]/50 px-4 py-6 backdrop-blur-[2px] sm:px-5 sm:py-9"
    @click.self="close"
  >
    <div
      ref="panel"
      class="tone surface-overlay flex max-h-full min-h-0 w-full max-w-[44rem] flex-col overflow-hidden rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-modal)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-title"
      aria-describedby="legal-summary"
    >
      <header class="shrink-0 border-b border-[color:var(--line)] px-5 pb-4 pt-5 sm:px-6">
        <div class="flex items-start justify-between gap-4">
          <div class="min-w-0">
            <h2
              id="legal-title"
              class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] tracking-[var(--tracking-display)] text-[var(--ink-12)]"
            >
              {{ doc.title }}
            </h2>
            <p class="mt-1 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
              Last updated {{ LEGAL_UPDATED }}
            </p>
          </div>
          <button
            ref="closeButton"
            type="button"
            class="grid size-8 shrink-0 touch-target place-items-center rounded-[var(--radius-control)] text-[var(--ink-10)] transition-colors duration-[var(--dur-hover)] hover:bg-[var(--ink-2)] hover:text-[var(--ink-12)]"
            aria-label="Close"
            @click="close"
          >
            <UIcon name="i-lucide-x" class="size-4" />
          </button>
        </div>

        <div class="mt-4 inline-flex rounded-full bg-[var(--ink-3)] p-0.5" role="group" aria-label="Document">
          <button
            v-for="option in DOCS"
            :key="option.key"
            type="button"
            class="flex h-7 items-center rounded-full px-3.5 text-[length:var(--text-meta)] font-medium leading-[var(--leading-meta)] transition-[color,scale] duration-[var(--dur-hover)] ease-[var(--ease-out)] active:scale-[0.97]"
            :class="
              current === option.key
                ? 'bg-[var(--surface-top)] text-[var(--ink-12)] shadow-[var(--shadow-toggle)]'
                : 'text-[var(--ink-11)] hover:text-[var(--ink-12)]'
            "
            :aria-pressed="current === option.key"
            @click="openLegal(option.key)"
          >
            {{ option.label }}
          </button>
        </div>
      </header>

      <div ref="body" class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6" tabindex="-1">
        <p
          id="legal-summary"
          class="text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]"
        >
          {{ doc.summary }}
        </p>

        <section v-for="section in doc.sections" :key="section.id" class="mt-7" :aria-labelledby="`legal-${section.id}`">
          <h3
            :id="`legal-${section.id}`"
            class="text-[length:var(--text-body)] font-semibold leading-[var(--leading-body)] text-[var(--ink-12)]"
          >
            {{ section.heading }}
          </h3>
          <template v-for="(block, index) in section.blocks" :key="index">
            <ul
              v-if="Array.isArray(block)"
              class="mt-2.5 list-disc space-y-1.5 pl-5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)] marker:text-[var(--ink-9)]"
            >
              <li v-for="item in block" :key="item">{{ item }}</li>
            </ul>
            <p v-else class="mt-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
              {{ block }}
            </p>
          </template>
        </section>
      </div>

      <footer
        class="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[color:var(--line)] px-5 py-3.5 sm:px-6"
      >
        <p class="text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-11)]">
          Questions or requests:
          <a
            :href="`mailto:${LEGAL_CONTACT_EMAIL}`"
            class="font-medium text-[var(--ink-12)] underline decoration-[var(--ink-7)] underline-offset-[3px] transition-colors hover:decoration-current"
          >
            {{ LEGAL_CONTACT_EMAIL }}
          </a>
        </p>
        <button
          type="button"
          class="tone inline-flex h-[var(--control-h)] items-center rounded-[var(--radius-control)] bg-[var(--surface-top)] px-4 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97]"
          @click="close"
        >
          Close
        </button>
      </footer>
    </div>
  </div>
</template>
