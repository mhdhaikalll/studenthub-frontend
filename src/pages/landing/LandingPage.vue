<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { prefersReducedMotion } from '@/composables/useMotion'
import { useCampusClock } from '@/composables/useCampusClock'
import { useAuthStore } from '@/stores/auth'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import BrandMark from '@/components/common/BrandMark.vue'

/**
 * Persuade surface.
 *
 * Structure (ui-ux-pro-max: Hero + Value + Features + CTA, Minimal/Swiss):
 * a split hero with a faithful miniature of the real app, three trust
 * principles, a bento of the six tools drawn in the app's own components,
 * the help path, install, and one closing call to action.
 *
 * It speaks the product's language rather than a marketing one: the same
 * sage neutrals, raised white cards, Inter, one dark primary per view and
 * tabular numerals wherever a number changes. Nothing is drawn behind the
 * content, and every sample record is labelled as a sample.
 */
const auth = useAuthStore()
const route = useRoute()
const expired = computed(() => route.query.expired === '1')
const signedIn = computed(() => auth.isAuthenticated)
const primaryTo = computed(() => (signedIn.value ? '/home?stay=1' : '/register'))
const primaryLabel = computed(() => (signedIn.value ? 'Open StudentHub' : 'Join your campus'))
const year = new Date().getFullYear()
const { time } = useCampusClock()
const clock = computed(() => time.value.slice(0, 5))

/* ── Hero roll ─────────────────────────────────────────────────────────
   Every phrase sits in the same grid cell, so the slot is always as wide as
   the longest one without measuring anything, and the line never reflows. */
const ROLL = ['lecture notes', 'past papers', 'worked answers', 'lab reports'] as const
const rollIndex = ref(0)
const rollPrev = ref(-1)
let rollTimer = 0

function advanceRoll() {
  rollPrev.value = rollIndex.value
  rollIndex.value = (rollIndex.value + 1) % ROLL.length
}

/* ── Trust principles ──────────────────────────────────────────────── */
const PRINCIPLES = [
  {
    icon: 'i-lucide-badge-check',
    title: 'One verified campus',
    body: 'Registration takes your campus email and student ID. An account opens only after the email is verified.',
  },
  {
    icon: 'i-lucide-shield-check',
    title: 'Moderated, not left alone',
    body: 'Reports on threads, files and groups go to student admins, who act on them from dedicated queues.',
  },
  {
    icon: 'i-lucide-scale',
    title: 'Fair by design',
    body: 'Sharing earns points and unlocking costs one, so the library grows as fast as the community contributes.',
  },
] as const

/* ── Sticky bar edge appears once the page moves ───────────────────── */
const scrolled = ref(false)
function onScroll() {
  scrolled.value = window.scrollY > 8
}

/* ── Library demo: nothing downloads until someone shares ──────────── */
interface ShelfItem {
  id: number
  title: string
  course: string
  meta: string
  state: 'empty' | 'uploading' | 'filled'
  unlocked: boolean
  by: string
}
const NAMES = ['Aminah', 'Nadia', 'Farah'] as const
const LABELS = [
  { title: 'Exam notes', course: 'CSC510', meta: 'Algorithms' },
  { title: 'Crib sheet', course: 'MTH311', meta: 'Probability' },
  { title: 'Sample answers', course: 'CSC421', meta: 'Databases' },
] as const

const freshShelf = (): ShelfItem[] =>
  LABELS.map((label, i) => ({
    id: i + 1,
    title: label.title,
    course: label.course,
    meta: label.meta,
    state: 'empty',
    unlocked: false,
    by: 'Not shared yet',
  }))

const shelf = ref<ShelfItem[]>(freshShelf())
const shelfBusy = ref(false)
const balance = ref(3)
const sharedCount = computed(() => shelf.value.filter((s) => s.state === 'filled').length)
const touched = computed(() => sharedCount.value > 0 || balance.value !== 3)

function share(index: number) {
  const item = shelf.value[index]
  if (!item || item.state !== 'empty' || shelfBusy.value) return
  shelfBusy.value = true
  item.state = 'uploading'
  window.setTimeout(() => {
    const target = shelf.value[index]
    if (!target) return
    target.state = 'filled'
    target.by = `Shared by ${NAMES[index % NAMES.length]}`
    balance.value += 2
    shelfBusy.value = false
  }, 620)
}
function unlock(index: number) {
  const item = shelf.value[index]
  if (!item || item.state !== 'filled' || item.unlocked || balance.value <= 0) return
  balance.value -= 1
  item.unlocked = true
}
function resetShelf() {
  shelf.value = freshShelf()
  balance.value = 3
  shelfBusy.value = false
}

/* ── The help path ─────────────────────────────────────────────────── */
const PATH = [
  {
    name: 'Ask',
    icon: 'i-lucide-messages-square',
    text: 'A course question lands in Discuss, tagged and voted on.',
    quote: '“My Dijkstra returns a non-shortest path with negative weights. Why?”',
  },
  {
    name: 'Mentor',
    icon: 'i-lucide-heart-handshake',
    text: 'A vetted senior offers a booked session to go deeper.',
    quote: '“I can walk you through Bellman-Ford before your quiz.”',
  },
  {
    name: 'Group',
    icon: 'i-lucide-users',
    text: 'The worked examples move into the course group.',
    quote: '“Adding the examples here before Thursday’s lab.”',
  },
  {
    name: 'Library',
    icon: 'i-lucide-library',
    text: 'The answer becomes a file the next student can find.',
    quote: 'CSC510 — Shortest paths, worked examples.pdf',
  },
] as const

/* ── Install: offer the real prompt when the browser provides one ─── */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
const installEvent = ref<InstallPromptEvent | null>(null)
const offline = ref(false)

function onInstallAvailable(event: Event) {
  event.preventDefault()
  installEvent.value = event as InstallPromptEvent
}
async function install() {
  const event = installEvent.value
  if (!event) return
  await event.prompt()
  await event.userChoice.catch(() => undefined)
  installEvent.value = null
}

/* ── Scroll reveal ─────────────────────────────────────────────────────
   Content is visible by default. Only when motion is allowed does the page
   opt in to the hidden start state, so nothing is ever stranded invisible. */
const root = ref<HTMLElement | null>(null)
const motionOk = ref(false)
let observer: IntersectionObserver | null = null

onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('beforeinstallprompt', onInstallAvailable)

  if (prefersReducedMotion() || !('IntersectionObserver' in window)) return

  rollTimer = window.setInterval(advanceRoll, 2800)
  motionOk.value = true
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('is-visible')
        observer?.unobserve(entry.target)
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
  )
  root.value?.querySelectorAll('[data-reveal]').forEach((el) => observer?.observe(el))
})

onBeforeUnmount(() => {
  window.clearInterval(rollTimer)
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('beforeinstallprompt', onInstallAvailable)
  observer?.disconnect()
})
</script>

<template>
  <div ref="root" class="sheet" :class="{ 'motion-ok': motionOk }">
    <!-- ── Top bar ─────────────────────────────────────────────────── -->
    <header class="topbar" :class="{ 'is-scrolled': scrolled }">
      <div class="wrap topbar-inner">
        <RouterLink to="/" class="brand" aria-label="StudentHub home">
          <span class="brand-mark" aria-hidden="true">
            <BrandMark :size="20" />
          </span>
          StudentHub
        </RouterLink>

        <nav class="topnav" aria-label="Sections">
          <a href="#features">Features</a>
          <a href="#path">How it works</a>
          <a href="#install">Install</a>
        </nav>

        <div class="topactions">
          <ThemeToggle />
          <RouterLink v-if="!signedIn" to="/login" class="btn btn-ghost topbar-signin">Sign in</RouterLink>
          <RouterLink :to="primaryTo" class="btn btn-primary">
            {{ signedIn ? 'Open app' : 'Join' }}
          </RouterLink>
        </div>
      </div>
    </header>

    <main id="top">
      <!-- ── Hero ──────────────────────────────────────────────────── -->
      <section class="hero" aria-labelledby="hero-title">
        <div class="wrap hero-grid">
          <div class="hero-copy">
            <p v-if="expired" class="notice" role="status">
              <UIcon name="i-lucide-clock-alert" class="size-4 shrink-0" />
              <span>
                Your session ended.
                <RouterLink to="/login">Sign in again</RouterLink>
              </span>
            </p>

            <h1 id="hero-title" class="hero-title">
              <span class="sr-only">Find the lecture notes, past papers and answers your campus already shared.</span>
              <span aria-hidden="true">
                <span class="hero-line">Find the</span>
                <span class="roll">
                  <span
                    v-for="(phrase, i) in ROLL"
                    :key="phrase"
                    class="roll-item"
                    :class="{ 'is-active': i === rollIndex, 'is-prev': i === rollPrev }"
                  >{{ phrase }}</span>
                </span>
                <span class="hero-line hero-line-soft">your campus already shared.</span>
              </span>
            </h1>

            <p class="hero-lede">
              One place for your campus to share study material, talk through hard questions, book
              time with senior mentors and keep group work moving. Every file and every reply comes
              from a verified student.
            </p>

            <div class="hero-actions">
              <RouterLink :to="primaryTo" class="btn btn-primary btn-lg">
                {{ primaryLabel }}
                <UIcon name="i-lucide-arrow-right" class="size-4" />
              </RouterLink>
              <RouterLink to="/login" class="btn btn-secondary btn-lg">
                <UIcon name="i-lucide-library" class="size-4" />
                Browse the library
              </RouterLink>
            </div>

            <ul class="hero-trust">
              <li><UIcon name="i-lucide-badge-check" class="size-4" />Campus email verified</li>
              <li><UIcon name="i-lucide-shield-check" class="size-4" />Moderated by student admins</li>
              <li><UIcon name="i-lucide-smartphone" class="size-4" />Installs as an app</li>
            </ul>
          </div>

          <!-- A faithful miniature of the home brief, with sample content -->
          <figure class="hero-visual">
            <div class="app" role="img" aria-label="Preview of the StudentHub home screen with sample content">
              <div class="app-bar" aria-hidden="true">
                <span class="app-brand">
                  <span class="brand-mark brand-mark-sm"><BrandMark :size="14" /></span>
                  StudentHub
                </span>
                <span class="app-search"><UIcon name="i-lucide-search" class="size-3" />Search notes, threads, mentors</span>
                <span class="app-points tnum">12 pts</span>
                <span class="app-avatar">AM</span>
              </div>
              <div class="app-body" aria-hidden="true">
                <div class="app-rail">
                  <span class="rail-dot is-on"><UIcon name="i-lucide-house" class="size-3.5" /></span>
                  <span class="rail-dot"><UIcon name="i-lucide-messages-square" class="size-3.5" /></span>
                  <span class="rail-dot"><UIcon name="i-lucide-library" class="size-3.5" /></span>
                  <span class="rail-dot"><UIcon name="i-lucide-heart-handshake" class="size-3.5" /></span>
                  <span class="rail-dot"><UIcon name="i-lucide-users" class="size-3.5" /></span>
                  <span class="rail-dot"><UIcon name="i-lucide-calendar-check" class="size-3.5" /></span>
                </div>
                <div class="app-main">
                  <p class="app-meta tnum">Tuesday · {{ clock }} campus time</p>
                  <p class="app-sentence">Database quiz on Thursday. Two threads are waiting on you.</p>
                  <div class="app-chips">
                    <span class="chip chip-accent">#databases</span>
                    <span class="chip">#algorithms</span>
                    <span class="chip">#probability</span>
                  </div>
                  <div class="app-readings">
                    <div class="reading"><span class="reading-num tnum">4</span><span class="reading-label">Open tasks</span></div>
                    <div class="reading"><span class="reading-num tnum">1</span><span class="reading-label">Mentoring</span></div>
                    <div class="reading"><span class="reading-num tnum">12</span><span class="reading-label">Points</span></div>
                  </div>
                  <div class="app-pick">
                    <span class="pick-plate"><UIcon name="i-lucide-file-text" class="size-4" /></span>
                    <span class="pick-body">
                      <span class="pick-title">CSC421 — Sample answers</span>
                      <span class="pick-reason">Matches your #databases interest</span>
                    </span>
                    <span class="pick-size tnum">1.2 MB</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="float float-toast" aria-hidden="true">
              <span class="float-avatar">FA</span>
              <span class="float-body">
                <span class="float-title">Farah accepted your request</span>
                <span class="float-sub tnum">Session · Thu 14:00</span>
              </span>
            </div>
            <div class="float float-points" aria-hidden="true">
              <UIcon name="i-lucide-upload" class="size-3.5" />
              <span class="tnum">+2 for sharing</span>
            </div>

            <figcaption class="hero-caption">Illustration with sample content</figcaption>
          </figure>
        </div>
      </section>

      <!-- ── Principles ────────────────────────────────────────────── -->
      <section class="principles" aria-label="What makes it safe">
        <div class="wrap principles-grid">
          <article
            v-for="(p, i) in PRINCIPLES"
            :key="p.title"
            class="principle"
            data-reveal
            :style="{ '--d': `${i * 70}ms` }"
          >
            <span class="icon-chip"><UIcon :name="p.icon" class="size-4" /></span>
            <h2 class="principle-title">{{ p.title }}</h2>
            <p class="principle-body">{{ p.body }}</p>
          </article>
        </div>
      </section>

      <!-- ── Features bento ────────────────────────────────────────── -->
      <section id="features" class="section" aria-labelledby="features-title">
        <div class="wrap">
          <header class="section-head" data-reveal>
            <h2 id="features-title" class="section-title">Two pillars, six tools, one account.</h2>
            <p class="section-lede">
              Academic resource sharing and peer collaboration, built as one product. Each tile
              below is drawn with the same pieces you will use inside.
            </p>
          </header>

          <div class="bento">
            <!-- Library: interactive -->
            <article class="tile tile-library" data-reveal>
              <header class="tile-head">
                <span class="icon-chip"><UIcon name="i-lucide-library" class="size-4" /></span>
                <div>
                  <h3 class="tile-title">Library</h3>
                  <p class="tile-body">Notes, past papers and lab reports, uploaded by students of this campus.</p>
                </div>
              </header>

              <div class="well shelf">
                <div class="shelf-head">
                  <span class="shelf-name">Try it: the real rules</span>
                  <span class="shelf-stats tnum">
                    {{ sharedCount }}/3 shared
                    <span class="shelf-balance">{{ balance }} pts</span>
                  </span>
                </div>
                <ol class="shelf-rows">
                  <li
                    v-for="(item, index) in shelf"
                    :key="item.id"
                    :class="['shelf-row', `is-${item.state}`, { 'is-unlocked': item.unlocked }]"
                  >
                    <span class="shelf-plate">
                      <UIcon
                        :name="item.state === 'empty' ? 'i-lucide-file-plus' : item.state === 'uploading' ? 'i-lucide-loader-circle' : 'i-lucide-file-text'"
                        :class="['size-4', { 'animate-spin': item.state === 'uploading' }]"
                      />
                    </span>
                    <span class="shelf-body">
                      <span class="shelf-title">{{ item.course }} — {{ item.title }}</span>
                      <span class="shelf-by">{{ item.state === 'uploading' ? 'Uploading…' : item.by }} · {{ item.meta }}</span>
                    </span>
                    <button
                      v-if="item.state !== 'filled'"
                      type="button"
                      class="btn btn-sm btn-primary"
                      :disabled="shelfBusy"
                      @click="share(index)"
                    >
                      Share <span class="tnum">+2</span>
                    </button>
                    <button
                      v-else-if="!item.unlocked"
                      type="button"
                      class="btn btn-sm btn-secondary"
                      :disabled="balance <= 0"
                      @click="unlock(index)"
                    >
                      Unlock <span class="tnum">−1</span>
                    </button>
                    <span v-else class="state-chip">
                      <UIcon name="i-lucide-check" class="size-3.5" />
                      Unlocked
                    </span>
                  </li>
                </ol>
                <div class="shelf-foot">
                  <span>Sample shelf, not real student files.</span>
                  <button v-if="touched" type="button" class="link-btn" @click="resetShelf">Reset</button>
                </div>
              </div>
            </article>

            <!-- Points rules -->
            <article class="tile tile-points" data-reveal :style="{ '--d': '70ms' }">
              <header class="tile-head">
                <span class="icon-chip"><UIcon name="i-lucide-coins" class="size-4" /></span>
                <div>
                  <h3 class="tile-title">Points that reward sharing</h3>
                  <p class="tile-body">The rules are shown before every action.</p>
                </div>
              </header>
              <dl class="rules">
                <div class="rule">
                  <dt><span class="rule-key tnum">3</span>Starting points</dt>
                  <dd>Every new student can unlock from day one.</dd>
                </div>
                <div class="rule">
                  <dt><span class="rule-key rule-up tnum">+2</span>Share a resource</dt>
                  <dd>Paid to the student who added something new.</dd>
                </div>
                <div class="rule">
                  <dt><span class="rule-key rule-down tnum">−1</span>Unlock a file</dt>
                  <dd>Paid to the student who uploaded it.</dd>
                </div>
                <div class="rule">
                  <dt><span class="rule-key tnum">0</span>Your own uploads</dt>
                  <dd>Always free to download.</dd>
                </div>
              </dl>
            </article>

            <!-- Discuss -->
            <article class="tile" data-reveal>
              <header class="tile-head">
                <span class="icon-chip"><UIcon name="i-lucide-messages-square" class="size-4" /></span>
                <div>
                  <h3 class="tile-title">Discuss</h3>
                  <p class="tile-body">Course-tagged questions where the useful answer rises.</p>
                </div>
              </header>
              <div class="well mini-thread" aria-hidden="true">
                <span class="vote">
                  <UIcon name="i-lucide-chevron-up" class="size-4" />
                  <span class="tnum">14</span>
                </span>
                <span class="thread-body">
                  <span class="thread-title">Why does Dijkstra fail with negative weights?</span>
                  <span class="app-chips">
                    <span class="chip">#algorithms</span>
                    <span class="chip">#graphs</span>
                  </span>
                  <span class="thread-meta tnum"><UIcon name="i-lucide-message-circle" class="size-3.5" />3 answers · 2h</span>
                </span>
              </div>
            </article>

            <!-- Mentors -->
            <article class="tile" data-reveal :style="{ '--d': '70ms' }">
              <header class="tile-head">
                <span class="icon-chip"><UIcon name="i-lucide-heart-handshake" class="size-4" /></span>
                <div>
                  <h3 class="tile-title">Mentors</h3>
                  <p class="tile-body">Vetted seniors, booked sessions, reviews after.</p>
                </div>
              </header>
              <div class="well mini-mentor" aria-hidden="true">
                <span class="mentor-top">
                  <span class="float-avatar">FA</span>
                  <span class="mentor-id">
                    <span class="thread-title">Farah</span>
                    <span class="thread-meta">Year 4 · Databases</span>
                  </span>
                  <span class="state-chip"><UIcon name="i-lucide-badge-check" class="size-3.5" />Vetted</span>
                </span>
                <span class="slots tnum">
                  <span class="slot">Tue 14:00</span>
                  <span class="slot is-on">Thu 10:00</span>
                  <span class="slot">Fri 16:30</span>
                </span>
              </div>
            </article>

            <!-- Groups -->
            <article class="tile" data-reveal :style="{ '--d': '140ms' }">
              <header class="tile-head">
                <span class="icon-chip"><UIcon name="i-lucide-users" class="size-4" /></span>
                <div>
                  <h3 class="tile-title">Groups</h3>
                  <p class="tile-body">Live course rooms that outlive the thread.</p>
                </div>
              </header>
              <div class="well mini-chat" aria-hidden="true">
                <span class="msg">
                  <span class="msg-head"><span class="msg-name">Nadia</span><span class="msg-time tnum">09:41</span></span>
                  <span class="msg-text">Anyone on problem 4 yet?</span>
                </span>
                <span class="msg is-self">
                  <span class="msg-head"><span class="msg-name">You</span><span class="msg-time tnum">09:43</span></span>
                  <span class="msg-text">Yes, pinned the worked example.</span>
                </span>
              </div>
            </article>

            <!-- Planner -->
            <article class="tile tile-planner" data-reveal>
              <header class="tile-head">
                <span class="icon-chip"><UIcon name="i-lucide-calendar-check" class="size-4" /></span>
                <div>
                  <h3 class="tile-title">Planner</h3>
                  <p class="tile-body">Deadlines, tasks and mentoring sessions on one timeline, always in campus time.</p>
                </div>
              </header>
              <ol class="well agenda" aria-hidden="true">
                <li class="agenda-row">
                  <span class="agenda-day tnum">Wed 03</span>
                  <span class="agenda-title">CSC510 assignment 2</span>
                  <span class="status status-warn">Due 23:59</span>
                </li>
                <li class="agenda-row">
                  <span class="agenda-day tnum">Thu 04</span>
                  <span class="agenda-title">Database review with Farah</span>
                  <span class="status status-ok">14:00</span>
                </li>
                <li class="agenda-row">
                  <span class="agenda-day tnum">Fri 05</span>
                  <span class="agenda-title">MTH311 quiz revision</span>
                  <span class="status">Task</span>
                </li>
              </ol>
            </article>

            <!-- Safety -->
            <article class="tile" data-reveal :style="{ '--d': '70ms' }">
              <header class="tile-head">
                <span class="icon-chip"><UIcon name="i-lucide-flag" class="size-4" /></span>
                <div>
                  <h3 class="tile-title">Report anything</h3>
                  <p class="tile-body">One report dialog for threads, files, groups and mentoring.</p>
                </div>
              </header>
              <div class="well mini-report" aria-hidden="true">
                <span class="report-q">Why are you reporting this?</span>
                <span class="report-opt">Spam or advertising</span>
                <span class="report-opt is-on"><span class="radio" />Harassment</span>
                <span class="report-opt">Off-topic</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      <!-- ── The help path ─────────────────────────────────────────── -->
      <section id="path" class="section section-sunk" aria-labelledby="path-title">
        <div class="wrap">
          <header class="section-head" data-reveal>
            <h2 id="path-title" class="section-title">One student’s question becomes the next student’s shortcut.</h2>
            <p class="section-lede">
              Question, mentor, group and library are one continuous path, so understanding never
              gets lost between apps.
            </p>
          </header>

          <ol class="path">
            <li
              v-for="(step, i) in PATH"
              :key="step.name"
              class="step"
              data-reveal
              :style="{ '--d': `${i * 90}ms` }"
            >
              <span class="step-top">
                <span class="step-num tnum">{{ String(i + 1).padStart(2, '0') }}</span>
                <span class="step-line" aria-hidden="true" />
              </span>
              <span class="step-card">
                <span class="step-name">
                  <UIcon :name="step.icon" class="size-4" />
                  {{ step.name }}
                </span>
                <span class="step-text">{{ step.text }}</span>
                <span class="step-quote">{{ step.quote }}</span>
              </span>
            </li>
          </ol>
        </div>
      </section>

      <!-- ── Install ──────────────────────────────────────────────── -->
      <section id="install" class="section" aria-labelledby="install-title">
        <div class="wrap install-grid">
          <div class="install-copy" data-reveal>
            <h2 id="install-title" class="section-title">Install it once. Keep it on your phone.</h2>
            <p class="section-lede">
              StudentHub opens full-screen with its own icon and keeps loading through weak or dead
              wifi — the basement lab, the bus, the hall with no signal.
            </p>

            <button v-if="installEvent" type="button" class="btn btn-primary btn-lg install-btn" @click="install">
              <UIcon name="i-lucide-download" class="size-4" />
              Install StudentHub
            </button>

            <ul class="install-steps">
              <li class="install-step">
                <span class="icon-chip"><UIcon name="i-lucide-chrome" class="size-4" /></span>
                <span>
                  <span class="install-step-title">Chrome and Edge</span>
                  <span class="install-step-body">Open the menu, then choose Install StudentHub.</span>
                </span>
              </li>
              <li class="install-step">
                <span class="icon-chip"><UIcon name="i-lucide-share" class="size-4" /></span>
                <span>
                  <span class="install-step-title">Safari on iPhone</span>
                  <span class="install-step-body">Tap Share, then Add to Home Screen.</span>
                </span>
              </li>
            </ul>
          </div>

          <div class="device-wrap" data-reveal :style="{ '--d': '90ms' }">
            <div class="device" :class="{ 'is-offline': offline }">
              <div class="device-bar">
                <span class="app-brand">
                  <span class="brand-mark brand-mark-sm"><BrandMark :size="14" /></span>
                  StudentHub
                </span>
                <span class="device-signal" role="status">
                  <UIcon :name="offline ? 'i-lucide-wifi-off' : 'i-lucide-wifi'" class="size-3.5" />
                  {{ offline ? 'Offline' : 'Online' }}
                </span>
              </div>
              <div class="device-screen">
                <Transition name="swap" mode="out-in">
                  <div v-if="!offline" key="on" class="device-copy">
                    <p class="device-headline">A senior shared the notes your course needed.</p>
                    <p class="device-text">The group is on problem 4.</p>
                  </div>
                  <div v-else key="off" class="device-copy">
                    <p class="device-headline">You’re offline. The app shell is cached.</p>
                    <p class="device-text">Saved files and your planner still open.</p>
                  </div>
                </Transition>
                <ul class="device-rows">
                  <li><UIcon name="i-lucide-library" class="size-4" />CSC510 past papers</li>
                  <li><UIcon name="i-lucide-heart-handshake" class="size-4" />Database review with Farah</li>
                  <li><UIcon name="i-lucide-users" class="size-4" />Robotics group<span class="count tnum">3</span></li>
                </ul>
              </div>
              <button type="button" class="btn btn-secondary device-toggle" :aria-pressed="offline" @click="offline = !offline">
                <UIcon :name="offline ? 'i-lucide-wifi' : 'i-lucide-wifi-off'" class="size-4" />
                {{ offline ? 'Reconnect' : 'Try going offline' }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- ── Close ────────────────────────────────────────────────── -->
      <section class="close" aria-labelledby="close-title">
        <div class="wrap">
          <div class="close-panel" data-reveal>
            <h2 id="close-title" class="close-title">
              Share what you already have.
              <span class="close-soft">Find what you still need.</span>
            </h2>
            <p class="close-text">Free for every student on campus. Discussions and the library read without an account.</p>
            <div class="close-actions">
              <RouterLink :to="primaryTo" class="btn btn-lg btn-invert">
                {{ primaryLabel }}
                <UIcon name="i-lucide-arrow-right" class="size-4" />
              </RouterLink>
              <RouterLink v-if="!signedIn" to="/login" class="close-link">I already have an account</RouterLink>
            </div>
          </div>
        </div>
      </section>
    </main>

    <footer class="footer">
      <div class="wrap footer-inner">
        <div class="footer-brand">
          <span class="brand">
            <span class="brand-mark" aria-hidden="true"><BrandMark :size="20" /></span>
            StudentHub
          </span>
          <p class="footer-text">Built by students, for students.</p>
        </div>
        <nav class="footer-links" aria-label="Footer">
          <RouterLink to="/discussions">Discussions</RouterLink>
          <RouterLink to="/resources">Library</RouterLink>
          <RouterLink to="/mentors">Mentors</RouterLink>
          <RouterLink v-if="!signedIn" to="/login">Sign in</RouterLink>
        </nav>
        <span class="footer-year tnum">© {{ year }}</span>
      </div>
    </footer>
  </div>
</template>

<style scoped>
/* ============================================================
   The product's own language, at landing scale: sage neutrals,
   raised white cards on a quiet ground, one dark primary, Inter,
   tabular numerals. No gradients, glass or glow.
   ============================================================ */

.sheet {
  --hair: color-mix(in oklab, var(--ink-12) 10%, transparent);
  --ease: var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1));
  color: var(--ink);
  background: var(--canvas);
  min-height: 100dvh;
  overflow-x: clip;
  font-size: 16px;
  line-height: 1.6;
}

