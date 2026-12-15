// @vitest-environment happy-dom
import { createApp, defineComponent, h, type Component } from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import { ApiFailure } from '../api'
import DataDevicesPage from './DataDevicesPage.vue'
import MyReviewsPage from './MyReviewsPage.vue'

const api = vi.hoisted(() => vi.fn())
vi.mock('../api', async importOriginal => ({
  ...await importOriginal<typeof import('../api')>(), api,
}))
vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn() } }))
vi.mock('../components/ReviewEditor.vue', () => ({ default: () => null }))

const initial = { id: 8, name: '原设备', enabled: true, deviceId: 'A', spaceId: 6, version: 1 }
function mountPage(page: Component) {
  vi.useFakeTimers()
  const app = createApp(page)
  const empty = defineComponent({ setup: () => () => null })
  for (const name of ['ElSelect','ElOption','ElSwitch','ElTag','ElSkeleton','ElEmpty']) app.component(name, empty)
  app.component('ElDialog', defineComponent({ props: ['modelValue'], setup: (props, { slots }) => () => props.modelValue ? h('div', slots.default?.()) : null }))
  app.component('ElTable', defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }))
  app.component('ElTableColumn', defineComponent({ setup: (_, { slots }) => () => slots.default?.({ row: initial }) }))
  app.component('ElAlert', defineComponent({ props: ['title'], setup: (props, { slots }) => () => h('div', [props.title, slots.default?.()]) }))
  app.component('ElButton', defineComponent({ setup: (_, { slots }) => () => h('button', { type: 'button' }, slots.default?.()) }))
  app.component('ElInput', defineComponent({ props: ['modelValue'], emits: ['update:modelValue'],
    setup: (props, { emit }) => () => h('input', { value: props.modelValue, onInput: () => emit('update:modelValue', '草稿') }) }))
  app.component('ElPagination', defineComponent({
    props: { currentPage: Number }, emits: ['current-change'],
    setup: (props, { emit }) => () => h('div', [
      h('output', String(props.currentPage)),
      h('button', { onClick: () => emit('current-change', 2) }, '第二页'),
      h('button', { onClick: () => emit('current-change', 3) }, '第三页'),
    ]),
  }))
  const root = document.createElement('div')
  app.mount(root)
  const button = (label: string) => Array.from(root.querySelectorAll('button')).find(b => b.textContent === label)!
  return { root, button, app }
}
afterEach(() => { api.mockReset(); vi.useRealTimers() })
const flush = () => vi.advanceTimersByTimeAsync(0)

test('首屏失败不显示虚假零值，重试成功才显示空态，轮询失败保留旧数据', async () => {
  api.mockRejectedValueOnce(new Error('网络异常')).mockResolvedValue([])
  const { root, button, app } = mountPage(DataDevicesPage)
  try {
    expect(root.textContent).toContain('正在获取设备发现记录')
    expect(button('录入设备').disabled).toBe(true)
    await flush()
    expect(root.textContent).toContain('网络异常')
    expect(root.textContent).not.toContain('暂未发现')
    button('重试').click()
    await flush()
    expect(root.textContent).toContain('暂未发现')
    api.mockRejectedValueOnce(new Error('刷新失败'))
    await vi.advanceTimersByTimeAsync(5000)
    expect(root.textContent).toContain('刷新失败')
    expect(root.textContent).toContain('上次更新')
  } finally { app.unmount() }
})

test('设备冲突锁定保存，重载失败保留草稿，成功后提交新版本', async () => {
  const writes: number[] = []
  api.mockImplementation(async (path: string, options: RequestInit) => {
    if (options.method === 'PUT') {
      writes.push(JSON.parse(String(options.body)).version)
      if (writes.length === 1) throw new ApiFailure(409, 'VERSION_CONFLICT', '版本冲突')
      return []
    }
    return path === '/data/hardware-devices' ? [{ ...initial, version: 2, name: '最新资料' }] : []
  })
  const { root, button, app } = mountPage(DataDevicesPage)
  const submit = () => root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  try {
    await flush()
    button('编辑').click()
    await flush()
    root.querySelector('input')!.dispatchEvent(new Event('input'))
    submit()
    await flush()
    expect(button('保存').disabled).toBe(true)
    submit()
    expect(writes).toEqual([1])
    api.mockRejectedValueOnce(new Error('重载失败'))
    button('重新加载最新资料').click()
    await flush()
    expect(root.querySelector('input')!.value).toBe('草稿')
    expect(root.textContent).toContain('重载失败')
    button('重新加载最新资料').click()
    await flush()
    expect(root.querySelector('input')!.value).toBe('最新资料')
    submit()
    await flush()
    expect(writes).toEqual([1, 2])
  } finally { app.unmount() }
})

test('评价末页连续缩减时回退至合法页，不提交空白中间页', async () => {
  api.mockResolvedValueOnce({ total: 21, items: [] }).mockResolvedValueOnce({ total: 11, items: [] })
    .mockResolvedValueOnce({ total: 1, items: [] }).mockResolvedValueOnce({
      total: 1, items: [{ id: 1, spaceName: '回退后的空间', updatedAt: '2026-12-15T10:00:00Z', status: 'APPROVED' }],
    })
  const { root, button, app } = mountPage(MyReviewsPage)
  try {
    await flush()
    button('第三页').click()
    await flush()
    expect(api.mock.calls.map(([path]) => new URL(path, 'http://localhost').searchParams.get('page'))).toEqual(['1','3','2','1'])
    expect(root.textContent).toContain('回退后的空间')
  } finally { app.unmount() }
})

