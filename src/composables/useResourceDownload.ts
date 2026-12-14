import { ref } from 'vue'
import { useToast } from '@nuxt/ui/composables/useToast'
import { ApiError } from '@/lib/http'
import { resourcesApi, type Resource } from '@/lib/resources-api'
import { useMeStore } from '@/stores/me'
import { usePersonalizationStore } from '@/stores/personalization'

/**
 * 04-resources.md §Page 2 — the download is a paid blob fetch with the bearer
 * header, so a plain anchor can never work. 402 is a real branch with its own
 * modal; the balance is never pre-checked client-side, because the uploader and
 * admins are free at any balance.
 */
export function useResourceDownload() {
  const toast = useToast()
  const me = useMeStore()
  const personalization = usePersonalizationStore()

  const downloadingId = ref<string | null>(null)
  const pointsRequired = ref(0)
  const pointsBalance = ref(0)
  const pointsOpen = ref(false)
  /** Set after a successful download so the caller can drop the price badge. */
  const unlockedIds = ref<Set<string>>(new Set())

  function hasAccess(resource: Resource): boolean {
    return resource.viewerHasAccess || unlockedIds.value.has(resource.id)
  }

  function saveBlob(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.rel = 'noopener'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    // Revoke after the browser has taken the stream, not in the same tick.
    setTimeout(() => URL.revokeObjectURL(url), 4_000)
  }

  function showPoints(required: number, balance: number) {
    pointsRequired.value = required
    pointsBalance.value = balance
    pointsOpen.value = true
  }

  async function download(resource: Resource) {
    if (downloadingId.value) return
    downloadingId.value = resource.id
    try {
      const { blob, fileName } = await resourcesApi.download(resource.id, resource.fileName)
      saveBlob(blob, fileName)

      unlockedIds.value = new Set(unlockedIds.value).add(resource.id)
      // A first download changed the balance; /users/me is the only source.
      await me.load(true).catch(() => undefined)
      personalization.invalidate()

      if (!resource.viewerHasAccess) {
        toast.add({
          title: `Downloaded ${fileName}`,
          description: 'The file is in your downloads.',
          color: 'primary',
          icon: 'i-lucide-download',
        })
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 402) {
          showPoints(error.required ?? resource.downloadCost, error.balance ?? me.points ?? 0)
          await me.load(true).catch(() => undefined)
          return
        }
        if (error.status === 404) {
          toast.add({
            title: 'File unavailable',
            description: 'The stored file is missing. Refresh the page to try again.',
            color: 'error',
            icon: 'i-lucide-file-x',
          })
          return
        }
        if (error.status === 0) {
          toast.add({
            title: 'Download failed',
            description: error.message,
            color: 'error',
            icon: 'i-lucide-wifi-off',
          })
          return
        }
      }
      toast.add({
        title: 'Download failed',
        description: 'Nothing was charged. Try again in a moment.',
        color: 'error',
        icon: 'i-lucide-circle-alert',
      })
    } finally {
      downloadingId.value = null
    }
  }

  return {
    downloadingId,
    pointsRequired,
    pointsBalance,
    pointsOpen,
    hasAccess,
    download,
  }
}
