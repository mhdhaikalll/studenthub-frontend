import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import LegalDialog from '@/components/legal/LegalDialog.vue'
import { useLegal } from '@/composables/useLegal'
import { LEGAL, LEGAL_CONTACT_EMAIL } from '@/lib/legal-content'

let wrapper: VueWrapper | null = null

function render() {
  wrapper = mount(LegalDialog, { attachTo: document.body, global: { stubs: { UIcon: true } } })
  return wrapper
}

afterEach(() => {
  useLegal().closeLegal()
  wrapper?.unmount()
  wrapper = null
  window.location.hash = ''
})

describe('LegalDialog', () => {
  it('stays closed until a link opens it', async () => {
    const view = render()
    expect(view.find('[role="dialog"]').exists()).toBe(false)

    useLegal().openLegal('privacy')
    await nextTick()
    expect(view.get('#legal-title').text()).toBe(LEGAL.privacy.title)
    expect(view.text()).toContain('Personal Data Protection Act 2010')
    expect(view.find(`a[href="mailto:${LEGAL_CONTACT_EMAIL}"]`).exists()).toBe(true)
  })

  it('switches between the two documents in place', async () => {
    const view = render()
    useLegal().openLegal('privacy')
    await nextTick()

    const terms = view.findAll('button[aria-pressed]').find((button) => button.text() === 'Terms')!
    await terms.trigger('click')
    expect(view.get('#legal-title').text()).toBe(LEGAL.terms.title)
    expect(terms.attributes('aria-pressed')).toBe('true')
  })

  it('closes on Escape, on the backdrop and on Close', async () => {
    const view = render()
    const { openLegal, current } = useLegal()

    openLegal('terms')
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(current.value).toBeNull()

    openLegal('terms')
    await nextTick()
    await view.get('.fixed.inset-0').trigger('click')
    expect(current.value).toBeNull()

    openLegal('terms')
    await nextTick()
    await view.findAll('button').find((button) => button.text() === 'Close')!.trigger('click')
    expect(current.value).toBeNull()
  })

  it('opens from #privacy or #terms in a shared link', async () => {
    window.location.hash = '#terms'
    const view = render()
    await nextTick()
    expect(view.get('#legal-title').text()).toBe(LEGAL.terms.title)
  })

  it('locks the page behind it while open', async () => {
    render()
    useLegal().openLegal('privacy')
    await nextTick()
    expect(document.documentElement.style.overflow).toBe('hidden')
    useLegal().closeLegal()
    await nextTick()
    expect(document.documentElement.style.overflow).toBe('')
  })
})