.wrap { width: min(1200px, calc(100% - 48px)); margin-inline: auto; }

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* ---------- Buttons ---------- */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 38px;
  padding: 0 16px;
  border-radius: var(--radius-control);
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--dur-hover) ease, color var(--dur-hover) ease, transform 150ms var(--ease);
}
.btn:active:not(:disabled) { transform: scale(0.97); }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-lg { height: 46px; padding: 0 22px; font-size: 16px; }
.btn-sm { height: 32px; padding: 0 12px; font-size: 14px; gap: 6px; }
.btn-primary { background: var(--primary-bg); color: var(--primary-fg); box-shadow: var(--shadow-primary); }
.btn-primary:hover:not(:disabled) { background: var(--primary-hover); }
.btn-secondary { background: var(--surface-top); color: var(--ink); box-shadow: var(--shadow-button); }
.btn-secondary:hover:not(:disabled) { background: var(--ink-2); }
.btn-ghost { color: var(--ink-11); }
.btn-ghost:hover { color: var(--ink); background: var(--ink-3); }
.btn-invert { background: var(--rail-ink); color: var(--rail); }
.btn-invert:hover { background: #ffffff; }

.link-btn { color: var(--ink-11); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.link-btn:hover { color: var(--ink); }

/* ---------- Shared bits ---------- */
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--ink);
}
.brand-mark {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-control);
  background: var(--primary-bg);
  /* Rail ink on the deep tile: the installed app icon, in miniature. */
  color: #e9f0da;
  flex-shrink: 0;
}
.dark .brand-mark { color: var(--accent-deep); background: var(--accent-wash); }
.brand-mark-sm { width: 20px; height: 20px; border-radius: 5px; }

