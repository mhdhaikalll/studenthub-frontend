import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { ChatEvent } from '@/lib/chat-api'

type Handlers = { onOpen?: (open: { sessionId: string | null; turnId: string | null }) => void; onEvent: (event: ChatEvent) => void }

const streamChat = vi.fn<(input: { message: string }, handlers: Handlers) => Promise<void>>()
const confirm = vi.fn<(input: { sessionId: string; toolCallId: string; approved: boolean }) => Promise<{ executed: boolean }>>()

vi.mock('@/lib/chat-api', async (original) => ({
  ...(await original<typeof import('@/lib/chat-api')>()),
  streamChat: (input: { message: string }, handlers: Handlers) => streamChat(input, handlers),
  chatApi: {
    confirm: (input: { sessionId: string; toolCallId: string; approved: boolean }) => confirm(input),
    cancel: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    session: vi.fn<() => Promise<never>>().mockRejectedValue(new Error('no session')),
    discard: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  },
}))
vi.mock('@/lib/users-api', () => ({ usersApi: { me: vi.fn<() => Promise<unknown>>() } }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRouter: () => ({ currentRoute: { value: { fullPath: '/home' } } }),
}))

import { useAuthStore } from '@/stores/auth'
import ChatAssistant from './ChatAssistant.vue'

const done: ChatEvent = { type: 'done', usage: { input_tokens: 0, output_tokens: 0, tool_calls: 0, ms: 1 } }

const RouterLink = defineComponent({
  props: { to: { type: String, default: '' } },
  setup: (props, { slots }) => () => h('a', { href: props.to, 'data-router-link': '' }, slots.default?.()),
})
const UIcon = defineComponent({ props: { name: String }, setup: () => () => h('i') })

function mountPanel() {
  return mount(ChatAssistant, {
    attachTo: document.body,
    global: { stubs: { teleport: true, RouterLink, UIcon, Transition: false } },
  })
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  document.body.innerHTML = ''
  vi.clearAllMocks()
  // jsdom has no matchMedia; answer as a desktop-width screen.
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  setActivePinia(createPinia())
  useAuthStore().token = 'jwt'
})

describe('ChatAssistant', () => {
  it('is closed until the button is pressed, then offers questions it can really answer', async () => {
    const wrapper = mountPanel()
    expect(wrapper.find('#assistant-panel').exists()).toBe(false)

    await wrapper.get('button[aria-controls="assistant-panel"]').trigger('click')
    expect(wrapper.find('#assistant-panel').exists()).toBe(true)
    expect(wrapper.text()).toContain('What is due this week?')
    expect(wrapper.get('button[aria-controls="assistant-panel"]').attributes('aria-expanded')).toBe('true')
  })

  it('sends a tapped suggestion and streams the reply into the panel', async () => {
    streamChat.mockImplementationOnce(async (_input, handlers) => {
      handlers.onOpen?.({ sessionId: 's1', turnId: 't1' })
      handlers.onEvent({ type: 'delta', text: 'Two things are due:\n- Lab 3\n- Quiz', replace: false })
      handlers.onEvent({ type: 'citation', kind: 'resource', id: 'r1', title: 'CSC584 Notes', url: '/resources/r1', courseCode: 'CSC584' })
      handlers.onEvent(done)
    })
    const wrapper = mountPanel()
    await wrapper.get('button[aria-controls="assistant-panel"]').trigger('click')

    const suggestion = wrapper.findAll('li button').find((b) => b.text() === 'What is due this week?')!
    await suggestion.trigger('click')
    await flushPromises()

    expect(streamChat.mock.calls[0]![0]).toEqual({ message: 'What is due this week?', sessionId: null, signal: expect.any(AbortSignal) })
    expect(wrapper.findAll('li').map((li) => li.text())).toEqual(expect.arrayContaining(['Lab 3', 'Quiz']))
    const source = wrapper.get('ul[aria-label="Sources"] a')
    expect(source.attributes('href')).toBe('/resources/r1')
    expect(source.text()).toContain('CSC584 Notes')
  })

  it('Enter sends and Shift+Enter does not', async () => {
    streamChat.mockImplementation(async (_input, handlers) => handlers.onEvent(done))
    const wrapper = mountPanel()
    await wrapper.get('button[aria-controls="assistant-panel"]').trigger('click')
    const field = wrapper.get('textarea')

    await field.setValue('hello')
    await field.trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(streamChat).not.toHaveBeenCalled()

    await field.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(streamChat).toHaveBeenCalledTimes(1)
    expect((field.element as HTMLTextAreaElement).value).toBe('')
  })

  it('renders hostile model output as inert text, never as markup or a live link', async () => {
    const hostile = [
      '<img src=x onerror="window.__pwned=1">',
      '<script>window.__pwned=1</script>',
      '[free points](javascript:window.__pwned=1)',
      '[x](data:text/html,<b>hi</b>)',
    ].join('\n\n')
    streamChat.mockImplementationOnce(async (_input, handlers) => {
      handlers.onEvent({ type: 'delta', text: hostile, replace: false })
      handlers.onEvent(done)
    })
    const wrapper = mountPanel()
    await wrapper.get('button[aria-controls="assistant-panel"]').trigger('click')
    await wrapper.get('textarea').setValue('go')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const panel = wrapper.get('#assistant-panel').element
    expect(panel.querySelector('img')).toBeNull()
    expect(panel.querySelector('script')).toBeNull()
    expect(panel.querySelector('a[href^="javascript:"], a[href^="data:"]')).toBeNull()
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined()
    expect(wrapper.text()).toContain('<img src=x')
  })

  it('shows an approval and only calls the service when Approve is pressed', async () => {
    streamChat.mockImplementationOnce(async (_input, handlers) => {
      handlers.onOpen?.({ sessionId: 's1', turnId: 't1' })
      handlers.onEvent({ type: 'confirm_required', toolCallId: 'c1', tool: 'create_task', args: {}, humanSummary: "Create task 'Finish lab' for 13 Nov?" })
      handlers.onEvent(done)
    })
    confirm.mockResolvedValueOnce({ executed: true })
    const wrapper = mountPanel()
    await wrapper.get('button[aria-controls="assistant-panel"]').trigger('click')
    await wrapper.get('textarea').setValue('add a task')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain("Create task 'Finish lab' for 13 Nov?")
    expect(confirm).not.toHaveBeenCalled()

    await wrapper.findAll('button').find((b) => b.text() === 'Approve')!.trigger('click')
    await flushPromises()

    expect(confirm).toHaveBeenCalledWith({ sessionId: 's1', toolCallId: 'c1', approved: true })
    expect(wrapper.text()).toContain('Done')
    expect(wrapper.findAll('button').some((b) => b.text() === 'Approve')).toBe(false)
  })

  it('shows a service failure with a way to try again', async () => {
    streamChat.mockImplementationOnce(async (_input, handlers) =>
      handlers.onEvent({ type: 'error', code: 'TOOL_TIMEOUT', userMessage: 'That took too long.' }),
    )
    streamChat.mockImplementationOnce(async (_input, handlers) => {
      handlers.onEvent({ type: 'delta', text: 'Back now.', replace: false })
      handlers.onEvent(done)
    })
    const wrapper = mountPanel()
    await wrapper.get('button[aria-controls="assistant-panel"]').trigger('click')
    await wrapper.get('textarea').setValue('slow question')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('That took too long.')
    await wrapper.findAll('button').find((b) => b.text() === 'Try again')!.trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Back now.')
  })
})
