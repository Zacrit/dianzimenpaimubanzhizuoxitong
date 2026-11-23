// 预览内可视化编辑：拖拽元素改位置、双击文字直接改内容
// 依赖 satori 以 embedFont:false 输出的内联 SVG（含真实 <text> 与 <image>）

const SVG_NS = 'http://www.w3.org/2000/svg'
let dragState = null
let selectedKey = null
let ctx = null

// tech-card 布局中的静态装饰文字（不参与拖拽/编辑）
const STATIC_TEXTS = new Set(['TECH CONFIG', 'NO. ', 'ESPORTS · TECHNOLOGY'])

// 与 buildTree 的深度优先顺序一致的文字目标
function buildTextTargets(config) {
  const isCard = config.layout === 'tech-card'
  const pushGlobal = (key, text, xField, yField, meta = {}) =>
    ({ key, text: text || '', scope: 'global', xField, yField, nodes: [], bbox: null, ...meta })
  const pushItem = (key, text, row, part, meta = {}) =>
    ({ key, text: text || '', scope: 'item', row, part, nodes: [], bbox: null, ...meta })

  const machine = pushGlobal('machine', config.machineNo, 'machineX', 'machineY', { type: 'machineNo' })
  const title = pushGlobal('title', config.roomName, 'titleX', 'titleY', { type: 'roomName' })
  const subtitle = pushGlobal('subtitle', config.subtitle, 'subtitleX', 'subtitleY', { type: 'subtitle' })
  const itemTargets = []
  config.items.forEach((it, i) => {
    itemTargets.push(pushItem(`label-${i}`, it.label, i, 'label', { type: 'itemLabel' }))
    itemTargets.push(pushItem(`value-${i}`, it.value, i, 'value', { type: 'itemValue' }))
  })

  // tech-card：机号在顶部；其他布局：机号在底部
  return isCard
    ? [machine, title, subtitle, ...itemTargets]
    : [title, subtitle, ...itemTargets, machine]
}

// 确保每个 item 都有独立偏移结构（兼容旧数据）
function ensureOffsets(config) {
  ;(config.items || []).forEach((it) => {
    if (!it.offsets) it.offsets = {}
    ;['icon', 'label', 'value'].forEach((p) => {
      if (!it.offsets[p]) it.offsets[p] = { x: 0, y: 0 }
    })
  })
}

// 读取目标当前独立偏移
function getOffset(config, target) {
  if (target.scope === 'item') {
    const o = config.items[target.row].offsets[target.part]
    return { x: o.x || 0, y: o.y || 0 }
  }
  if (target.scope === 'media') {
    return { x: (config.media && config.media.x) || 0, y: (config.media && config.media.y) || 0 }
  }
  return {
    x: Number(config.typography[target.xField]) || 0,
    y: Number(config.typography[target.yField]) || 0
  }
}

// 写入目标偏移
function setOffset(config, target, x, y) {
  if (target.scope === 'item') {
    const o = config.items[target.row].offsets[target.part]
    o.x = x
    o.y = y
  } else if (target.scope === 'media') {
    if (!config.media) config.media = { type: null, src: null, cover: null }
    config.media.x = Math.min(300, Math.max(-300, Math.round(x)))
    config.media.y = Math.min(400, Math.max(0, Math.round(y)))
  } else {
    config.typography[target.xField] = x
    config.typography[target.yField] = y
  }
}

function numAttr(node, name) {
  return Number(node.getAttribute(name)) || 0
}

// 解析 satori 输出的 matrix(a,b,c,d,tx,ty)，取平移分量
function parseTranslate(node) {
  const t = node.getAttribute('transform')
  if (!t) return { tx: 0, ty: 0 }
  const m = t.match(/matrix\(([^)]+)\)/)
  if (m) {
    const p = m[1].split(',').map(Number)
    if (p.length === 6) return { tx: p[4] || 0, ty: p[5] || 0 }
  }
  return { tx: 0, ty: 0 }
}