.icon-chip {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: var(--radius-container);
  background: var(--accent-wash);
  color: var(--accent-ink);
}

.chip {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--ink-3);
  color: var(--ink-11);
  font-size: 12px;
  white-space: nowrap;
}
.chip-accent { background: var(--accent-wash); color: var(--accent-ink); }

.state-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--accent-wash);
  color: var(--accent-ink);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}

.tnum { font-variant-numeric: tabular-nums; }

/* ---------- Top bar ---------- */
.topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--canvas);
  border-bottom: 1px solid transparent;
  transition: border-color 200ms ease;
}
.topbar.is-scrolled { border-bottom-color: var(--hair); }
.topbar-inner { display: flex; align-items: center; justify-content: space-between; gap: 24px; height: 64px; }
.topnav { display: flex; gap: 4px; }
.topnav a {
  padding: 8px 12px;
  border-radius: var(--radius-control);
  font-size: 15px;
  color: var(--ink-11);
  transition: color var(--dur-hover) ease, background-color var(--dur-hover) ease;
}
.topnav a:hover { color: var(--ink); background: var(--ink-3); }
.topactions { display: flex; align-items: center; gap: 8px; }

/* ---------- Hero ---------- */
.hero { padding: 72px 0 96px; }
.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  gap: 64px;
  align-items: center;
}

