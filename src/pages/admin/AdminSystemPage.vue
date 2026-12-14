<script setup lang="ts">
import { computed, ref } from 'vue'
import AdminAttention from '@/components/admin/AdminAttention.vue'
import AdminContainerTable from '@/components/admin/AdminContainerTable.vue'
import AdminFactList from '@/components/admin/AdminFactList.vue'
import AdminHeader from '@/components/admin/AdminHeader.vue'
import AdminKpi from '@/components/admin/AdminKpi.vue'
import AdminMeter from '@/components/admin/AdminMeter.vue'
import AdminProbeList from '@/components/admin/AdminProbeList.vue'
import AdminPulse from '@/components/admin/AdminPulse.vue'
import AdminSparkline from '@/components/admin/AdminSparkline.vue'
import AdminStatusChip from '@/components/admin/AdminStatusChip.vue'
import AdminTrafficPanel from '@/components/admin/AdminTrafficPanel.vue'
import AdminUnavailable from '@/components/admin/AdminUnavailable.vue'
import type { ChipTone } from '@/components/admin/chip-tone'
import { useAdminCounts } from '@/composables/useAdminCounts'
import { useSystemPulse } from '@/composables/useSystemPulse'
import { useVisiblePoll } from '@/composables/useVisiblePoll'
import { adminApi } from '@/lib/admin-api'
import { percent, uptime, uptimeParts } from '@/lib/admin-format'
import { ago, attention, bytes, levelView, ratio, shortSha, stamp, type Fact } from '@/lib/system-format'

/**
 * The sysadmin's page: is the machine, every service on it and the data it
 * guards well, and what needs me. Three reads on their own rhythms: probes
 * (useSystemPulse, 20 s), Prometheus-backed host, containers and traffic
 * (20 s, cached 10 s on the server), and build, migrations and backups (60 s).
 * Each panel explains its own absence, so a Pi without monitoring still gets
 * the probes, backups and build.
 */
const INFRA_MS = 20_000
const INFO_MS = 60_000
const HISTORY = 40

const pulse = useSystemPulse()
const infraPoll = useVisiblePoll(() => adminApi.infra(), INFRA_MS)
const infoPoll = useVisiblePoll(() => adminApi.info(), INFO_MS)

const health = pulse.health
const infra = infraPoll.data
const info = infoPoll.data

const hostCpuHistory = ref<number[]>([])
infraPoll.onRead((value) => {
  const cpu = value.host.available ? value.host.data.cpuPercent : null
  if (cpu !== null) hostCpuHistory.value = [...hostCpuHistory.value, cpu].slice(-HISTORY)
})

const items = computed(() => attention(health.value, infra.value, info.value))
useAdminCounts('/admin/system', () => items.value.length)

const level = computed(() => levelView(health.value?.level))
const refreshing = computed(() => pulse.loading.value || infraPoll.loading.value || infoPoll.loading.value)

function refreshAll() {
  void pulse.refresh()
  void infraPoll.refresh()
  void infoPoll.refresh()
}

// ── Host ─────────────────────────────────────────────────────────────────
const infraWaiting = computed(() => infraPoll.loading.value && !infra.value)
const infraDown = computed(() => (infra.value && !infra.value.available ? infra.value.reason : null))
const infraFailed = computed(() => infraPoll.failed.value && !infra.value)

const host = computed(() => (infra.value?.host.available ? infra.value.host.data : null))
const hostReason = computed(() =>
  infra.value && !infra.value.host.available ? infra.value.host.reason : null,
)

/** `2.1 GB` → value and unit, so a KPI tile keeps its figure and unit apart. */
function split(text: string) {
  const [value = '—', unit = ''] = text.split(' ')
  return { value, unit }
}

const cpu = computed(() => {
  const h = host.value
  if (!h || h.cpuPercent === null) return { value: '—', note: 'Whole host, averaged over 2 minutes.' }
  const loads = [h.load1, h.load5, h.load15].map((l) => (l === null ? '—' : l.toFixed(2))).join(', ')
  return {
    value: percent(h.cpuPercent).replace('%', ''),
    note: `Load ${loads} on ${h.cores ?? '—'} cores (1, 5, 15 min).`,
  }
})

const mem = computed(() => {
  const h = host.value
  if (!h || h.memoryTotalBytes === null || h.memoryAvailableBytes === null) {
    return { value: '—', unit: '', note: 'Not read yet.', ratio: null }
  }
  const used = split(bytes(h.memoryTotalBytes - h.memoryAvailableBytes))
  return {
    value: used.value,
    unit: `${used.unit} of ${bytes(h.memoryTotalBytes)}`,
    note: `${bytes(h.memoryAvailableBytes)} available to new work.`,
    ratio: h.memoryUsedRatio,
  }
})