// text 的 y 是基线，向上回溯一个字高得到顶部
function bboxFromTextNodes(nodes) {
  if (!nodes.length) return null
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  nodes.forEach((n) => {
    const x = numAttr(n, 'x'), y = numAttr(n, 'y')
    const w = numAttr(n, 'width'), h = numAttr(n, 'height')
    const { tx, ty } = parseTranslate(n)
    x0 = Math.min(x0, x + tx)
    y0 = Math.min(y0, y - h + ty)
    x1 = Math.max(x1, x + w + tx)
    y1 = Math.max(y1, y + ty)
  })
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

// 24×24 的图标在 48×48 容器内居中，外扩 12 得到容器热区（含 transform 偏移）
function iconBbox(img, boxSize) {
  const { tx, ty } = parseTranslate(img)
  const box = boxSize || 48
  const innerW = numAttr(img, 'width') || box * 0.5
  const innerH = numAttr(img, 'height') || box * 0.5
  const cx = numAttr(img, 'x') + tx + innerW / 2
  const cy = numAttr(img, 'y') + ty + innerH / 2
  return { x: cx - box / 2, y: cy - box / 2, width: box, height: box }
}

function getScale() {
  const rect = ctx.svgEl.getBoundingClientRect()
  const base = Number(ctx.svgEl.getAttribute('width')) || 800
  return rect.width / base
}

function writeText(t, val) {
  const c = ctx.config
  if (t.type === 'roomName') c.roomName = val
  else if (t.type === 'subtitle') c.subtitle = val
  else if (t.type === 'machineNo') c.machineNo = val
  else if (t.type === 'itemLabel') c.items[t.row].label = val
  else if (t.type === 'itemValue') c.items[t.row].value = val
}

function makeHitRect(target) {
  const r = document.createElementNS(SVG_NS, 'rect')
  const b = target.bbox
  r.setAttribute('x', b.x)
  r.setAttribute('y', b.y)
  r.setAttribute('width', b.width)
  r.setAttribute('height', b.height)
  r.setAttribute('class', 'editor-hit' + (target.key === selectedKey ? ' selected' : ''))
  r.dataset.key = target.key
  r.addEventListener('pointerdown', (e) => startDrag(e, target))
  r.addEventListener('dblclick', (e) => startEdit(e, target))
  return r
}

function startDrag(e, target) {
  e.preventDefault()
  e.stopPropagation()
  selectedKey = target.key
  ctx.svgEl.querySelectorAll('.editor-hit').forEach((n) =>
    n.classList.toggle('selected', n.dataset.key === selectedKey))
  const base = getOffset(ctx.config, target)
  dragState = {
    target,
    startX: e.clientX,
    startY: e.clientY,
    baseX: base.x || 0,
    baseY: base.y || 0,
    scale: getScale()
  }
}

function startEdit(e, target) {
  if (target.isIcon || target.scope === 'media') return
  const b = target.bbox
  if (!b) return
  const svgRect = ctx.svgEl.getBoundingClientRect()
  const stageRect = ctx.stageEl.getBoundingClientRect()
  const scale = getScale()
  const fontSize = target.nodes.length ? numAttr(target.nodes[0], 'height') : 16

  const input = document.createElement('input')
  input.type = 'text'
  input.className = 'editor-input'
  input.value = target.text
  input.style.left = svgRect.left - stageRect.left + b.x * scale + 'px'
  input.style.top = svgRect.top - stageRect.top + b.y * scale + 'px'
  input.style.width = Math.max(b.width * scale + 28, 70) + 'px'
  input.style.height = b.height * scale + 10 + 'px'
  input.style.fontSize = fontSize * scale + 'px'
  let done = false
  const finish = (save) => {
    if (done) return
    done = true
    if (save) {
      writeText(target, input.value)
      ctx.onCommit()
    }
    input.remove()
  }
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') finish(true)
    else if (ev.key === 'Escape') finish(false)
  })
  input.addEventListener('blur', () => finish(true))
  ctx.stageEl.appendChild(input)
  requestAnimationFrame(() => { input.focus(); input.select() })
}