.notice {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 28px;
  padding: 8px 14px;
  border-radius: var(--radius-control);
  background: var(--warn-wash);
  color: var(--warn-ink);
  font-size: 15px;
}
.notice a { font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }

.hero-title {
  font-family: var(--font-display);
  font-size: clamp(2.5rem, 5vw, 4.1rem);
  font-weight: 600;
  line-height: 1.04;
  letter-spacing: -0.035em;
}
.hero-line { display: block; }
.hero-line-soft { color: var(--ink-10); }

/* The roll: all phrases share one grid cell, so the slot is always as wide as
   the longest phrase and the headline never reflows. */
.roll {
  display: grid;
  width: fit-content;
  overflow: hidden;
  padding-bottom: 0.08em;
  color: var(--accent-ink);
}
.roll-item {
  grid-area: 1 / 1;
  justify-self: start;
  white-space: nowrap;
  opacity: 0;
  transform: translateY(100%);
  transition: transform 460ms var(--ease), opacity 300ms ease;
  background-image: linear-gradient(var(--accent), var(--accent));
  background-repeat: no-repeat;
  background-size: 100% 3px;
  background-position: 0 92%;
}
.roll-item.is-active { opacity: 1; transform: none; }
.roll-item.is-prev { transform: translateY(-100%); }

