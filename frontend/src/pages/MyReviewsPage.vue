<script setup lang="ts">
import { ref } from 'vue'
import { api } from '../api'
import type { Page } from '../types'
import { formatTime } from '../types'
import type { MySpaceReview, ReviewView } from '../reviewTypes'
import { reviewStatusNames, reviewStatusColors } from '../reviewTypes'
import { usePolling } from '../usePolling'
import ReviewEditor from '../components/ReviewEditor.vue'
const result = ref<Page<ReviewView> | null>(null)
const filter = ref('')
// 分页器始终指向已展示的列表，翻页或回退失败时仍保留用户选择的重试目标。
const page = ref(1)
let requestedPage: number | undefined
let requestId = 0
const failedPage = ref<number | null>(null)
const opened = ref(false)
const selected = ref<ReviewView | null>(null)
const { loading, error, refresh } = usePolling(async signal => {
  const id = ++requestId
  const status = filter.value
  // 主动翻页目标只消费一次。轮询和保存后的刷新始终读取当前展示页。
  const requested = requestedPage
  requestedPage = undefined
  let target = requested ?? page.value
  try {
    // 只提交有效页。每次回退严格减小页码，连续撤回时也能收敛到首页。
    while (!signal.aborted) {
      const response = await api<Page<ReviewView>>(`/user/reviews?status=${status}&page=${target}&pageSize=10`, { signal })
      if (signal.aborted || status !== filter.value) return
      const last = Math.max(1, Math.ceil(response.total / 10))
      if (target > last) { target = last; continue }
      if (requested !== undefined || failedPage.value === target) failedPage.value = null
      page.value = target
      result.value = response
      return
    }
  } catch (failure) {
    // 被抢占的请求不能恢复旧目标，超时失败仍可手动重试。
    if (requested !== undefined && id === requestId && (!signal.aborted || signal.reason?.name !== 'AbortError'))
      failedPage.value = requested
    throw failure
  }
})
function edit(review: ReviewView) { selected.value = { ...review }; opened.value = true }
function saved(review: ReviewView) { selected.value = review; void refresh() }
function reloaded(value: MySpaceReview) { selected.value = value.review }
function changeFilter() {
  result.value = null
  failedPage.value = null
  page.value = 1
  void refresh()
}
function changePage(next: number) {
  if (next === page.value) return
  failedPage.value = null
  requestedPage = next
  void refresh()
}
function retry() {
  // refresh 同步置为加载中，阻止按钮禁用状态渲染前的第二次点击。
  if (loading.value) return
  requestedPage = failedPage.value ?? undefined
  void refresh()
}
</script>

<template>
  <div class="page-heading"><div><div class="eyebrow">用户 / MY REVIEWS</div><h1>我的评价</h1><p class="muted">管理你对学习空间的评分，查看审核状态与原因。</p></div><el-select v-model="filter" class="review-filter" @change="changeFilter"><el-option label="全部状态" value="" /><el-option v-for="(name,key) in reviewStatusNames" :key="key" :value="key" :label="name" /></el-select></div>
  <el-alert v-if="error || failedPage !== null" type="error" :title="error || `第 ${failedPage} 页加载失败`" :closable="false"><el-button text :loading="loading" :disabled="loading" @click="retry">重试</el-button></el-alert>
  <p v-if="loading && !result" class="muted">正在加载…</p><el-empty v-if="result && !result.total" description="此状态下暂无评价，可前往空间详情提交" />
  <article v-for="review in result?.items" :key="review.id" class="panel detail-panel"><div class="review-item-heading"><h2>{{ review.spaceName }}<small v-if="!review.spaceEnabled" class="muted"> · 已停用</small></h2><el-tag :type="reviewStatusColors[review.status]">{{ reviewStatusNames[review.status] }}</el-tag></div><p>环境 {{ review.environmentScore }} / 5 · 设施 {{ review.facilityScore }} / 5</p><p class="review-content">{{ review.content || '未填写文字说明' }}</p><p v-if="review.reviewReason" class="review-reason">最近审核原因：{{ review.reviewReason }}</p><div class="review-item-heading"><span class="muted">更新 {{ formatTime(review.updatedAt) }}</span><el-button @click="edit(review)">{{ review.spaceEnabled ? '修改 / 管理' : '查看 / 撤回' }}</el-button></div></article>
  <el-pagination v-if="result && result.total > 10" :current-page="page" :page-size="10" :total="result.total" layout="prev, pager, next" @current-change="changePage" />
  <el-dialog class="cf-dialog" append-to-body v-model="opened" :title="selected?.spaceName + ' · 我的评价'" width="min(620px,94vw)"><ReviewEditor v-if="opened && selected" :space-id="selected.spaceId" :review="selected" :space-enabled="selected.spaceEnabled" @saved="saved" @reloaded="reloaded" /></el-dialog>
</template>