// window 级监听只注册一次，拖拽状态在重渲染后仍保持
if (typeof window !== 'undefined') {
  window.addEventListener('pointermove', (e) => {
    if (!dragState) return
    const dx = (e.clientX - dragState.startX) / dragState.scale
    const dy = (e.clientY - dragState.startY) / dragState.scale
    const t = dragState.target
    setOffset(ctx.config, t, Math.round(dragState.baseX + dx), Math.round(dragState.baseY + dy))
    ctx.onChange(t)
  })
  window.addEventListener('pointerup', () => {
    if (dragState) {
      dragState = null
      ctx.onCommit()
    }
  })
  // 拖拽过程中阻止文本选择与图片原生拖拽，避免覆盖指针拖拽
  window.addEventListener('selectstart', (e) => { if (dragState) e.preventDefault() })
  window.addEventListener('dragstart', (e) => {
    if (ctx && ctx.stageEl && ctx.stageEl.contains(e.target)) e.preventDefault()
  })
}

export function attachEditor({ svgEl, stageEl, config, onChange, onCommit }) {
  ctx = { svgEl, stageEl, config, onChange, onCommit }
  ensureOffsets(config)

  // 文字目标：按顺序消费 <text> 完成分组（tech-card 先过滤静态装饰文字）
  const textTargets = buildTextTargets(config)
  const isCard = config.layout === 'tech-card'
  const textEls = [...svgEl.querySelectorAll('text')].filter(
    (n) => !isCard || !STATIC_TEXTS.has(n.textContent)
  )
  let cursor = 0
  for (const t of textTargets) {
    if (!t.text) continue
    const group = []
    let acc = ''
    while (cursor < textEls.length) {
      const node = textEls[cursor]
      group.push(node)
      acc += node.textContent
      cursor++
      if (acc === t.text) break
      if (!t.text.startsWith(acc)) {
        console.warn('预览编辑：文本匹配异常', t.key)
        break
      }
    }
    t.nodes = group
    t.bbox = bboxFromTextNodes(group)
  }

  // 图标目标：每个 <image> 对应一行图标（逐元素独立偏移）；media-card 布局下大图为媒体区，单独作为可拖拽目标
  const allImages = [...svgEl.querySelectorAll('image')]
  const isMediaCard = config.layout === 'media-card'
  let mediaImg = null
  if (isMediaCard) {
    mediaImg = allImages.find((img) => (numAttr(img, 'width') || 0) > 100)
  }
  const iconTargets = allImages
    .filter((img) => img !== mediaImg)
    .map((img, i) => ({
      key: `icon-${i}`,
      isIcon: true,
      scope: 'item',
      row: i,
      part: 'icon',
      nodes: [img],
      bbox: iconBbox(img, config.typography.iconSize)
    }))

  // 媒体区热区（上媒体下配置布局）：按媒体区尺寸/位置构造
  let mediaTarget = null
  if (isMediaCard) {
    const m = config.media || {}
    mediaTarget = {
      key: 'media',
      scope: 'media',
      nodes: [],
      bbox: { x: m.x || 0, y: m.y || 0, width: m.width || 800, height: m.height || 438 }
    }
  }

  // 移除旧热区层后重建
  svgEl.querySelectorAll('.editor-layer').forEach((n) => n.remove())
  const layer = document.createElementNS(SVG_NS, 'g')
  layer.setAttribute('class', 'editor-layer')
  if (mediaTarget) layer.appendChild(makeHitRect(mediaTarget))
  iconTargets.forEach((t) => layer.appendChild(makeHitRect(t)))
  textTargets.forEach((t) => { if (t.bbox) layer.appendChild(makeHitRect(t)) })
  svgEl.appendChild(layer)

  // 禁止 SVG 图片原生拖拽，保证指针拖拽元素时浏览器不进入图片拖拽
  svgEl.querySelectorAll('image').forEach((img) => img.setAttribute('draggable', 'false'))
}

export function clearSelection() {
  selectedKey = null
}
