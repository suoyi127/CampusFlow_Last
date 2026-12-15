// @vitest-environment happy-dom
import { createApp, defineComponent, h, nextTick } from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import SpaceReviews from './SpaceReviews.vue'

const api = vi.hoisted(() => vi.fn())
vi.mock('../api', () => ({ account: { value: { role: 'USER' }, __v_isRef: true }, api }))
vi.mock('./ReviewSummary.vue', () => ({ default: () => null }))
vi.mock('./ReviewEditor.vue', () => ({
  default: defineComponent({
    props: ['review'], emits: ['saved'],
    setup: (props, { emit }) => () => h('button', {
      class: 'save', onClick: () => emit('saved', { id: 1, version: 2, content: '保存成功', spaceEnabled: true }),
    }, props.review?.content ?? '新增'),
  }),
}))

async function flush() {
  await vi.advanceTimersByTimeAsync(0)
  await nextTick()
}

function mountReviews() {
  vi.useFakeTimers()
  const calls: { signal: AbortSignal, resolve: (value: unknown) => void, reject: (error: Error) => void }[] = []
  api.mockReset().mockImplementation((path: string, { signal }: { signal: AbortSignal }) =>
    path.startsWith('/user/') ? new Promise((resolve, reject) => calls.push({ signal, resolve, reject }))
      : Promise.resolve({ items: [], total: 0, summary: {} }))
  const app = createApp(SpaceReviews, { spaceId: 1 })
  app.component('ElAlert', defineComponent({
    props: ['title'], setup: (props, { slots }) => () => h('div', [props.title, slots.default?.()]),
  }))
  app.component('ElButton', defineComponent({ setup: (_, { slots }) => () => h('button', slots.default?.()) }))
  const root = document.createElement('div')
  app.mount(root)
  return { root, calls, app }
}
afterEach(() => vi.useRealTimers())

test('保存抢占本人评价轮询，迟到的取消异常不覆盖新状态', async () => {
  const { app, calls, root } = mountReviews()
  try {
    await flush()
    calls[0].resolve({ review: null, spaceEnabled: true })
    await vi.advanceTimersByTimeAsync(5000)
    root.querySelector<HTMLButtonElement>('.save')!.click()
    await flush()
    expect(calls[1].signal.aborted).toBe(true)
    calls[1].reject(new Error('旧请求已取消'))
    await flush()
    expect(root.textContent).not.toContain('旧请求已取消')
    calls[2].resolve({ review: null, spaceEnabled: true })
    await flush()
    expect(root.textContent).toContain('保存成功')
  } finally { app.unmount() }
})

test('轮询接替独立重试，旧响应不能清空新加载态，卸载取消再次重试', async () => {
  const { app, calls, root } = mountReviews()
  try {
    await flush()
    calls[0].reject(new Error('网络失败'))
    await flush()
    root.querySelector('button')!.click()
    await vi.advanceTimersByTimeAsync(5000)
    expect(calls[1].signal.aborted).toBe(true)
    calls[1].resolve({ review: null, spaceEnabled: true })
    await flush()
    expect(root.textContent).toContain('正在加载本人评价')
    calls[2].reject(new Error('最新错误'))
    await flush()
    expect(root.textContent).toContain('最新错误')
    root.querySelector('button')!.click()
    expect(calls[3].signal.aborted).toBe(false)
  } finally { app.unmount() }
  expect(calls[3].signal.aborted).toBe(true)
})
