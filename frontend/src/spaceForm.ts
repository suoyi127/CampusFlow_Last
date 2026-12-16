// 正式库中未核实的教室以空串表示无开放日，不能把空串转换成星期 0。
export function parseOpenDays(value: string): number[] {
  const days = value.split(',').map(day => day.trim()).filter(day => /^[1-7]$/.test(day))
  return [...new Set(days.map(Number))]
}