function reviewPage(page: number, total = 30) {
  return { page, total, items: [{ id: page, spaceName: `空间${page}`, status: 'APPROVED', updatedAt: '2026-12-15T10:00:00Z' }] }
}

function expectDisplayed(root: HTMLElement, page: number) {
  expect(root.querySelector('output')?.textContent).toBe(String(page))
  expect(root.querySelector('article h2')?.textContent).toContain(`空间${page}`)
}

test('翻页失败保留原页码和列表，重试成功后一起切换', async () => {
  api.mockResolvedValueOnce(reviewPage(1)).mockRejectedValueOnce(new Error('翻页失败'))
    .mockResolvedValueOnce(reviewPage(2))
  const { root, button, app } = mountPage(MyReviewsPage)
  try {
    await flush()
    button('第二页').click()
    await flush()
    expectDisplayed(root, 1)
    expect(root.textContent).toContain('翻页失败')
    button('重试').click()
    await flush()
    expect(api.mock.calls[2][0]).toContain('&page=2&')
    expectDisplayed(root, 2)
    expect(root.textContent).not.toContain('翻页失败')
  } finally { app.unmount() }
})

test('快速翻页时旧响应逆序返回不能覆盖新页码和内容', async () => {
  let resolveOld!: (value: unknown) => void
  api.mockResolvedValueOnce(reviewPage(1))
    .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
    .mockResolvedValueOnce(reviewPage(3))
  const { root, button, app } = mountPage(MyReviewsPage)
  try {
    await flush()
    button('第二页').click()
    await flush()
    expectDisplayed(root, 1)
    button('第三页').click()
    await flush()
    expect(api.mock.calls[1][1].signal.aborted).toBe(true)
    expectDisplayed(root, 3)
    resolveOld(reviewPage(2))
    await flush()
    expectDisplayed(root, 3)
  } finally { app.unmount() }
})

test('末页回退失败保留原页，重试从原目标重新计算，轮询使用成功页', async () => {
  api.mockResolvedValueOnce(reviewPage(1)).mockResolvedValueOnce({ total: 15, items: [] })
    .mockRejectedValueOnce(new Error('回退失败')).mockResolvedValueOnce({ total: 15, items: [] })
    .mockResolvedValue(reviewPage(2, 15))
  const { root, button, app } = mountPage(MyReviewsPage)
  try {
    await flush()
    button('第三页').click()
    await flush()
    expectDisplayed(root, 1)
    expect(root.textContent).toContain('回退失败')
    button('重试').click()
    await flush()
    expectDisplayed(root, 2)
    await vi.advanceTimersByTimeAsync(5000)
    expect(api.mock.calls.map(([path]) => new URL(path, 'http://localhost').searchParams.get('page')))
      .toEqual(['1','3','2','3','2','2'])
  } finally { app.unmount() }
})

test('翻页失败后轮询仅刷新展示页，主动重试才进入失败目标页', async () => {
  api.mockResolvedValueOnce(reviewPage(1)).mockRejectedValueOnce(new Error('翻页失败'))
    .mockResolvedValueOnce(reviewPage(1)).mockResolvedValueOnce(reviewPage(2))
  const { root, button, app } = mountPage(MyReviewsPage)
  try {
    await flush()
    button('第二页').click()
    await flush()
    expectDisplayed(root, 1)
    expect(root.textContent).toContain('翻页失败')
    await vi.advanceTimersByTimeAsync(5000)
    expect(api.mock.calls[2][0]).toContain('&page=1&')
    expectDisplayed(root, 1)
    button('重试').click()
    await flush()
    expect(api.mock.calls[3][0]).toContain('&page=2&')
    expectDisplayed(root, 2)
    expect(root.textContent).not.toContain('重试')
  } finally { app.unmount() }
})

test('慢请求期间连续点击重试不会取消第二页或重新请求第一页', async () => {
  let finish!: (value: unknown) => void
  api.mockResolvedValueOnce(reviewPage(1)).mockRejectedValueOnce(new Error('翻页失败'))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const { root, button, app } = mountPage(MyReviewsPage)
  try {
    await flush()
    button('第二页').click()
    await flush()
    const retry = button('重试')
    // 同一渲染周期内连点，验证函数保护与按钮禁用分别生效。
    retry.click()
    retry.click()
    await flush()
    expect(button('重试').disabled).toBe(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(api).toHaveBeenCalledTimes(3)
    expect(api.mock.calls[2][0]).toContain('&page=2&')
    expect(api.mock.calls[2][1].signal.aborted).toBe(false)
    expectDisplayed(root, 1)
    finish(reviewPage(2))
    await flush()
    expectDisplayed(root, 2)
    expect(root.textContent).not.toContain('重试')
  } finally { app.unmount() }
})
