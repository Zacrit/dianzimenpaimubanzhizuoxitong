import { el } from './shared.js'

// 24×24 线条风格图标，统一描边
const R = (x, y, width, height, rx) => el('rect', { x, y, width, height, rx, ry: rx })
const L = (x1, y1, x2, y2) => el('line', { x1, y1, x2, y2 })
const C = (cx, cy, r) => el('circle', { cx, cy, r })
const P = (d) => el('path', { d })

const ICON_SHAPES = {
  cpu: [
    R(6, 6, 12, 12, 1),
    R(9.5, 9.5, 5, 5, 0.5),
    L(9, 6, 9, 3), L(15, 6, 15, 3),
    L(9, 18, 9, 21), L(15, 18, 15, 21),
    L(6, 9, 3, 9), L(6, 15, 3, 15),
    L(18, 9, 21, 9), L(18, 15, 21, 15)
  ],
  gpu: [
    R(2, 7, 20, 10, 1),
    C(8, 12, 3),
    C(15, 10, 0.7), C(18, 10, 0.7),
    R(14, 17, 6, 1.6, 0.4)
  ],
  ram: [
    R(2, 8, 20, 8, 1),
    C(6, 12, 0.8), C(10, 12, 0.8), C(14, 12, 0.8),
    L(5, 16, 5, 18), L(8, 16, 8, 18), L(11, 16, 11, 18),
    L(14, 16, 14, 18), L(17, 16, 17, 18)
  ],
  monitor: [
    R(2, 4, 20, 13, 1.5),
    L(12, 17, 12, 21),
    L(8, 21, 16, 21)
  ],
  keyboard: [
    R(2, 6, 20, 12, 2),
    L(6, 10, 18, 10),
    L(6, 13, 18, 13),
    L(9, 16, 15, 16)
  ],
  headset: [
    P('M4 13a8 8 0 0 1 16 0'),
    R(3, 13, 3, 5, 1),
    R(18, 13, 3, 5, 1),
    P('M20 17v2a2 2 0 0 1-2 2h-2')
  ],
  mouse: [
    R(7, 2, 10, 20, 5),
    L(12, 2, 12, 7),
    L(12, 8, 12, 10)
  ],
  disk: [
    R(3, 4, 18, 16, 2),
    C(12, 12, 4),
    C(12, 12, 1),
    C(17, 8, 0.7), C(17, 11, 0.7)
  ]
}

export const HARDWARE_ICONS = [
  { id: 'cpu', name: 'CPU 处理器' },
  { id: 'gpu', name: '显卡' },
  { id: 'ram', name: '内存' },
  { id: 'monitor', name: '显示器' },
  { id: 'keyboard', name: '键盘' },
  { id: 'headset', name: '耳机' },
  { id: 'mouse', name: '鼠标' },
  { id: 'disk', name: '硬盘' }
]

export function hasHardwareIcon(id) {
  return Object.prototype.hasOwnProperty.call(ICON_SHAPES, id)
}

// 返回 satori svg 节点；未知 id 返回 null
export function hardwareIcon(id, { size = 24, color = '#ffffff' } = {}) {
  if (!hasHardwareIcon(id)) return null
  return el(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: color,
      strokeWidth: 2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round'
    },
    ICON_SHAPES[id]
  )
}

// React/satori 驼峰属性 -> SVG kebab 属性（viewBox 等标准名保持原样）
const SVG_ATTR_MAP = {
  strokeWidth: 'stroke-width',
  strokeLinecap: 'stroke-linecap',
  strokeLinejoin: 'stroke-linejoin',
  fillRule: 'fill-rule',
  clipRule: 'clip-rule'
}

const VOID_TAGS = new Set([
  'rect', 'line', 'circle', 'ellipse', 'path', 'polygon', 'polyline', 'use', 'stop'
])

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function serializeNode(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return escapeAttr(node)

  const { type, props } = node
  const { children, ...attrs } = props
  const attrStr = Object.entries(attrs)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => `${SVG_ATTR_MAP[k] || k}="${escapeAttr(v)}"`)
    .join(' ')
  const prefix = attrStr ? ` ${attrStr}` : ''

  const kids = Array.isArray(children) ? children : children != null ? [children] : []
  const inner = kids.map(serializeNode).join('')

  if (VOID_TAGS.has(type) && kids.length === 0) return `<${type}${prefix} />`
  return `<${type}${prefix}>${inner}</${type}>`
}

// 返回可直接在浏览器渲染的 SVG 字符串；未知 id 返回 null
export function hardwareIconSvg(id, { size = 24, color = '#ffffff' } = {}) {
  const node = hardwareIcon(id, { size, color })
  if (!node) return null
  // 作为独立 SVG 文档（img/data URL）加载时必须声明命名空间
  return serializeNode(node).replace(
    '<svg ',
    '<svg xmlns="http://www.w3.org/2000/svg" '
  )
}
