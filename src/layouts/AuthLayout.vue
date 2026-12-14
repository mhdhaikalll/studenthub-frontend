<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import gsap from 'gsap'
import AuthPanelArt from '@/components/auth/AuthPanelArt.vue'
import BrandMark from '@/components/common/BrandMark.vue'
import { useLegal } from '@/composables/useLegal'
import ThemeToggle from '@/components/common/ThemeToggle.vue'

const route = useRoute()
const year = new Date().getFullYear()
const { openLegal } = useLegal()

const flipped = computed(() => route.path === '/register')

const panel = computed(() =>
  flipped.value
    ? {
        title: 'Everything your course needs, in one place.',
        body: 'Course notes, past papers and study sessions shared by the people sitting the same exams as you.',
        variant: 'rings' as const,
      }
    : {
        title: 'Welcome back.',
        body: 'Your threads, saved files and study sessions are exactly where you left them.',
        variant: 'arcs' as const,
      },
)

const capabilities = [
  {
    icon: 'i-lucide-messages-square',
    title: 'Ask and answer',
    body: 'Course questions with votes, so the useful answer rises.',
  },
  {
    icon: 'i-lucide-files',
    title: 'Shared resources',
    body: 'Notes and past papers, with a small cost that keeps people contributing.',
  },
  {
    icon: 'i-lucide-users-round',
    title: 'Peer mentoring',
    body: 'Request a senior student for a session when a thread is not enough.',
  },
  {
    icon: 'i-lucide-calendar-check',
    title: 'One planner',
    body: 'Deadlines, tasks and mentoring sessions on a single timeline.',
  },
]

const alternative = computed(() =>
  flipped.value ? { to: '/login', label: 'Sign in' } : { to: '/register', label: 'Create account' },
)

const stage = ref<HTMLElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)
const formEl = ref<HTMLElement | null>(null)
const copyEl = ref<HTMLElement | null>(null)
const formInner = ref<HTMLElement | null>(null)

const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function setStage(swapped: boolean, immediate = false) {
  const p = panelEl.value
  const f = formEl.value
  if (!p || !f || !stage.value) return

  if (!isDesktop()) {
    gsap.set([p, f], { xPercent: 0 })
    return
  }

  const duration = immediate || reduced() ? 0 : 0.62
  const ease = 'power4.out'

  gsap.to(p, {
    xPercent: swapped ? 100 : 0,
    duration,
    ease,
    overwrite: 'auto',
  })
  gsap.to(f, {
    xPercent: swapped ? -100 : 0,
    duration,
    ease,
    overwrite: 'auto',
  })
}

function animateCopy(swapped: boolean, immediate = false) {
  const node = copyEl.value
  const inner = formInner.value
  if (!node) return

  if (immediate || reduced()) {
    gsap.set(node, { autoAlpha: 1, y: 0 })
    if (inner) gsap.set(inner, { autoAlpha: 1, y: 0 })
    return
  }

  gsap
    .timeline()
    .to(node, { autoAlpha: 0, y: swapped ? 10 : -10, duration: 0.18, ease: 'power1.in' })
    .set(node, { y: swapped ? -12 : 12 })
    .to(node, { autoAlpha: 1, y: 0, duration: 0.42, ease: 'power3.out' }, '+=0.06')

  if (inner) {
    gsap.fromTo(
      inner,
      { autoAlpha: 0, y: 12 },
      { autoAlpha: 1, y: 0, duration: 0.5, delay: 0.12, ease: 'power3.out' },
    )
  }
}

onMounted(() => {
  if (!panelEl.value || !formEl.value) return
  gsap.set([panelEl.value, formEl.value], { force3D: true })
  setStage(flipped.value, true)
})

watch(flipped, (swapped) => {
  setStage(swapped)
  animateCopy(swapped)
})

function onResize() {
  if (!isDesktop()) {
    gsap.set([panelEl.value, formEl.value], { clearProps: 'transform' })
  } else {
    setStage(flipped.value, true)
  }
}

onMounted(() => window.addEventListener('resize', onResize))
</script>

