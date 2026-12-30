import {markerPositions, pigments, readVisual} from '../../world-design-app/public/course-visual.js'

const ns = 'http://www.w3.org/2000/svg'
function node(tag, className, text) {
  const element = document.createElement(tag)
  element.className = className
  if (text) element.textContent = text
  return element
}

// Both the standalone terminal and React use this renderer. It only receives
// validated path commands and writes text as text, even for imported books.
export function coursePicture(card, onSelect) {
  const visual = readVisual(card.visual)
  if (!visual) return null
  const {title, paths, points} = visual
  const figure = node('figure', 'hewan-picture')
  const board = node('div', 'hewan-plate')
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 320 180')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', title)
  svg.setAttribute('stroke', pigments.ink)
  svg.setAttribute('stroke-width', '1.4')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('stroke-linecap', 'round')
  for (const {fill, d} of paths) {
    const path = document.createElementNS(ns,'path')
    path.setAttribute('fill', pigments[fill])
    path.setAttribute('d', d)
    svg.append(path)
  }
  board.append(svg)
  const caption = node('figcaption','hewan-legend')
  const zoom = node('button','hewan-zoom')
  zoom.type = 'button'
  zoom.setAttribute('aria-label','放大示意图 · '+title)
  zoom.setAttribute('aria-haspopup','dialog')
  zoom.append(node('span', 'hewan-plate-index', '图解'), node('span', 'hewan-plate-title', title))
  caption.append(zoom)
  const note = node('div', 'hewan-plate-note')
  note.setAttribute('role','status')
  const keys = [], leaders = []
  const positions = markerPositions(points)
  let expanded, active = 0
  function select(index) {
    const point = points[index]
    active = index
    keys.forEach((button, i) => button.setAttribute('aria-pressed', String(i % points.length === index)))
    leaders.forEach((line,i) => line.classList.toggle('showing',i === index))
    note.replaceChildren(node('b','',point.label),document.createTextNode(point.note))
    onSelect?.(point.label)
    expanded?.highlight(point.label)
  }
  for (const pin of [true, false]) {
    points.forEach(({x,y,label}, i) => {
      const key = node('button', pin?'hewan-spot':'hewan-key')
      key.type = 'button'
      key.append(node('span','',String(i+1)))
      if (pin) {
        const spot = positions[i]
        key.style.left = spot.x/3.2+'%'
        key.style.top = spot.y/1.8+'%'
        const line = document.createElementNS(ns,'path')
        line.setAttribute('d','M '+x+' '+y+' L '+spot.x+' '+spot.y)
        line.classList.add('hewan-leader')
        const dot = document.createElementNS(ns,'circle')
        dot.setAttribute('cx',x)
        dot.setAttribute('cy',y)
        dot.setAttribute('r','2.1')
        dot.setAttribute('fill',pigments.paper)
        svg.append(line,dot)
        leaders.push(line)
        key.setAttribute('aria-label', '看图 · '+label)
        board.append(key)
      } else {
        key.append(document.createTextNode(label))
        caption.append(key)
      }
      key.onclick = () => {
        select(i)
        // A small terminal's scrolling margin can't fit the picture and note.
        const column = figure.closest('#studyExplanation')
        if (!expanded && column && column.clientHeight < figure.offsetHeight + 40) open()
      }
      keys.push(key)
    })
  }
  figure.append(board, caption)
  if (points.length) {
    select(0)
    figure.append(note)
  }
  function open() {
    if (expanded) return
    const dialog = node('dialog','hewan-spread')
    dialog.setAttribute('aria-label','讲解插图 · '+title)
    const close = node('button','hewan-fold','收起图解')
    close.type = 'button'
    close.onclick = () => dialog.close()
    const header = node('div','hewan-spread-heading')
    header.append(node('span','','课堂讲义 · '+title), close)
    const art = node('figure','hewan-spread-art')
    const passage = node('div','hewan-passage')
    const lines = [['h4',card.title],['p',card.body],['p',card.example]].map(([tag,text])=>{
      const el = node(tag, '', text)
      passage.append(el)
      return {el,text}
    })
    expanded = {
      highlight(label) {
        for (const {el,text} of lines) {
          const at = text.indexOf(label)
          if (at < 0) el.textContent = text
          else el.replaceChildren(text.slice(0,at), node('mark','',label), text.slice(at+label.length))
        }
      },
    }
    figure.style.minHeight = figure.offsetHeight+'px'
    art.append(board,caption)
    if (points.length) {
      art.append(note)
      expanded.highlight(points[active].label)
    }
    dialog.append(header,art,passage)
    figure.append(dialog)
    dialog.onclose = () => {
      figure.append(...art.children)
      dialog.remove()
      figure.style.minHeight = ''
      expanded = null
      zoom.focus({preventScroll:true})
    }
    dialog.showModal()
    if (points.length) keys[active].focus({preventScroll:true})
  }
  zoom.onclick = open
  svg.onclick = open
  return figure
}
