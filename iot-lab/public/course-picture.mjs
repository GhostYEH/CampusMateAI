import {markerPositions, pigments, readVisual} from '../../world-design-app/public/course-visual.js'

const ns = 'http://www.w3.org/2000/svg'
function node(tag, className, text) {
  const element = document.createElement(tag)
  element.className = className
  if (text) element.textContent = text
  return element
}

function vector(tag, attrs, ...children) {
  const el = document.createElementNS(ns, tag)
  for (const [name,value] of Object.entries(attrs)) el.setAttribute(name, value)
  el.append(...children)
  return el
}

const motifs = {
  compass: 'M12 0v3m0 18v3M0 12h3m18 0h3M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M12 2l2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3ZM12 2v20M2 12h20',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5m0-11 6 6m4 4 6 6',
  close: 'M5 5l14 14M5 19 19 5',
  pigment: 'M12 2C10 6 5 10 5 15a7 7 0 1 0 14 0c0-5-5-9-7-13ZM12 6v12a4 4 0 0 0 4-4c0-2-3-6-4-8Z',
}
function icon(name) {
  return vector('svg', {viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':name === 'compass' ? 1 : 1.7,
    'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':true}, vector('path', {d:motifs[name]}))
}
function tool(className, name, text) {
  const button = node('button',className)
  button.type = 'button'
  button.title = text
  button.append(icon(name),node('span','',text))
  return button
}

// The pigments are local to the reader. Raw paths, their order and anchor
// coordinates stay intact, including when switching back to the course colours.
const washes = {
  ink:['#315263','#11242d'], teal:['#4aab9a','#14565c'], mint:['#b7dec0','#509d90'],
  gold:['#ffda83','#c18241'], sand:['#fcdfa4','#ac8355'], coral:['#ff9b6d','#bf5944'],
  sky:['#215367','#2c666f'], blue:['#74bfdf','#3c709b'], violet:['#c0addf','#715594'], paper:['#fffde8','#d0d6be'],
}
let serial = 0
function drawing(title, paths) {
  const id = 'hewan-plate-' + ++serial + '-'
  const defs = vector('defs', {})
  const svg = vector('svg', {viewBox:'0 0 320 180', role:'img', 'aria-label':title,
    'stroke-linejoin':'round', 'stroke-linecap':'round'}, defs)
  const hatch = vector('pattern',{id:id+'lines', width:4, height:4, patternUnits:'userSpaceOnUse'},
    vector('path',{d:'M0 4L4 0M-1 1L1 -1M3 5L5 3',stroke:'#fff9e0','stroke-opacity':.26,'stroke-width':.4}))
  defs.append(hatch)
  const used = new Set()
  for (const {fill,d} of paths) {
    if (fill !== 'none' && !used.has(fill)) {
      const [light,dark] = washes[fill]
      defs.append(vector('linearGradient',{id:id+fill, x1:'10%',y1:'0%',x2:'26%',y2:'100%'},
        vector('stop',{offset:0,'stop-color':light}), vector('stop',{offset:1,'stop-color':dark})))
      used.add(fill)
    }
    const shape = vector('path',{d,fill:pigments[fill],class:'hewan-contour'})
    // Edge-to-edge scenery fades into the live view. Never cut out a
    // similarly coloured object in the drawing or modify the course data.
    const strip = d.match(/^M 0 ([\d.]+) L 320 \1 L 320 ([\d.]+) L 0 \2 Z$/)
    const edge = strip && (+strip[1] === 0 || +strip[2] === 180)
    if (edge && (fill === 'sky' || fill === 'paper') && +strip[2]-strip[1] >= 90) {
      shape.classList.add('hewan-wash')
    } else if (edge) shape.classList.add('hewan-edge')
    if (fill !== 'none') shape.style.setProperty('--wash', 'url(#'+id+fill+')')
    else svg.append(vector('path',{d,fill:'none',class:edge?'hewan-outline hewan-edge':'hewan-outline'}))
    svg.append(shape)
    if (fill !== 'none' && fill !== 'sky' && fill !== 'paper') {
      svg.append(vector('path',{d,fill:'url(#'+id+'lines)',stroke:'none',class:edge?'hewan-hatching hewan-edge':'hewan-hatching'}))
    }
  }
  return svg
}

