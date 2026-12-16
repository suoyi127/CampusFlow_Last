// @vitest-environment happy-dom
import { createApp, h, nextTick, reactive } from 'vue'
import { expect, test } from 'vitest'
import StatusMetrics from './StatusMetrics.vue'
import type { SpaceStatus } from '../types'

test('最新估算独立于近期中位数，缺失、过期和离线时不显示旧值', async () => {
  const time = '2026-12-15T00:00:00Z'
  const status = reactive<SpaceStatus>({
    spaceId: 1, simulationRunId: 0, snapshotVersion: 1, capacity: 30, currentPeople: 3,
    occupancyRate: 0.1, noiseDb: 62, typicalNoiseDb: 48, quietLevel: 3,
    peopleState: 'VALID', noiseState: 'VALID', deviceState: 'ONLINE', source: 'HARDWARE',
    peopleUpdatedAt: time, noiseUpdatedAt: time, calculatedAt: time, validitySeconds: 15,
  })
  const root = document.createElement('div')
  const app = createApp(() => h(StatusMetrics, { status, elapsed: 0 }))
  app.mount(root)
  try {
    expect(root.querySelectorAll('strong')[1]?.textContent).toBe('像身边的交谈')
    expect(root.textContent).toContain('约 62.0 dB · 比近期高 14.0 dB')
    expect(root.textContent).toContain('近期中位数 48.0 dB')
    for (const [reading, scene] of [[44.9, '像安静的房间'], [45, '像窗外的雨声'],
      [55, '像身边的交谈'], [65, '像繁忙的街道'], [75, '像嘈杂的食堂']] as const) {
      status.noiseDb = reading
      await nextTick()
      expect(root.textContent).toContain(scene)
    }
    status.noiseDb = 47.9
    await nextTick()
    expect(root.textContent).toContain('比近期低 0.1 dB')
    status.typicalNoiseDb = null
    await nextTick()
    expect(root.textContent).not.toContain('比近期')
    for (const change of [{ noiseDb: null }, { noiseDb: 62, deviceState: 'OFFLINE' },
      { deviceState: 'ONLINE', calculatedAt: '2026-12-15T00:00:16Z' }]) {
      Object.assign(status, change)
      await nextTick()
      expect(root.textContent).not.toContain('dB')
      expect(root.textContent).not.toContain('像')
    }
  } finally {
    app.unmount()
  }
})
