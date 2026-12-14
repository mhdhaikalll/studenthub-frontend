<script setup lang="ts">
import SkeletonBlock from '@/components/common/SkeletonBlock.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import ActivityPane from '@/components/workspaces/ActivityPane.vue'
import MembersPane from '@/components/workspaces/MembersPane.vue'
import SettingsPane from '@/components/workspaces/SettingsPane.vue'
import { ApiError } from '@/lib/http'
import { workspacesApi, type WorkspaceDetail } from '@/lib/workspaces-api'
import { useMeStore } from '@/stores/me'

/**
 * The four leaves of a room share one identity fetch (06-workspaces.md §Page 3–6).
 * Members and Activity are member-only on the server; Settings is owner/admin-only.
 * A 404 is "not found or not yours" and is rendered as such, never as a denial.
 */
const route = useRoute()
const me = useMeStore()

const id = computed(() => String(route.params.id ?? ''))
const section = computed(() => {
  if (route.path.endsWith('/members')) return 'members'
  if (route.path.endsWith('/activity')) return 'activity'
  if (route.path.endsWith('/settings')) return 'settings'
  return 'chat'
})

const workspace = ref<WorkspaceDetail | null>(null)
const loading = ref(true)
const notFound = ref(false)
const denied = ref(false)
const failed = ref(false)
const failureMessage = ref('')

async function load() {
  // Keep the loaded identity while refetching after a role change.
  loading.value = workspace.value === null
  notFound.value = false
  denied.value = false
  failed.value = false
  try {
    workspace.value = await workspacesApi.detail(id.value)
  } catch (error) {
    workspace.value = null
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound.value = true
    else {
      failed.value = true
      failureMessage.value = 'The group could not be read. Try again.'
    }
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (!me.profile) void me.load().catch(() => undefined)
  void load()
})

watch(id, () => void load())

// A role change or a removal can change what this page may show.
const canEdit = computed(() => workspace.value?.viewerRole === 'OWNER' || workspace.value?.viewerRole === 'ADMIN')
const isMember = computed(() => Boolean(workspace.value?.viewerIsMember))

watch([section, workspace], () => {
  if (!workspace.value) return
  if (section.value === 'settings' && !canEdit.value) denied.value = true
  else if ((section.value === 'members' || section.value === 'activity') && !isMember.value) denied.value = true
  else denied.value = false
}, { immediate: true })
</script>

<template>
  <div class="leaf">
    <div v-if="loading" class="leaf-load" aria-busy="true" aria-live="polite">
      <SkeletonBlock />
    </div>

    <div v-else-if="notFound" class="leaf-state">
      <span class="leaf-icon"><UIcon name="i-lucide-search-x" class="size-5" /></span>
      <h1>Group not found</h1>
      <p>This group does not exist, or it is private and you are not a member.</p>
      <RouterLink to="/workspaces" class="leaf-link">
        <UIcon name="i-lucide-arrow-left" class="size-3.5" />
        Back to groups
      </RouterLink>
    </div>

    <div v-else-if="failed" class="leaf-state">
      <span class="leaf-icon"><UIcon name="i-lucide-triangle-alert" class="size-5" /></span>
      <h1>This section could not be opened</h1>
      <p>{{ failureMessage }}</p>
      <button type="button" class="leaf-link" @click="load">Try again</button>
    </div>

    <!-- The server owns membership and role; the router shows what it would refuse. -->
    <div v-else-if="denied && workspace" class="leaf-state">
      <span class="leaf-icon"><UIcon name="i-lucide-lock" class="size-5" /></span>
      <h1>{{ section === 'settings' ? 'Settings are for the owner and admins' : 'This section is for members' }}</h1>
      <p>
        {{
          section === 'settings'
            ? 'You can read and send in the chat, but only an owner or admin can change how this group works.'
            : 'Join the group to see who is here and everything that has happened in it.'
        }}
      </p>
      <RouterLink :to="`/workspaces/${id}`" class="leaf-link">
        <UIcon name="i-lucide-message-circle" class="size-3.5" />
        Back to the chat
      </RouterLink>
    </div>

    <MembersPane v-else-if="section === 'members' && workspace" :workspace="workspace" @changed="load" />
    <ActivityPane v-else-if="section === 'activity' && workspace" :workspace="workspace" />
    <SettingsPane v-else-if="section === 'settings' && workspace" :workspace="workspace" @changed="load" />
  </div>
</template>

<style scoped>
.leaf {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
}

.leaf-load {
  padding: 20px;
}

.leaf-state {
  margin: auto;
  max-width: 28rem;
  padding: 2rem 1.25rem;
  text-align: center;
}

.leaf-icon {
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 999px;
  background: var(--ink-3);
  color: var(--ink-11);
}

.leaf-state h1 {
  margin-top: 1rem;
  font-family: var(--font-display);
  font-size: 21px;
  line-height: 26px;
  letter-spacing: -0.015em;
  color: var(--ink-12);
}

.leaf-state p {
  margin-top: 0.5rem;
  font-size: 16px;
  line-height: 21px;
  color: var(--ink-11);
}

.leaf-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 1rem;
  height: 32px;
  padding-inline: 12px;
  border-radius: var(--radius-control);
  background: var(--surface-top);
  box-shadow: var(--shadow-button);
  font-size: 16px;
  font-weight: 600;
  color: var(--ink-12);
  text-decoration: none;
}
</style>