.hero-lede { margin-top: 28px; max-width: 48ch; font-size: 18px; line-height: 1.65; color: var(--ink-11); }
.hero-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 36px; }
.hero-trust {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 24px;
  margin-top: 32px;
  list-style: none;
  font-size: 14px;
  color: var(--ink-11);
}
.hero-trust li { display: inline-flex; align-items: center; gap: 8px; }
.hero-trust svg { color: var(--accent-ink); }

/* Hero visual: a miniature of the app */
.hero-visual { position: relative; margin: 0; padding: 28px 0 40px; }
.app {
  border-radius: var(--radius-feature);
  background: var(--surface-top);
  box-shadow: var(--shadow-modal), 0 24px 48px -24px rgb(var(--shadow-ink, 0 0 0) / 0.18);
  overflow: hidden;
}
.app-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 48px;
  padding: 0 14px;
  border-bottom: 1px solid var(--hair);
  font-size: 13px;
}
.app-brand { display: inline-flex; align-items: center; gap: 8px; font-family: var(--font-display); font-weight: 600; color: var(--ink); }
.app-search {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--radius-control);
  background: var(--ink-3);
  color: var(--ink-10);
  font-size: 12px;
  overflow: hidden;
  white-space: nowrap;
}
.app-points {
  height: 24px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  background: var(--accent-wash);
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 600;
}
.app-avatar, .float-avatar {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--ink-4);
  color: var(--ink-11);
  font-size: 11px;
  font-weight: 600;
}
.app-body { display: grid; grid-template-columns: 52px minmax(0, 1fr); min-height: 340px; }
.app-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 14px 0;
  background: var(--rail);
}
.rail-dot {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-control);
  color: var(--rail-dim);
}
.rail-dot.is-on { background: color-mix(in oklab, var(--rail-ink) 12%, transparent); color: #b9e05e; }
.app-main { display: flex; flex-direction: column; gap: 14px; padding: 22px 22px 20px; min-width: 0; }
.app-meta { font-size: 12px; color: var(--ink-10); }
.app-sentence {
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--ink);
  max-width: 22ch;
}
.app-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.app-readings { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.reading {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--radius-container);
  background: var(--ink-2);
  box-shadow: inset 0 0 0 1px var(--hair);
}
.reading-num { font-family: var(--font-display); font-size: 22px; font-weight: 600; line-height: 1.1; color: var(--ink); }
.reading-label { font-size: 12px; color: var(--ink-10); }
.app-pick {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: auto;
  padding: 12px;
  border-radius: var(--radius-container);
  box-shadow: var(--shadow-card);
  background: var(--surface-top);
}
.pick-plate, .shelf-plate {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: var(--radius-control);
  background: var(--ink-3);
  color: var(--ink-11);
}
.pick-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.pick-title { font-size: 14px; font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pick-reason { font-size: 12px; color: var(--accent-ink); }
.pick-size { font-size: 12px; color: var(--ink-10); }

.float {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: var(--radius-container);
  background: var(--surface-top);
  box-shadow: var(--shadow-menu);
  font-size: 13px;
}
.float-toast { left: -28px; bottom: 8px; padding: 10px 14px 10px 10px; }
.float-toast .float-avatar { background: var(--accent-wash); color: var(--accent-ink); }
.float-body { display: flex; flex-direction: column; }
.float-title { font-weight: 600; color: var(--ink); white-space: nowrap; }
.float-sub { font-size: 12px; color: var(--ink-10); }
.float-points {
  right: -14px;
  top: 6px;
  height: 34px;
  padding: 0 12px;
  gap: 6px;
  color: var(--accent-ink);
  font-weight: 600;
}
.hero-caption { position: absolute; right: 0; bottom: 8px; font-size: 12px; color: var(--ink-10); }

/* gentle idle float on the two satellites */
@media (prefers-reduced-motion: no-preference) {
  .float-toast { animation: bob 6s ease-in-out infinite; }
  .float-points { animation: bob 6s ease-in-out -3s infinite; }
}
@keyframes bob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}

/* ---------- Principles ---------- */
.principles { padding-bottom: 32px; }
.principles-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 40px;
  padding-top: 40px;
  border-top: 1px solid var(--hair);
}
.principle { display: flex; flex-direction: column; gap: 12px; }
.principle-title { margin-top: 4px; font-size: 18px; font-weight: 600; letter-spacing: -0.015em; }
.principle-body { font-size: 15px; line-height: 1.6; color: var(--ink-11); max-width: 38ch; }

/* ---------- Sections ---------- */
.section { padding: 112px 0; }
.section-sunk { background: var(--ink-3); }
.dark .section-sunk { background: var(--root-ink-1); }
.section-head { max-width: 680px; }
.section-title {
  font-family: var(--font-display);
  font-size: clamp(2rem, 3.6vw, 2.9rem);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.03em;
  text-wrap: balance;
}
.section-lede { margin-top: 18px; max-width: 56ch; font-size: 18px; line-height: 1.65; color: var(--ink-11); }

/* ---------- Bento ---------- */
.bento {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  margin-top: 56px;
}
.tile {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 24px;
  border-radius: var(--radius-feature);
  background: var(--surface-top);
  box-shadow: var(--shadow-card);
  min-width: 0;
}
.tile-library, .tile-planner { grid-column: span 2; }
.tile-head { display: flex; gap: 14px; align-items: flex-start; }
.tile-title { font-size: 18px; font-weight: 600; letter-spacing: -0.015em; line-height: 1.3; }
.tile-body { margin-top: 4px; font-size: 15px; line-height: 1.55; color: var(--ink-11); }

.well {
  margin-top: auto;
  border-radius: var(--radius-container);
  background: var(--canvas);
  box-shadow: inset 0 0 0 1px var(--hair);
}

