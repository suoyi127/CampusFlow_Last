import { describe, expect, it } from 'vitest'
import { account } from './api'
import { campusOrigin, filters, queryString, detailOrigin } from './filters'

describe('地图起点与查询', () => {
  it('详情优先保留链接携带的有效起点，缺失或非法则回退当前起点', () => {
    expect(detailOrigin({ latitude: '30.1', longitude: '120.2' })).toEqual({ latitude: 30.1, longitude: 120.2 })
    expect(detailOrigin({ latitude: '91', longitude: '120' })).toEqual({ latitude: filters.latitude, longitude: filters.longitude })
    expect(detailOrigin({ latitude: '', longitude: '' })).toEqual({ latitude: filters.latitude, longitude: filters.longitude })
  })
  it('地图与列表使用同一页且可查询第 100 条之后的空间', () => {
    const query = new URLSearchParams(queryString(6))
    expect(query.get('pageSize')).toBe('20')
    expect(query.get('page')).toBe('6')
  })
  it('切换账号和登出时重置位置与筛选', () => {
    account.value = { id: 1, username: 'first', role: 'USER', enabled: true }
    filters.latitude = 30
    filters.name = '旧房间'
    filters.facilities.push('AC')
    account.value = { ...account.value, id: 2, username: 'second' }
    expect(filters).toMatchObject({ ...campusOrigin, name: '', facilities: [] })
    filters.longitude = 120
    account.value = null
    expect(filters.longitude).toBe(campusOrigin.longitude)
  })
})
