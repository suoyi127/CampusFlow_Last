import { expect, it } from 'vitest'
import { parseOpenDays } from './spaceForm'

it('初始化教室没有隐藏的星期 0', () => {
  expect(parseOpenDays('')).toEqual([])
  expect(parseOpenDays(' ,0,1, 2,2,7,8,1.5,')).toEqual([1, 2, 7])
})