const disks = computed(() => host.value?.disks ?? [])
const disk = computed(() => {
  const d = disks.value[0]
  if (!d) return { label: 'Disk', value: '—', note: 'No filesystem reported.', ratio: null }
  return {
    label: `Disk ${d.mountpoint}`,
    value: ratio(d.usedRatio).replace('%', ''),
    note: `${bytes(d.availableBytes)} free of ${bytes(d.sizeBytes)}.`,
    ratio: d.usedRatio,
  }
})

const hostUptime = computed(() =>
  host.value?.uptimeSeconds != null ? uptimeParts(host.value.uptimeSeconds) : { value: '—', unit: '' },
)
const processUptime = computed(() => (health.value ? uptime(health.value.uptimeSeconds) : '—'))

// ── Containers, traffic, collectors ─────────────────────────────────────
const containers = computed(() => (infra.value?.containers.available ? infra.value.containers.data : null))
const containersReason = computed(() =>
  infra.value && !infra.value.containers.available ? infra.value.containers.reason : null,
)
const traffic = computed(() => (infra.value?.traffic.available ? infra.value.traffic.data : null))
const trafficReason = computed(() =>
  infra.value && !infra.value.traffic.available ? infra.value.traffic.reason : null,
)
const targets = computed(() => infra.value?.targets ?? [])

// ── Backups, build, migrations ──────────────────────────────────────────
const backup = computed(() => info.value?.backup ?? null)
const backupChip = computed<{ tone: ChipTone; label: string } | null>(() => {
  const b = backup.value
  if (!b?.configured) return null
  if (b.lastResult === 'failed') return { tone: 'danger', label: 'Last run failed' }
  if (b.stale) return { tone: 'danger', label: 'Overdue' }
  return { tone: 'success', label: 'Fresh' }
})
const backupFacts = computed<Fact[]>(() => {
  const b = backup.value
  if (!b) return []
  const facts: Fact[] = [
    {
      label: 'Last good backup',
      value: b.lastSuccessAt ? ago(b.lastSuccessAt) : 'Never',
      title: stamp(b.lastSuccessAt),
      tone: b.stale ? 'signal' : undefined,
    },
    {
      label: 'Last run',
      value: b.lastRunAt ? `${ago(b.lastRunAt)}, ${b.lastResult === 'failed' ? 'failed' : 'ok'}` : '—',
      title: stamp(b.lastRunAt),
      tone: b.lastResult === 'failed' ? 'signal' : undefined,
    },
  ]
  if (b.lastResult === 'failed' && b.failedStep) {
    facts.push({ label: 'Failed at', value: `${b.failedStep} step`, tone: 'signal' })
  }
  facts.push(
    { label: 'Size', value: bytes(b.sizeBytes) },
    {
      label: 'Took',
      value: b.durationSeconds === null ? '—' : b.durationSeconds < 60 ? `${b.durationSeconds} s` : uptime(b.durationSeconds),
    },
    { label: 'Overdue after', value: `${b.maxAgeHours} h` },
  )
  return facts
})

const build = computed(() => info.value?.build ?? null)
const buildFacts = computed<Fact[]>(() => {
  const b = build.value
  if (!b) return []
  return [
    { label: 'Version', value: b.version },
    { label: 'Commit', value: shortSha(b.gitSha), title: b.gitSha, mono: b.gitSha !== 'unknown' },
    { label: 'Built', value: b.buildTime ? ago(b.buildTime) : 'Not recorded', title: stamp(b.buildTime) },
    { label: 'Image tag', value: b.imageTag, mono: true },
    { label: 'Backend started', value: ago(b.startedAt), title: stamp(b.startedAt) },
    { label: 'Node', value: b.nodeVersion, mono: true },
  ]
})

const migrations = computed(() => info.value?.migrations ?? null)
const migrationChip = computed<{ tone: ChipTone; label: string } | null>(() => {
  const m = migrations.value
  if (!m?.available) return null
  if (m.failed.length) return { tone: 'danger', label: 'Failed' }
  const pending = m.pending?.length ?? 0
  if (pending) return { tone: 'waiting', label: `${pending} pending` }
  return { tone: 'success', label: 'Up to date' }
})
const migrationFacts = computed<Fact[]>(() => {
  const m = migrations.value
  if (!m?.available) return []
  return [
    { label: 'Latest', value: m.latest ?? 'None', title: m.latest ?? undefined, mono: Boolean(m.latest) },
    { label: 'Applied', value: m.latestAppliedAt ? ago(m.latestAppliedAt) : '—', title: stamp(m.latestAppliedAt) },
    { label: 'Total applied', value: String(m.applied) },
    {
      label: 'Pending',
      value: m.pending === null ? 'Not shipped' : String(m.pending.length),
      tone: m.pending?.length ? 'warn' : undefined,
    },
    { label: 'Failed', value: String(m.failed.length), tone: m.failed.length ? 'signal' : undefined },
  ]
})

