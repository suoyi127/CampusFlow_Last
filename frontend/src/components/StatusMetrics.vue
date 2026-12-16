<script setup lang="ts">
import { computed } from 'vue'
import type { SpaceStatus } from '../types'
import { formatTime, metricIsRecent } from '../types'
const props = defineProps<{ status: SpaceStatus; elapsed: number }>()
function recent(time: string | null, state: string) {
  return metricIsRecent(props.status, time, state, props.elapsed)
}
const peopleValid = computed(() => recent(props.status.peopleUpdatedAt, props.status.peopleState))
const latestNoise = computed(() => {
  const s = props.status
  if (s.source !== 'HARDWARE' || s.deviceState !== 'ONLINE' || !recent(s.noiseUpdatedAt, s.noiseState)) return null
  return typeof s.noiseDb === 'number' && s.noiseDb >= 0 && s.noiseDb <= 120 ? s.noiseDb : null
})
// 与 Android 和服务端 quietLevel 的五档边界一致，仅类比音量。
const scene = computed(() => {
  const db = latestNoise.value
  if (db === null) return null
  if (db < 45) return '像安静的房间'
  if (db < 55) return '像窗外的雨声'
  if (db < 65) return '像身边的交谈'
  return db < 75 ? '像繁忙的街道' : '像嘈杂的食堂'
})
const comparison = computed(() => {
  const baseline = props.status.typicalNoiseDb
  if (latestNoise.value === null || typeof baseline !== 'number' || !Number.isFinite(baseline)
    || baseline < 0 || baseline > 120) return null
  const delta = latestNoise.value - baseline
  if (Math.abs(delta) < 0.05) return '与近期持平'
  return `比近期${delta > 0 ? '高' : '低'} ${Math.abs(delta).toFixed(1)} dB`
})
</script>

<template>
  <div class="metrics">
    <div><small>当前人数</small><strong>{{ peopleValid ? `${status.currentPeople} / ${status.capacity}` : '暂无近期数据' }}</strong><span>{{ peopleValid ? `拥挤率 ${Math.round((status.occupancyRate ?? 0) * 100)}%` : status.peopleState === 'INVALID' ? '记录异常无效' : '人数未知' }}</span></div>
    <div>
      <small>环境声音</small>
      <strong>{{ scene ?? (status.deviceState === 'OFFLINE' ? '设备离线' : status.noiseState === 'INVALID' ? '读数异常' : '暂无数据') }}</strong>
      <span v-if="latestNoise !== null">约 {{ latestNoise.toFixed(1) }} dB<template v-if="comparison"> · {{ comparison }}</template></span>
      <span v-if="comparison">近期中位数 {{ status.typicalNoiseDb?.toFixed(1) }} dB · 安静等级 {{ status.quietLevel ?? '未知' }} / 5</span>
    </div>
  </div>
  <div class="timestamps"><span>人数更新 {{ formatTime(status.peopleUpdatedAt) }}</span><span>噪声更新 {{ formatTime(status.noiseUpdatedAt) }}</span></div>
</template>
