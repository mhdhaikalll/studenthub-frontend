import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { CompanionItem } from '@/lib/chat-api'

/** Only these paths exist in the app; anything else resolves to not-found. */
const KNOWN = ['/planner/tasks/t1', '/resources/r1', '/mentoring/spaces/sp1']
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRouter: () => ({ resolve: (url: string) => ({ name: KNOWN.includes(url) ? 'page' : 'not-found' }) }),
}))

import CompanionDigestCard from './CompanionDigestCard.vue'

const RouterLink = defineComponent({
  props: { to: { type: String, default: '' } },
  setup: (props, { slots }) => () => h('a', { href: props.to, 'data-router-link': '' }, slots.default?.()),
})

function item(overrides: Partial<CompanionItem>): CompanionItem {
  return { priority: 'due_soon', text: 'Due tomorrow: Lab report', url: '/planner/tasks/t1', source: 'agenda', ...overrides }
}

function mountCard(items: CompanionItem[]) {
  return mount(CompanionDigestCard, { props: { items }, global: { stubs: { RouterLink } } })
}

describe('CompanionDigestCard', () => {
  it('renders the rows in server order and links each to its page', () => {
    const wrapper = mountCard([
      item({ priority: 'overdue', text: 'Overdue by 2 days: Essay' }),
      item({ priority: 'new_content', text: 'New in database: Slides', url: '/resources/r1' }),
    ])
    const rows = wrapper.findAll('li')
    expect(rows.map((row) => row.text())).toEqual(['Overdue by 2 days: Essay', 'New in database: Slides'])
    expect(rows[1]!.get('a').attributes('href')).toBe('/resources/r1')
    expect(wrapper.get('h2').text()).toBe('Since you were last here')
  })

  it('caps the card at five rows', () => {
    const wrapper = mountCard(Array.from({ length: 8 }, (_, index) => item({ text: `Row ${index}` })))
    expect(wrapper.findAll('li')).toHaveLength(5)
  })

  it('renders a path the app has no page for as plain text, not a dead link', () => {
    const wrapper = mountCard([
      item({ text: 'Old mentoring link', url: '/mentoring/sp1' }),
      item({ text: 'No link at all', url: null }),
    ])
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.findAll('li p').map((row) => row.text())).toEqual(['Old mentoring link', 'No link at all'])
  })

  it('colours only the overdue line', () => {
    const wrapper = mountCard([item({ priority: 'overdue' }), item({ priority: 'unread' })])
    const icons = wrapper.findAll('li span:first-child > *')
    expect(icons[0]!.classes()).toContain('text-[var(--signal)]')
    expect(icons[1]!.classes()).toContain('text-[var(--ink-10)]')
  })

  it('asks to be dismissed', async () => {
    const wrapper = mountCard([item({})])
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('dismiss')).toHaveLength(1)
  })
})
