// This is the complete drawing vocabulary shared by the players. A course
// never supplies HTML, a network location, CSS, device commands or SVG markup.
export const pigments = Object.freeze({
  none: 'none', ink: '#23464a', teal: '#268579', mint: '#9ad5b5',
  gold: '#e7a343', sand: '#f6d99e', coral: '#d76d4b', sky: '#7fbfd3',
  blue: '#416e99', violet: '#9885bc', paper: '#fff8e3',
})

export function shortLine(value, max) {
  if (typeof value !== 'string' || /[<>\u0000-\u001f\u007f]|(?:https?|data|javascript):/i.test(value)) return ''
  const text = value.trim()
  return text.length <= max ? text : ''
}

// Canonicalise common shorthand before export. All clients, including the
// native player, receive the same explicit absolute, bounded coordinates.
const arity = {M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, Z: 0}
function contour(d) {
  if (typeof d !== 'string' || d.length > 512 || !/^\s*M[MLHVQCZ0-9.,\s]+$/.test(d)) return null
  const tokens = d.replace(/([MLHVQCZ])/g, ' $1 ').trim().split(/[\s,]+/)
  const out = []
  let at = 0, op, x, y, startX, startY, drawn = false
  while (at < tokens.length) {
    if (Object.hasOwn(arity, tokens[at])) op = tokens[at++]
    if (!op) return null
    if (op === 'Z') {
      if (!drawn) return null
      out.push('Z')
      x = startX
      y = startY
      op = null
      continue
    }
    const args = []
    for (let i = 0; i < arity[op]; i++) {
      const t = tokens[at++]
      const limit = op === 'V' || i % 2 ? 180 : 320
      if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(t) || Number(t) > limit) return null
      args.push(Number(t))
    }
    if (op === 'H') args.push(y)
    if (op === 'V') args.unshift(x)
    x = args.at(-2)
    y = args.at(-1)
    out.push(op === 'H' || op === 'V' ? 'L' : op, ...args)
    if (op === 'M') {
      startX = x
      startY = y
      op = 'L'
    } else drawn = true
  }
  const result = out.join(' ')
  return drawn && result.length <= 512 ? result : null
}

export function readVisual(raw) {
  const title = shortLine(raw?.title, 36)
  if (!title || !Array.isArray(raw.paths) || raw.paths.length < 2 || raw.paths.length > 36) return null
  const paths = []
  let budget = 6400
  for (const item of raw.paths) {
    const d = contour(item?.d)
    if (!d || typeof item.fill !== 'string' || !Object.hasOwn(pigments, item.fill)) return null
    budget -= d.length
    if (budget < 0) return null
    paths.push({fill: item.fill, d})
  }
  const points = []
  for (const item of Array.isArray(raw.points) ? raw.points.slice(0, 3) : []) {
    const label = shortLine(item?.label, 14)
    const note = shortLine(item?.note, 86)
    const {x, y} = item ?? {}
    if (!label || !note || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 320 || y < 0 || y > 180) continue
    if (points.some(p => p.label === label || Math.hypot(p.x - x, p.y - y) < 33)) continue
    points.push({x, y, label, note})
  }
  return {title, paths, points}
}

// Reserve the clear strip above a drawing for short names, when there is one.
// The canonical path coordinates include curve control points. Their bounds
// therefore err on the side of leaving the authored drawing alone.
function marginLabels(points, paths) {
  if (!points.length || !paths.length) return null
  let top = Math.min(...points.map(p => p.y))
  for (const {d} of paths) {
    const backdrop = d.match(/^M 0 0 L 320 0 L 320 ([\d.]+) L 0 \1 Z$/)
    if (backdrop) top = Math.min(top, Number(backdrop[1]))
    else {
      const coords = d.match(/[\d.]+/g)
      for (let i = 1; i < coords.length; i += 2) top = Math.min(top, Number(coords[i]))
    }
    if (top < 60) return null
  }
  const places = []
  for (const p of points) {
    const half = 10 + p.label.length * 8
    if (half > 60 || p.x < half || p.x > 320 - half ||
        places.some((q,i) => Math.abs(q.x - p.x) < half + 10 + points[i].label.length * 8)) return null
    places.push({x:p.x, y:Math.min(55, top * .62), named:true})
  }
  return places
}

// Choose the side of the subject with room for the number. Never change the
// authored anchor or write layout hints back into the exported lesson.
export function markerPositions(points, paths = []) {
  const labels = marginLabels(points, paths)
  if (labels) return labels
  const markers = []
  for (const p of points) {
    const left = p.x < 160 ? -1 : 1
    const up = p.y < 90 ? -1 : 1
    const directions = [[0,up],[left,up],[-left,up],[left,0],[-left,0],[0,-up],[left,-up],[-left,-up]]
    let best, score = -Infinity
    for (const [a,b] of directions) {
      const length = 35 / Math.hypot(a,b)
      const x = Math.max(18, Math.min(302, p.x + a*length))
      const y = Math.max(18, Math.min(162, p.y + b*length))
      const distance = q => Math.hypot(q.x-x, q.y-y)
      const clearance = Math.min(34, ...points.map(distance), ...markers.map(m=>distance(m)-15))
      if (clearance > score) {
        score = clearance
        best = {x,y}
      }
    }
    markers.push(best)
  }
  return markers
}
