import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import NotificationRow from '@/components/notifications/NotificationRow.vue'
import type { Notification } from '@/lib/notifications-api'

const row = (overrides: Partial<Notification> = {}): Notification => ({
  id: 'n-1',
  userId: 'u-1',
  type: 'DISCUSSION_COMMENT',
  title: 'New comment on your discussion',
  message: 'Someone commented on "Graphs"',
  referenceId: 'd-1',
  isRead: false,
  createdAt: '2026-11-09T08:00:00.000Z',
  ...overrides,
})

function render(overrides: Partial<Notification> = {}, props: Record<string, unknown> = {}) {
  return mount(NotificationRow, {
    props: { row: row(overrides), ...props },
    global: {
      plugins: [createPinia()],
      stubs: { UIcon: { template: '<i />' } },
    },
  })
}

describe('NotificationRow', () => {
  it('is a button when the row goes somewhere, and states the destination', () => {
    const wrapper = render()
    expect(wrapper.element.tagName).toBe('BUTTON')
    expect(wrapper.text()).toContain('Opens the discussion')
    expect(wrapper.text()).toContain('Discussion')
  })

  it('emits the resolved route on click', async () => {
    const wrapper = render()
    await wrapper.trigger('click')
    expect(wrapper.emitted('open')?.[0]?.[1]).toBe('/discussions/d-1')
  })

  it('is not a control when the row goes nowhere', () => {
    const wrapper = render({ type: 'SYSTEM', referenceId: null })
    expect(wrapper.element.tagName).toBe('DIV')
    expect(wrapper.text()).not.toContain('Opens')
    expect(wrapper.text()).toContain('Notice')
  })

  it('does not link a direct message, because there is no message surface', () => {
    const wrapper = render({ type: 'DIRECT_MESSAGE', referenceId: 'dm-1' })
    expect(wrapper.element.tagName).toBe('DIV')
    expect(wrapper.text()).toContain('Message')
  })

  it('says unread out loud, not only in colour', () => {
    expect(render().find('.sr-only').text()).toBe('Unread')
    expect(render({ isRead: true }).find('.sr-only').text()).toBe('Read')
  })

  it('renders an unknown type as a plain notice instead of failing', () => {
    const wrapper = render({ type: 'SOMETHING_NEW', referenceId: 'x' })
    expect(wrapper.element.tagName).toBe('DIV')
    expect(wrapper.text()).toContain('New comment on your discussion')
  })

  it('sends an admin to the report queue and a student nowhere', () => {
    const admin = render({ type: 'REPORT', referenceId: 'rep-1' }, { isAdmin: true })
    expect(admin.text()).toContain('Opens the report queue')

    const student = render({ type: 'REPORT', referenceId: 'rep-1' })
    expect(student.element.tagName).toBe('DIV')
  })

  it('dates the row in campus time, with the full campus instant on the element', () => {
    const wrapper = render()
    const time = wrapper.find('time')
    expect(time.attributes('datetime')).toBe('2026-11-09T08:00:00.000Z')
    expect(time.text()).toMatch(/ago|Just now/)
    // 08:00 UTC is 16:00 in Kuala Lumpur, and the title says so explicitly.
    expect(time.attributes('title')).toContain('16:00')
    expect(time.attributes('title')).toContain('Asia/Kuala Lumpur')
  })
})