<template>
  <div ref="stage" class="relative min-h-dvh bg-[var(--canvas)] lg:h-dvh lg:overflow-hidden">
    <section
      ref="panelEl"
      class="relative hidden bg-[var(--panel)] text-[var(--panel-ink)] lg:absolute lg:inset-y-0 lg:left-0 lg:flex lg:w-1/2 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-[var(--panel-line)] lg:px-15 lg:py-11 xl:py-13"
    >
      <AuthPanelArt :variant="panel.variant" />

      <div class="relative flex flex-1 flex-col">
        <RouterLink to="/" class="inline-flex w-fit items-center gap-3" aria-label="StudentHub home">
          <BrandMark :size="28" class="text-[var(--accent)]" />
          <span class="text-[17px] font-semibold tracking-[-0.01em]">StudentHub</span>
        </RouterLink>

        <div class="flex flex-1 flex-col justify-center py-11">
          <div ref="copyEl" class="max-w-[26rem]">
            <h2 class="text-[2.1rem] font-semibold leading-[1.12] tracking-[-0.025em] text-balance">
              {{ panel.title }}
            </h2>
            <p class="mt-4.5 max-w-[36ch] text-[18px] leading-[1.6] text-[var(--panel-soft)]">
              {{ panel.body }}
            </p>
          </div>

          <ul class="mt-9 max-w-[26rem] border-t border-[var(--panel-line)]">
            <li
              v-for="item in capabilities"
              :key="item.title"
              class="flex gap-4.5 border-b border-[var(--panel-line)] py-4.5 xl:py-5"
            >
              <UIcon :name="item.icon" class="mt-1.5 size-4 shrink-0 text-[var(--accent-ink)]" />
              <div class="min-w-0">
                <p class="text-[17px] font-medium leading-tight">{{ item.title }}</p>
                <p class="mt-2 text-[15px] leading-[1.5] text-[var(--panel-soft)] font-medium">{{ item.body }}</p>
              </div>
            </li>
          </ul>
        </div>

        <div class="flex items-end justify-between gap-7 border-t border-[var(--panel-line)] pt-6">
          <p class="text-[15px] font-medium text-[var(--panel-soft)]">
            Built by students, for students.
          </p>
          <p class="text-[15px] text-[var(--panel-soft)]/85 font-medium">
            {{ flipped ? 'Open to students of this institution.' : 'One account. One place.' }}
          </p>
        </div>
      </div>
    </section>

    <section
      ref="formEl"
      class="flex min-h-dvh flex-col px-6 pb-9 pt-7 sm:px-9 lg:absolute lg:inset-y-0 lg:left-1/2 lg:min-h-0 lg:w-1/2 lg:overflow-y-auto lg:px-17 lg:pb-10 lg:pt-11"
    >
      <div class="flex items-center justify-between lg:justify-end">
        <RouterLink to="/" class="inline-flex items-center gap-3 lg:hidden" aria-label="StudentHub home">
          <BrandMark :size="28" class="text-[var(--accent)]" />
          <span class="text-[17px] font-semibold tracking-[-0.01em]">StudentHub</span>
        </RouterLink>

        <div class="flex items-center gap-3">
          <ThemeToggle />

          <RouterLink
            :to="alternative.to"
            class="text-[15px] font-medium text-[var(--ink-soft)] underline decoration-[var(--rule)] underline-offset-[3px] transition-colors hover:text-[var(--ink)] hover:decoration-[var(--ink)]"
          >
            {{ alternative.label }}
          </RouterLink>
        </div>
      </div>

      <main id="main-content" class="flex flex-1 items-start justify-center lg:items-center">
        <div ref="formInner" class="w-full max-w-[25rem] py-9 lg:py-0">
          <slot />
        </div>
      </main>

      <footer class="flex items-center justify-between gap-5 text-[15px] text-[var(--ink-faint)] font-medium">
        <span>© {{ year }} StudentHub</span>
        <nav class="flex items-center gap-5" aria-label="Account help">
          <a href="#privacy" class="transition-colors hover:text-[var(--ink)]" @click.prevent="openLegal('privacy')">Privacy</a>
          <a href="#terms" class="transition-colors hover:text-[var(--ink)]" @click.prevent="openLegal('terms')">Terms</a>
        </nav>
      </footer>
    </section>
  </div>
</template>
