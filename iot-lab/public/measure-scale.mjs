// Pick a legible number of labels, aligned to selectable values. Subdivide
// dense imported ranges without making thousands of elements on a small board.
export function scaleTicks([min, max, step]) {
  const count = Math.round((max - min) / step)
  if (!Number.isSafeInteger(count) || count < 1) return []
  const stride = Math.max(1, Math.ceil(count / 72))
  const units = count / stride
  const spacing = [1, 2, 3, 4, 5, 6, 8, 10, 12].find(n => n * 7 >= units) ?? 12
  const ticks = []
  for (let i = 0; i < count; i += stride) {
    const index = i / stride
    ticks.push({
      position: 100 * i / count,
      value: Number((min + step * i).toFixed(6)),
      major: index % spacing === 0 && (count - i) >= spacing * stride * .75,
      medium: index % 5 === 0 || index % spacing === spacing / 2,
    })
  }
  ticks.push({position: 100, value: max, major: true, medium: true})
  return ticks
}