// Shared by the standalone terminal and React. Only validated geometry is
// drawn. All course text goes through textContent, never HTML or SVG markup.
export function coursePicture(card, onSelect) {
  const visual = readVisual(card.visual)
  if (!visual) return null
  const {title, paths, points} = visual
  const figure = node('figure','hewan-picture')
  const board = node('div','hewan-plate')
  const svg = drawing(title, paths)
  board.append(svg)
  const heading = node('div','hewan-rail')
  const zoom = tool('hewan-zoom','expand','放大')
  zoom.setAttribute('aria-label','放大示意图 · '+title)
  zoom.setAttribute('aria-haspopup','dialog')
  const pigment = tool('hewan-pigment','pigment','原色')
  pigment.setAttribute('aria-label','显示课包原色')
  pigment.setAttribute('aria-pressed','false')
  pigment.onclick = () => {
    const original = board.classList.toggle('hewan-original')
    pigment.setAttribute('aria-pressed',String(original))
  }
  heading.append(icon('compass'), node('span','hewan-plate-title', title), pigment, zoom)
  const caption = node('figcaption','hewan-legend')
  const note = node('div','hewan-plate-note')
  note.setAttribute('role','status')
  const keys = [], leaders = []
  const positions = markerPositions(points, paths)
  let expanded, active = 0
  function select(index) {
    const point = points[index]
    active = index
    keys.forEach((button, i) => button.setAttribute('aria-pressed', String(i % points.length === index)))
    leaders.forEach((line,i) => line.classList.toggle('showing',i === index))
    note.textContent = point.note
    onSelect?.(point.label)
    expanded?.highlight(point.label)
  }
  for (const pin of [true, false]) {
    points.forEach(({x,y,label}, i) => {
      const key = node('button', pin?'hewan-spot':'hewan-key')
      key.type = 'button'
      key.append(node('span','',String(i+1).padStart(2,'0')))
      if (pin) {
        const spot = positions[i]
        if (spot.named) key.append(node('em','hewan-callout',label))
        key.style.left = spot.x/3.2+'%'
        key.style.top = spot.y/1.8+'%'
        key.style.maxWidth = Math.min(spot.x,320-spot.x)/1.6+'%'
        const line = vector('path',{d:'M '+x+' '+y+' L '+spot.x+' '+spot.y,class:'hewan-leader'})
        svg.append(vector('path',{d:line.getAttribute('d'),class:'hewan-outline'}),line,
          vector('circle',{cx:x,cy:y,r:2,class:'hewan-anchor'}))
        leaders.push(line)
        key.setAttribute('aria-label','看图 · '+label)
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
  figure.append(heading,board)
  if (points.length) {
    select(0)
    figure.append(caption,note)
  }
  function open() {
    if (expanded) return
    const dialog = node('dialog','hewan-spread')
    dialog.setAttribute('aria-label','讲解插图 · '+title)
    const close = tool('hewan-fold','close','收起图解')
    close.setAttribute('aria-label','收起图解')
    close.onclick = () => dialog.close()
    const art = node('figure','hewan-spread-art')
    const passage = node('div','hewan-passage')
    const lines = [['h4',card.title],['p',card.body],['p',card.example]].map(([tag,text])=>{
      const el = node(tag,'',text)
      passage.append(el)
      return {el,text}
    })
    const guide = node('img','hewan-guide')
    guide.alt = '河羽'
    guide.src = '/assets/campus/heyu/Heyu.svg'
    const example = node('div','hewan-example')
    example.append(guide,lines[2].el)
    passage.append(example)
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
    zoom.replaceWith(close)
    art.append(board)
    if (points.length) {
      art.append(caption,note)
      expanded.highlight(points[active].label)
    }
    const content = node('div','hewan-closeup')
    content.append(art,passage)
    dialog.append(heading,content)
    dialog.onkeydown = event => {
      if (!points.length || event.altKey || event.ctrlKey || event.metaKey) return
      let index
      if (event.key === 'ArrowRight') index = (active+1) % points.length
      else if (event.key === 'ArrowLeft') index = (active+points.length-1) % points.length
      else if (/^[1-3]$/.test(event.key)) index = Number(event.key)-1
      if (index === undefined || index >= points.length) return
      event.preventDefault()
      event.stopPropagation()
      select(index)
      keys[index].focus({preventScroll:true})
      if (content.scrollHeight > content.clientHeight) content.scrollTop = 0
    }
    figure.append(dialog)
    dialog.onclose = () => {
      close.replaceWith(zoom)
      figure.append(heading,...art.children)
      dialog.remove()
      figure.style.minHeight = ''
      expanded = null
      zoom.focus({preventScroll:true})
      // In the terminal's short scroll pane, return to the drawing itself.
      const column = figure.closest('#studyExplanation')
      if (column && column.scrollHeight > column.clientHeight) {
        const pane = column.getBoundingClientRect()
        const picture = board.getBoundingClientRect()
        if (picture.bottom > pane.bottom || picture.top < pane.top) {
          column.scrollTop += Math.max(picture.bottom - pane.bottom, heading.getBoundingClientRect().top - pane.top)
        }
      }
    }
    dialog.showModal()
    if (points.length) keys[active].focus({preventScroll:true})
    content.scrollTop = 0
  }
  zoom.onclick = open
  svg.onclick = () => { if (!expanded) open() }
  return figure
}
