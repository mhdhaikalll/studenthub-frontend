<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import BadgeCard from '@/components/profile/BadgeCard.vue'
import ErrorState from '@/components/common/ErrorState.vue'
import SkeletonList from '@/components/common/SkeletonList.vue'
import {
  badgesApi,
  groupBadges,
  type BadgeDefinition,
  type BadgeGroupKey,
  type BadgeProgress,
  type EarnedBadge,
} from '@/lib/badges-api'

/**
 * The badge catalogue, with the viewer's own awards laid over it.
 *
 * One request pair, one grid: the catalogue is what the server can award, the
 * earned list decides which of those the viewer holds. A badge whose catalogue
 * entry has been retired still appears — the person earned it, and a page that
 * silently forgot it would be lying about their history.
 *
 * Locked and earned live in the same list rather than separate "got / not yet"
 * sections, because the point of the page is the whole set: what is left is
 * only legible next to what has been done.
 */
const earned = ref<EarnedBadge[]>([])
const catalogue = ref<BadgeDefinition[]>([])
const progress = ref<BadgeProgress[]>([])
const loading = ref(true)
const failed = ref(false)

async function load() {
  loading.value = true
  failed.value = false
  try {
    // Progress is a nicety: if it fails the page still shows every badge and rule.
    const [mine, all, counts] = await Promise.all([
      badgesApi.mine(),
      badgesApi.catalogue(),
      badgesApi.progress().catch(() => [] as BadgeProgress[]),
    ])
    earned.value = Array.isArray(mine) ? mine : []
    catalogue.value = Array.isArray(all) ? all : []
    progress.value = Array.isArray(counts) ? counts : []
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)

const awardedByCode = computed(() => new Map(earned.value.map((badge) => [badge.code, badge.awardedAt])))

const progressByCode = computed(() => new Map(progress.value.map((row) => [row.code, row])))

/** Earned rows the catalogue no longer lists, rendered after their section. */
const orphans = computed<BadgeDefinition[]>(() => {
  const known = new Set(catalogue.value.map((entry) => entry.code))
  return earned.value
    .filter((badge) => !known.has(badge.code))
    .map((badge) => ({
      code: badge.code,
      category: badge.category,
      audience: badge.audience,
      label: badge.label,
      description: badge.description,
      target: null,
    }))
})

const groups = computed(() => groupBadges([...catalogue.value, ...orphans.value]))

const totals = computed(() => {
  const byGroup = {} as Record<BadgeGroupKey, { earned: number; total: number }>
  for (const group of groups.value) {
    byGroup[group.key] = {
      total: group.entries.length,
      earned: group.entries.filter((entry) => awardedByCode.value.has(entry.code)).length,
    }
  }
  return byGroup
})

const totalEarned = computed(() => earned.value.length)
const totalAvailable = computed(() => catalogue.value.length)
const allEarned = computed(() => totalAvailable.value > 0 && catalogue.value.every((entry) => awardedByCode.value.has(entry.code)))

/** The newest award, as the one line of summary the page needs at the top. */
const latest = computed(() => earned.value[0] ?? null)

function earnedAtOf(code: string): string | null {
  return awardedByCode.value.get(code) ?? null
}

function progressOf(code: string) {
  return progressByCode.value.get(code) ?? null
}
</script>

<template>
  <div>
    <header class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div class="min-w-0">
        <h2 class="text-[length:var(--text-section)] leading-[var(--leading-section)] text-[var(--ink-12)]">Badges</h2>
        <p class="mt-1 max-w-[62ch] text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
          Marks of help other students found useful: questions they upvoted, resources they downloaded, and
          mentoring on both sides of it. They are awarded automatically — there is nothing to claim.
        </p>
      </div>

      <p v-if="!loading && !failed" class="tnum shrink-0 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]">
        <span class="text-[length:var(--text-figure)] leading-[var(--leading-figure)] text-[var(--ink-12)]">{{ totalEarned }}</span>
        <span class="text-[var(--ink-10)]"> / {{ totalAvailable }} earned</span>
      </p>
    </header>

    <div v-if="loading" class="mt-6 grid gap-3 sm:grid-cols-2" aria-busy="true" aria-live="polite">
      <SkeletonList :rows="4" variant="card" leading="circle" />
    </div>

    <ErrorState
      v-else-if="failed"
      class="py-10"
      title="Your badges could not be loaded"
      message="Nothing was changed. Try again in a moment."
      @retry="load"
    />

    <template v-else-if="groups.length">
      <!--
        The one piece of earned-ness worth a banner: a complete set. It states a
        fact, not a prize, and it stays quiet when there is nothing to say.
      -->
      <p
        v-if="allEarned"
        class="tone mt-5 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--accent-wash)] px-3.5 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--accent-ink)]"
      >
        <UIcon name="i-lucide-sparkles" class="mt-[3px] size-4 shrink-0" aria-hidden="true" />
        Every badge available today is yours. New ones will appear here as StudentHub grows.
      </p>
      <p
        v-else-if="!totalEarned"
        class="mt-5 flex items-start gap-2 rounded-[var(--radius-control)] bg-[var(--ink-3)] px-3.5 py-2.5 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]"
      >
        <UIcon name="i-lucide-info" class="mt-[3px] size-4 shrink-0 text-[var(--ink-10)]" aria-hidden="true" />
        None yet — every badge below states exactly what earns it.
      </p>
      <p
        v-else-if="latest"
        class="mt-5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
      >
        Most recent: <span class="font-medium text-[var(--ink-12)]">{{ latest.label }}</span>
      </p>

      <section
        v-for="group in groups"
        :key="group.key"
        class="mt-7 first:mt-6"
        :aria-labelledby="`badge-group-${group.key}`"
      >
        <div class="flex items-baseline justify-between gap-3">
          <h3
            :id="`badge-group-${group.key}`"
            class="text-[length:var(--text-meta)] font-semibold uppercase tracking-[var(--tracking-marker)] text-[var(--ink-10)]"
          >
            {{ group.label }}
          </h3>
          <span class="tnum text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
            {{ totals[group.key]?.earned ?? 0 }} of {{ totals[group.key]?.total ?? 0 }}
          </span>
        </div>

        <ul class="mt-3 grid gap-3 sm:grid-cols-2">
          <li v-for="entry in group.entries" :key="entry.code">
            <BadgeCard
              :entry="entry"
              :earned-at="earnedAtOf(entry.code)"
              :progress="progressOf(entry.code)"
              class="h-full"
            />
          </li>
        </ul>
      </section>

      <p class="mt-8 border-t border-[var(--rule)] pt-4 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]">
        Only other students count: your own votes and downloads never do. Discussion and resource badges
        follow the content that earned them, so if it is deleted, hidden by a moderator, or loses its votes,
        the badge goes too, and comes back without a second notice if the content qualifies again. Mentoring
        badges are kept for good. Each new badge also lands in
        <RouterLink
          to="/notifications"
          class="text-[var(--ink-11)] underline decoration-[color:var(--line)] underline-offset-2 hover:text-[var(--ink-12)] hover:decoration-current"
        >
          notifications
        </RouterLink>.
      </p>
    </template>

    <p
      v-else
      class="mt-8 rounded-[var(--radius-container)] border border-dashed border-[var(--panel-line)] px-5 py-6 text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-11)]"
    >
      The badge catalogue is empty right now. Check back later.
    </p>
  </div>
</template>