const card = 'tone tcard rounded-[var(--radius-container)] bg-[var(--surface-top)] shadow-[var(--shadow-card)]'
const cardTitle = 'text-[length:var(--text-body)] leading-[var(--leading-body)] text-[var(--ink-12)]'
const cardMeta = 'mt-0.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]'
</script>

<template>
  <div class="w-full">
    <AdminHeader title="System" summary="The host, every service on it, API traffic, backups and the build that is running.">
      <template #actions>
        <AdminStatusChip :tone="level.tone" :label="level.label" size="md" dot />
        <button
          type="button"
          class="inline-flex h-[var(--control-h)] items-center gap-2 rounded-[var(--radius-control)] border border-[color:var(--line)] bg-[var(--surface-top)] px-3 text-[length:var(--text-body)] text-[var(--ink-12)] shadow-[var(--shadow-button)] transition-[transform,scale,background-color] duration-[var(--dur-hover)] ease-[var(--ease-out)] hover:bg-[var(--ink-2)] active:scale-[0.97] disabled:opacity-60"
          :disabled="refreshing"
          @click="refreshAll"
        >
          <UIcon name="i-lucide-refresh-cw" class="size-4" :class="refreshing ? 'animate-spin' : ''" />
          Refresh
        </button>
      </template>
    </AdminHeader>

    <div class="space-y-6 pt-5">
      <AdminAttention v-if="items.length" :items="items" />

      <!-- Host -->
      <section aria-labelledby="host-title">
        <h2 id="host-title" class="sr-only">Host</h2>
        <div v-if="infraWaiting" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
          <div v-for="n in 4" :key="n" :class="[card, 'h-[150px] p-4']">
            <div class="sk h-3 w-20" />
            <div class="sk mt-4 h-7 w-24" />
          </div>
        </div>
        <AdminUnavailable
          v-else-if="infraFailed"
          title="Host metrics could not be read"
          hint="The backend did not answer. Try Refresh."
          icon="i-lucide-wifi-off"
        />
        <AdminUnavailable v-else-if="infraDown" :reason="infraDown" icon="i-lucide-server-off" />
        <AdminUnavailable v-else-if="!host" :reason="hostReason" icon="i-lucide-server-off" />
        <div v-else class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <AdminKpi label="Host CPU" :value="cpu.value" unit="%" :note="cpu.note">
            <AdminSparkline :values="hostCpuHistory" :max="100" tone="accent" label="Host CPU percent, recent samples" />
          </AdminKpi>
          <AdminKpi label="Host memory" :value="mem.value" :unit="mem.unit" :note="mem.note">
            <AdminMeter :value="mem.ratio" label="Host memory used" />
          </AdminKpi>
          <AdminKpi :label="disk.label" :value="disk.value" unit="% used" :note="disk.note">
            <AdminMeter :value="disk.ratio" :label="`${disk.label} used`" />
            <ul v-if="disks.length > 1" class="mt-3 space-y-1">
              <li
                v-for="d in disks.slice(1)"
                :key="d.mountpoint"
                class="flex justify-between gap-3 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
              >
                <span class="truncate font-mono">{{ d.mountpoint }}</span>
                <span class="tnum">{{ ratio(d.usedRatio) }}</span>
              </li>
            </ul>
          </AdminKpi>
          <AdminKpi
            label="Host uptime"
            :value="hostUptime.value"
            :unit="hostUptime.unit"
            :note="`Since the host booted. The backend process has run for ${processUptime}.`"
          />
        </div>
      </section>

      <!-- Dependencies and traffic -->
      <div class="grid gap-3" :class="infraDown || infraFailed ? '' : 'lg:grid-cols-2'">
        <section :class="[card, 'p-4']">
          <h2 :class="cardTitle">Dependencies</h2>
          <p :class="cardMeta">What the backend relies on, probed every {{ Math.round(pulse.intervalMs / 1000) }} s</p>
          <div class="mt-3">
            <div v-if="pulse.loading.value && !health" class="space-y-3" aria-hidden="true">
              <div v-for="n in 5" :key="n" class="sk h-9 rounded-[var(--radius-control)]" />
            </div>
            <AdminUnavailable
              v-else-if="!health"
              title="The probes could not be read"
              hint="The backend did not answer. Try Refresh."
              icon="i-lucide-wifi-off"
            />
            <AdminProbeList v-else :probes="health.probes" />
          </div>
        </section>

        <section v-if="!(infraDown || infraFailed)" :class="[card, 'p-4']">
          <h2 :class="cardTitle">API traffic</h2>
          <p :class="cardMeta">Every API request over the last {{ traffic?.windowMinutes ?? 5 }} minutes</p>
          <div class="mt-4">
            <div v-if="infraWaiting" class="grid grid-cols-2 gap-4" aria-hidden="true">
              <div v-for="n in 4" :key="n">
                <div class="sk h-7 w-16" />
                <div class="sk mt-2 h-3 w-28" />
              </div>
            </div>
            <AdminUnavailable v-else-if="!traffic" :reason="trafficReason" />
            <AdminTrafficPanel v-else :traffic="traffic" />
          </div>
        </section>
      </div>

      <!-- Containers -->
      <section v-if="!(infraDown || infraFailed)" aria-labelledby="containers-title">
        <div class="mb-3">
          <h2 id="containers-title" :class="cardTitle">Containers</h2>
          <p :class="cardMeta">Each compose service, problems first. Restarts count crashes, not deploys.</p>
        </div>
        <AdminUnavailable v-if="!infraWaiting && !containers" :reason="containersReason" icon="i-lucide-container" />
        <AdminContainerTable v-else-if="containers" :containers="containers" />
        <div v-else :class="[card, 'space-y-3 p-4']" aria-hidden="true">
          <div v-for="n in 6" :key="n" class="sk h-5" />
        </div>
        <p
          v-if="targets.length"
          class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[length:var(--text-meta)] leading-[var(--leading-meta)] text-[var(--ink-10)]"
        >
          <span>Collectors</span>
          <span
            v-for="t in targets"
            :key="`${t.job}-${t.instance}`"
            class="inline-flex items-center gap-1.5"
            :class="t.up ? '' : 'text-[var(--signal)]'"
            :title="t.instance"
          >
            <span class="size-1.5 rounded-full" :class="t.up ? 'bg-[var(--accent-ink)]' : 'bg-[var(--signal)]'" aria-hidden="true" />
            {{ t.job }}<span v-if="!t.up" class="sr-only"> (down)</span>
          </span>
        </p>
      </section>

      <!-- Backups, build, migrations -->
      <div class="grid gap-3 lg:grid-cols-3">
        <section :class="[card, 'flex flex-col p-4']">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 :class="cardTitle">Backups</h2>
              <p :class="cardMeta">Database, vectors and uploads</p>
            </div>
            <AdminStatusChip v-if="backupChip" :tone="backupChip.tone" :label="backupChip.label" dot />
          </div>
          <div class="mt-3 flex-1">
            <div v-if="infoPoll.loading.value && !info" class="space-y-3" aria-hidden="true">
              <div v-for="n in 5" :key="n" class="sk h-4" />
            </div>
            <AdminUnavailable
              v-else-if="!backup"
              title="Backup status could not be read"
              hint="The backend did not answer. Try Refresh."
              icon="i-lucide-wifi-off"
            />
            <AdminUnavailable
              v-else-if="!backup.configured"
              title="Backup status is not shared"
              hint="Mount the backup-status volume on the backend and set BACKUP_STATUS_DIR."
              icon="i-lucide-archive"
            />
            <AdminFactList v-else :facts="backupFacts" />
          </div>
        </section>

        <section :class="[card, 'flex flex-col p-4']">
          <h2 :class="cardTitle">Build</h2>
          <p :class="cardMeta">The backend image that is running now</p>
          <div class="mt-3 flex-1">
            <div v-if="infoPoll.loading.value && !info" class="space-y-3" aria-hidden="true">
              <div v-for="n in 5" :key="n" class="sk h-4" />
            </div>
            <AdminUnavailable
              v-else-if="!build"
              title="Build details could not be read"
              hint="The backend did not answer. Try Refresh."
              icon="i-lucide-wifi-off"
            />
            <AdminFactList v-else :facts="buildFacts" />
          </div>
        </section>

        <section :class="[card, 'flex flex-col p-4']">
          <div class="flex items-start justify-between gap-3">
            <div>
              <h2 :class="cardTitle">Migrations</h2>
              <p :class="cardMeta">Database schema against this build</p>
            </div>
            <AdminStatusChip v-if="migrationChip" :tone="migrationChip.tone" :label="migrationChip.label" dot />
          </div>
          <div class="mt-3 flex-1">
            <div v-if="infoPoll.loading.value && !info" class="space-y-3" aria-hidden="true">
              <div v-for="n in 5" :key="n" class="sk h-4" />
            </div>
            <AdminUnavailable
              v-else-if="!migrations?.available"
              title="The migration table could not be read"
              hint="The database may be down. See Dependencies."
              icon="i-lucide-database"
            />
            <AdminFactList v-else :facts="migrationFacts" />
          </div>
        </section>
      </div>

      <AdminPulse :last-updated="pulse.lastUpdated.value" :interval-ms="pulse.intervalMs" />
    </div>
  </div>
</template>