/* Library shelf */
.shelf-head, .shelf-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  font-size: 13px;
  color: var(--ink-10);
}
.shelf-head { border-bottom: 1px solid var(--hair); }
.shelf-foot { border-top: 1px solid var(--hair); }
.shelf-name { font-weight: 600; color: var(--ink-11); }
.shelf-balance {
  margin-left: 10px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-wash);
  color: var(--accent-ink);
  font-weight: 600;
}
.shelf-rows { list-style: none; padding: 6px; }
.shelf-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px;
  border-radius: var(--radius-control);
  transition: background-color 200ms ease;
}
.shelf-row + .shelf-row { margin-top: 2px; }
.shelf-row.is-filled .shelf-plate { background: var(--accent-wash); color: var(--accent-ink); }
.shelf-row.is-unlocked { background: color-mix(in oklab, var(--accent-wash) 55%, transparent); }
.shelf-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.shelf-title { font-size: 15px; font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.is-empty .shelf-title { color: var(--ink-11); }
.shelf-by { font-size: 13px; color: var(--ink-10); }
.is-filled .shelf-by { color: var(--accent-ink); }

/* Points rules */
.rules { display: flex; flex-direction: column; margin-top: auto; }
.rule { padding: 12px 0; border-top: 1px solid var(--hair); }
.rule dt { display: flex; align-items: center; gap: 12px; font-size: 15px; font-weight: 600; }
.rule dd { margin-top: 2px; padding-left: 52px; font-size: 14px; color: var(--ink-11); }
.rule-key {
  display: grid;
  place-items: center;
  width: 40px;
  height: 26px;
  border-radius: 999px;
  background: var(--ink-3);
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}
.rule-up { background: var(--accent-wash); color: var(--accent-ink); }
.rule-down { background: var(--warn-wash); color: var(--warn-ink); }

/* Mini thread */
.mini-thread { display: flex; gap: 14px; padding: 16px; }
.vote {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 36px;
  padding: 6px 0;
  border-radius: var(--radius-control);
  background: var(--accent-wash);
  color: var(--accent-ink);
  font-size: 14px;
  font-weight: 600;
}
.thread-body { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.thread-title { font-size: 15px; font-weight: 600; line-height: 1.35; color: var(--ink); }
.thread-meta { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--ink-10); }

/* Mini mentor */
.mini-mentor { display: flex; flex-direction: column; gap: 14px; padding: 16px; }
.mentor-top { display: flex; align-items: center; gap: 10px; }
.mentor-top .float-avatar { width: 36px; height: 36px; font-size: 12px; background: var(--accent-wash); color: var(--accent-ink); }
.mentor-id { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.slots { display: flex; flex-wrap: wrap; gap: 6px; }
.slot {
  height: 28px;
  display: inline-flex;
  align-items: center;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--surface-top);
  box-shadow: var(--shadow-button);
  font-size: 13px;
  color: var(--ink-11);
}
.slot.is-on { background: var(--primary-bg); color: var(--primary-fg); box-shadow: none; }

/* Mini chat */
.mini-chat { display: flex; flex-direction: column; gap: 12px; padding: 16px; }
.msg { display: flex; flex-direction: column; gap: 2px; padding-left: 12px; border-left: 2px solid var(--ink-6); }
.msg.is-self { border-left-color: var(--accent); }
.msg-head { display: flex; align-items: baseline; gap: 8px; }
.msg-name { font-size: 13px; font-weight: 600; color: var(--ink); }
.msg-time { font-size: 12px; color: var(--ink-10); }
.msg-text { font-size: 14px; color: var(--ink-11); }

/* Agenda */
.agenda { list-style: none; padding: 6px; }
.agenda-row {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  padding: 12px 10px;
}
.agenda-row + .agenda-row { border-top: 1px solid var(--hair); }
.agenda-day { font-size: 13px; font-weight: 600; color: var(--ink-10); }
.agenda-title { font-size: 15px; font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.status {
  height: 24px;
  display: inline-flex;
  align-items: center;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--ink-3);
  color: var(--ink-11);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.status-warn { background: var(--warn-wash); color: var(--warn-ink); }
.status-ok { background: var(--accent-wash); color: var(--accent-ink); }

/* Mini report */
.mini-report { display: flex; flex-direction: column; gap: 6px; padding: 16px; }
.report-q { margin-bottom: 4px; font-size: 14px; font-weight: 600; color: var(--ink); }
.report-opt {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px;
  border-radius: var(--radius-control);
  font-size: 14px;
  color: var(--ink-11);
}
.report-opt.is-on { background: var(--surface-top); box-shadow: var(--shadow-button); color: var(--ink); }
.radio { width: 12px; height: 12px; border-radius: 999px; border: 3.5px solid var(--primary-bg); }

/* ---------- Path ---------- */
.path {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 20px;
  margin-top: 56px;
  list-style: none;
}
.step { display: flex; flex-direction: column; gap: 16px; }
.step-top { display: flex; align-items: center; gap: 12px; }
.step-num {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--primary-bg);
  color: var(--primary-fg);
  font-size: 13px;
  font-weight: 600;
}
.step:last-child .step-num { background: var(--accent); color: var(--on-accent); }
.step-line { flex: 1; height: 1px; background: var(--ink-7); transform-origin: left center; }
.step:last-child .step-line { display: none; }
.step-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  padding: 20px;
  border-radius: var(--radius-feature);
  background: var(--surface-top);
  box-shadow: var(--shadow-card);
}
.step-name { display: inline-flex; align-items: center; gap: 8px; font-size: 17px; font-weight: 600; color: var(--ink); }
.step-name svg { color: var(--accent-ink); }
.step-text { font-size: 15px; line-height: 1.55; color: var(--ink-11); }
.step-quote {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--hair);
  font-size: 14px;
  line-height: 1.5;
  color: var(--ink-10);
}

/* ---------- Install ---------- */
.install-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.8fr);
  gap: 80px;
  align-items: center;
}
.install-btn { margin-top: 32px; }
.install-steps { display: flex; flex-direction: column; gap: 12px; margin-top: 32px; list-style: none; max-width: 460px; }
.install-step {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-radius: var(--radius-container);
  background: var(--surface-top);
  box-shadow: var(--shadow-card);
}
.install-step-title { display: block; font-size: 15px; font-weight: 600; color: var(--ink); }
.install-step-body { display: block; font-size: 14px; color: var(--ink-11); }

.device-wrap { display: flex; justify-content: center; }
.device {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: 340px;
  padding: 18px;
  border-radius: 24px;
  background: var(--surface-top);
  box-shadow: var(--shadow-modal), 0 0 0 8px var(--ink-3);
  transition: box-shadow 300ms ease;
}
.device.is-offline { box-shadow: var(--shadow-modal), 0 0 0 8px var(--warn-wash); }
.device-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--hair);
  font-size: 13px;
}
.device-signal {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--accent-wash);
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 600;
}
.is-offline .device-signal { background: var(--warn-wash); color: var(--warn-ink); }
.device-screen { display: flex; flex-direction: column; gap: 20px; min-height: 240px; }
.device-copy { display: flex; flex-direction: column; gap: 6px; }
.device-headline {
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.02em;
}
.device-text { font-size: 15px; color: var(--ink-11); }
.device-rows { display: flex; flex-direction: column; gap: 6px; margin-top: auto; list-style: none; }
.device-rows li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  background: var(--ink-2);
  font-size: 14px;
  color: var(--ink);
}
.device-rows svg { color: var(--accent-ink); }
.count {
  margin-left: auto;
  min-width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--primary-bg);
  color: var(--primary-fg);
  font-size: 11px;
  font-weight: 600;
}
.device-toggle { width: 100%; }

.swap-enter-active, .swap-leave-active { transition: opacity 200ms ease, transform 200ms var(--ease); }
.swap-enter-from { opacity: 0; transform: translateY(6px); }
.swap-leave-to { opacity: 0; transform: translateY(-4px); }

/* ---------- Close ---------- */
.close { padding: 24px 0 112px; }
.close-panel {
  padding: 72px 64px;
  border-radius: var(--radius-feature);
  background: var(--rail);
  color: var(--rail-ink);
}
.close-title {
  font-family: var(--font-display);
  font-size: clamp(2.1rem, 4.6vw, 3.6rem);
  font-weight: 600;
  line-height: 1.04;
  letter-spacing: -0.035em;
  max-width: 18ch;
  text-wrap: balance;
}
.close-soft { display: block; color: #b9e05e; }
.close-text { margin-top: 20px; max-width: 48ch; font-size: 17px; color: var(--rail-dim); }
.close-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 24px; margin-top: 36px; }
.close-link {
  font-size: 15px;
  font-weight: 600;
  color: var(--rail-ink);
  text-decoration: underline;
  text-decoration-color: color-mix(in oklab, var(--rail-ink) 40%, transparent);
  text-underline-offset: 4px;
  transition: text-decoration-color var(--dur-hover) ease;
}
.close-link:hover { text-decoration-color: var(--rail-ink); }
.close-panel :focus-visible { outline-color: var(--rail-ink); }

/* ---------- Footer ---------- */
.footer { border-top: 1px solid var(--hair); }
.footer-inner { display: flex; align-items: center; gap: 32px; flex-wrap: wrap; padding: 32px 0 40px; }
.footer-brand { display: flex; align-items: center; gap: 20px; flex: 1; min-width: 240px; flex-wrap: wrap; }
.footer-text { font-size: 14px; color: var(--ink-11); }
.footer-links { display: flex; flex-wrap: wrap; gap: 4px 20px; font-size: 14px; }
.footer-links a { color: var(--ink-11); transition: color var(--dur-hover) ease; }
.footer-links a:hover { color: var(--ink); }
.footer-year { font-size: 14px; color: var(--ink-10); }

/* ---------- Reveal (opt-in only when motion is allowed) ---------- */
.motion-ok [data-reveal] {
  opacity: 0;
  transform: translateY(16px);
  transition:
    opacity 560ms var(--ease) var(--d, 0ms),
    transform 560ms var(--ease) var(--d, 0ms);
}
.motion-ok [data-reveal].is-visible { opacity: 1; transform: none; }
.motion-ok .step .step-line { transform: scaleX(0); transition: transform 900ms var(--ease) calc(var(--d, 0ms) + 200ms); }
.motion-ok .step.is-visible .step-line { transform: scaleX(1); }

/* ---------- Responsive ---------- */
@media (max-width: 1100px) {
  .float-toast { left: 0; }
  .float-points { right: 0; }
}

@media (max-width: 1024px) {
  .topnav { display: none; }
  .hero { padding: 48px 0 72px; }
  .hero-grid { grid-template-columns: minmax(0, 1fr); gap: 48px; }
  .hero-visual { max-width: 640px; }
  .bento { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tile-library, .tile-planner { grid-column: span 2; }
  .path { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .step:nth-child(2) .step-line { display: none; }
  .install-grid { grid-template-columns: minmax(0, 1fr); gap: 56px; }
  .section { padding: 88px 0; }
}

@media (max-width: 720px) {
  .wrap { width: calc(100% - 32px); }
  .topbar-signin { display: none; }
  .hero { padding: 32px 0 56px; }
  .hero-title { font-size: clamp(2.1rem, 10vw, 2.8rem); }
  .hero-lede { font-size: 17px; }
  .hero-actions .btn { flex: 1 1 100%; }
  .app-search, .app-points { display: none; }
  .app-bar { justify-content: space-between; }
  .app-body { grid-template-columns: minmax(0, 1fr); min-height: 0; }
  .app-rail { display: none; }
  .app-main { padding: 18px 16px; }
  .app-sentence { font-size: 19px; }
  .float-points { display: none; }
  .float-toast { position: relative; left: auto; bottom: auto; margin-top: -18px; margin-left: 12px; width: fit-content; }
  .hero-caption { position: static; display: block; margin-top: 12px; text-align: right; }
  .hero-visual { padding: 0; }
  .principles-grid { grid-template-columns: minmax(0, 1fr); gap: 28px; padding-top: 32px; }
  .section { padding: 64px 0; }
  .section-lede { font-size: 17px; }
  .bento { grid-template-columns: minmax(0, 1fr); gap: 16px; margin-top: 36px; }
  .tile-library, .tile-planner { grid-column: auto; }
  .tile { padding: 20px; }
  .shelf-row { gap: 10px; padding: 10px 6px; }
  .shelf-plate { display: none; }
  .shelf-balance { margin-left: 6px; }
  .rule dd { padding-left: 0; margin-top: 6px; }
  .agenda-row { grid-template-columns: minmax(0, 1fr) auto; }
  .agenda-day { grid-column: 1 / -1; }
  .path { grid-template-columns: minmax(0, 1fr); margin-top: 36px; }
  .step-line { display: none; }
  .close { padding: 8px 0 64px; }
  .close-panel { padding: 44px 24px; }
  .close-actions .btn { flex: 1 1 100%; }
  .footer-inner { flex-direction: column; align-items: flex-start; gap: 20px; }
}

@media (prefers-reduced-motion: reduce) {
  .roll-item { transition: none; }
  .btn:active:not(:disabled) { transform: none; }
}
</style>
