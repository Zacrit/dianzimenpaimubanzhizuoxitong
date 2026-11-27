import { el } from './el.js?v=20261127f'

// 24×24 视图网格，统一几何辅助
const R = (x, y, width, height, rx) => el('rect', { x, y, width, height, rx, ry: rx })
const L = (x1, y1, x2, y2) => el('line', { x1, y1, x2, y2 })
const C = (cx, cy, r) => el('circle', { cx, cy, r })
const P = (d, extra) => el('path', { d, ...(extra || {}) })
// 实心风格里的“镂空”元素，占位色在渲染时替换为方块底色
const K = (node) => {
  if (node.props) node.props.fill = '__CUT__'
  return node
}

/* ===================== 线性形状（描边） ===================== */
const LINE_SHAPES = {
  cpu: [
    R(6, 6, 12, 12, 1), R(9.5, 9.5, 5, 5, 0.5),
    L(9, 6, 9, 3), L(15, 6, 15, 3), L(9, 18, 9, 21), L(15, 18, 15, 21),
    L(6, 9, 3, 9), L(6, 15, 3, 15), L(18, 9, 21, 9), L(18, 15, 21, 15)
  ],
  gpu: [
    R(2, 7, 20, 10, 1), C(8, 12, 3),
    C(15, 10, 0.7), C(18, 10, 0.7), R(14, 17, 6, 1.6, 0.4)
  ],
  ram: [
    R(2, 8, 20, 8, 1),
    C(6, 12, 0.8), C(10, 12, 0.8), C(14, 12, 0.8),
    L(5, 16, 5, 18), L(8, 16, 8, 18), L(11, 16, 11, 18), L(14, 16, 14, 18), L(17, 16, 17, 18)
  ],
  monitor: [
    R(2, 4, 20, 13, 1.5), L(12, 17, 12, 21), L(8, 21, 16, 21)
  ],
  keyboard: [
    R(2, 6, 20, 12, 2), L(6, 10, 18, 10), L(6, 13, 18, 13), L(9, 16, 15, 16)
  ],
  headset: [
    P('M4 13a8 8 0 0 1 16 0'), R(3, 13, 3, 5, 1), R(18, 13, 3, 5, 1),
    P('M20 17v2a2 2 0 0 1-2 2h-2')
  ],
  mouse: [
    R(7, 2, 10, 20, 5), L(12, 2, 12, 7), L(12, 8, 12, 10)
  ],
  disk: [
    R(3, 4, 18, 16, 2), C(12, 12, 4), C(12, 12, 1), C(17, 8, 0.7), C(17, 11, 0.7)
  ],
  server: [
    R(3, 4, 18, 16, 2), L(3, 10, 21, 10), L(3, 15, 21, 15),
    C(7, 7, 0.8), C(7, 12.5, 0.8), C(7, 17.5, 0.8)
  ],
  case: [
    R(7, 2, 10, 20, 1.5), L(10, 6, 14, 6), L(10, 9, 14, 9), C(12, 16, 1.4), L(12, 18, 12, 20)
  ],
  mic: [
    R(9, 3, 6, 10, 3), P('M6 11a6 6 0 0 0 12 0'), L(12, 17, 12, 20), L(9, 20, 15, 20)
  ],
  webcam: [
    C(12, 11, 7), C(12, 11, 2.4), L(9, 18, 15, 18), L(10, 20, 14, 20)
  ],
  speaker: [
    R(5, 2, 14, 20, 2), C(12, 16, 2), C(12, 8, 3)
  ],
  printer: [
    R(3, 8, 18, 8, 2), R(6, 3, 12, 8, 1), R(6, 14, 12, 7, 1), C(17, 11, 0.8)
  ],
  aircon: [
    R(2, 5, 20, 8, 2), L(6, 16, 18, 16), L(8, 19, 16, 19), C(17, 9, 0.8)
  ],
  light: [
    C(12, 10, 6), L(10, 16, 14, 16), L(10.5, 18.5, 13.5, 18.5),
    L(12, 2, 12, 3.5), L(4.5, 4.5, 5.5, 5.5), L(19.5, 4.5, 18.5, 5.5), L(2.5, 10, 4, 10), L(20, 10, 21.5, 10)
  ],
  fan: [
    C(12, 12, 9),
    P('M12 12c0-4 1-7 3-7 1.5 0 2 1.5 1 3.5C15 11 13.5 12 12 12z'),
    P('M12 12c-3.5 1-6.5 1-7-1.5 0-1.5 1.5-2 3.5-1C11 10.5 12 12 12 12z'),
    P('M12 12c1 3.5 1 6.5-1.5 7-1.5 0-2-1.5-1-3.5C10.5 13.5 12 12 12 12z'),
    C(12, 12, 1.4)
  ],
  chair: [
    R(8, 2, 8, 10, 3), L(6, 13, 18, 13), L(6, 13, 6, 16), L(18, 13, 18, 16),
    L(12, 14, 12, 18), L(8, 20, 16, 20)
  ],
  curtain: [
    L(3, 4, 21, 4), P('M5 4c0 6 1 10 3 12V4z'), P('M19 4c0 6-1 10-3 12V4z'), L(10, 16, 14, 16)
  ],
  socket: [
    R(4, 3, 16, 18, 2), C(10, 10, 1), C(14, 10, 1), L(12, 14, 12, 16)
  ],
  wifi: [
    P('M4 9.5a11.5 11.5 0 0 1 16 0'), P('M7.5 12.5a7 7 0 0 1 9 0'), P('M10.5 15.5a2.8 2.8 0 0 1 3 0'), C(12, 18.5, 1)
  ],
  router: [
    R(3, 11, 18, 8, 2), L(8, 11, 8, 5), L(16, 11, 16, 5), C(7, 15, 0.8), C(11, 15, 0.8), C(15, 15, 0.8)
  ],
  tv: [
    R(2, 5, 20, 13, 2), L(9, 20, 15, 20), L(12, 18, 12, 20)
  ],
  lock: [
    R(5, 10, 14, 11, 2), P('M8 10V7a4 4 0 0 1 8 0V10'), C(12, 14.5, 1.3), L(12, 15.5, 12, 17.5)
  ],
  price: [
    P('M4 4h8l8 8-8 8-8-8z'), C(8.5, 8.5, 1.3), L(14, 13, 17, 16), L(17, 13, 14, 16)
  ],
  power: [
    P('M12 3v8'), P('M7 6.5a8 8 0 1 0 10 0')
  ],
  service: [
    C(12, 8, 3), P('M5.5 20a6.5 6.5 0 0 1 13 0')
  ],
  phone: [
    P('M6 3h3l2 5-2.2 2a12 12 0 0 0 5.2 5.2L16 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z')
  ]
}

/* ===================== 实心形状（填充，__CUT__ 为镂空） ===================== */
const SOLID_SHAPES = {
  cpu: [
    R(9, 3, 2, 2, 0.5), R(13, 3, 2, 2, 0.5), R(9, 19, 2, 2, 0.5), R(13, 19, 2, 2, 0.5),
    R(3, 9, 2, 2, 0.5), R(3, 13, 2, 2, 0.5), R(19, 9, 2, 2, 0.5), R(19, 13, 2, 2, 0.5),
    R(5, 5, 14, 14, 2), K(R(9, 9, 6, 6, 1))
  ],
  gpu: [
    R(2, 7, 20, 10, 2), K(C(8, 12, 3)), K(C(15, 10, 1)), K(C(18, 10, 1)), R(14, 17, 6, 1.8, 0.5)
  ],
  ram: [
    R(2, 7, 20, 9, 1.5),
    K(R(5, 14, 1.6, 2.5, 0.3)), K(R(8.5, 14, 1.6, 2.5, 0.3)), K(R(12, 14, 1.6, 2.5, 0.3)),
    K(R(15.5, 14, 1.6, 2.5, 0.3)), K(C(7, 11, 0.8)), K(C(11, 11, 0.8)), K(C(15, 11, 0.8))
  ],
  monitor: [
    R(2, 3, 20, 14, 2), K(R(4, 5, 16, 10, 1)), R(10.5, 17, 3, 3, 0.5), R(8, 20, 8, 1.6, 0.5)
  ],
  keyboard: [
    R(2, 6, 20, 12, 2), K(R(5, 9, 14, 1.5, 0.5)), K(R(7, 12.5, 10, 1.5, 0.5))
  ],
  headset: [
    P('M4 13a8 8 0 0 1 16 0', { fill: 'none', strokeWidth: 2.4 }),
    R(3, 13, 3.4, 5.5, 1.2), R(17.6, 13, 3.4, 5.5, 1.2)
  ],
  mouse: [
    R(7, 2, 10, 20, 5), K(R(11, 4, 2, 3.5, 1))
  ],
  disk: [
    R(3, 4, 18, 16, 2), K(C(12, 12, 4)), K(C(12, 12, 1.4))
  ],
  server: [
    R(3, 4, 18, 16, 2), K(R(3, 9.6, 18, 0.8, 0)), K(R(3, 14.6, 18, 0.8, 0)),
    K(C(7, 7, 0.8)), K(C(7, 12.2, 0.8)), K(C(7, 17.2, 0.8))
  ],
  case: [
    R(7, 2, 10, 20, 2), K(R(9.5, 5, 5, 1.6, 0.4)), K(R(9.5, 8.5, 5, 1.6, 0.4)), K(C(12, 16, 1.4))
  ],
  mic: [
    R(9, 3, 6, 10, 3), R(11, 13.5, 2, 4, 0.5), R(8.5, 19, 7, 1.6, 0.5),
    P('M6 11a6 6 0 0 0 12 0', { fill: 'none', strokeWidth: 2 })
  ],
  webcam: [
    C(12, 11, 7), K(C(12, 11, 2.6)), R(9, 17.5, 6, 1.6, 0.5), R(10, 19.5, 4, 1.4, 0.4)
  ],
  speaker: [
    R(5, 2, 14, 20, 2), K(C(12, 16, 2)), K(C(12, 8, 3))
  ],
  printer: [
    R(3, 9, 18, 8, 2), R(6, 3, 12, 9, 1), R(6, 13, 12, 8, 1), K(C(17, 12, 0.9))
  ],
  aircon: [
    R(2, 5, 20, 8, 2), K(R(5, 10, 14, 1.4, 0.5)), K(C(17, 8, 0.8))
  ],
  light: [
    C(12, 10, 6), R(9.5, 15.5, 5, 1.8, 0.5), R(10, 18, 4, 1.5, 0.5),
    K(P('M10.5 9.5l1.5 2 1.5-2-1.5 3z'))
  ],
  fan: [
    C(12, 12, 9),
    K(P('M12 12c0-4 1-7 3-7 1.5 0 2 1.5 1 3.5C15 11 13.5 12 12 12z')),
    K(P('M12 12c-3.5 1-6.5 1-7-1.5 0-1.5 1.5-2 3.5-1C11 10.5 12 12 12 12z')),
    K(P('M12 12c1 3.5 1 6.5-1.5 7-1.5 0-2-1.5-1-3.5C10.5 13.5 12 12 12 12z')),
    C(12, 12, 1.6)
  ],
  chair: [
    R(8, 2, 8, 10, 3), R(6, 12.5, 12, 2.4, 1), R(5.5, 12.5, 2, 3.5, 0.8), R(16.5, 12.5, 2, 3.5, 0.8),
    R(11, 15, 2, 3.5, 0.5), R(7.5, 19, 9, 1.8, 0.6)
  ],
  curtain: [
    P('M5 4c0 6 1 10 3 12V4z'), P('M19 4c0 6-1 10-3 12V4z'), R(3, 3.4, 18, 1.4, 0.5), R(10, 15.5, 4, 1.5, 0.4)
  ],
  socket: [
    R(4, 3, 16, 18, 2), K(C(10, 10, 1.1)), K(C(14, 10, 1.1)), K(R(11, 13.5, 2, 2.5, 0.6))
  ],
  wifi: [
    P('M3.5 9a12 12 0 0 1 17 0', { fill: 'none', strokeWidth: 2.6 }),
    P('M7 12a7.5 7.5 0 0 1 10 0', { fill: 'none', strokeWidth: 2.4 }), C(12, 17.5, 1.4)
  ],
  router: [
    R(3, 11, 18, 8, 2), L(8, 11, 8, 5), L(16, 11, 16, 5),
    K(C(7, 15, 0.9)), K(C(11, 15, 0.9)), K(C(15, 15, 0.9))
  ],
  tv: [
    R(2, 5, 20, 13, 2), K(R(4, 7, 16, 9, 1)), R(9, 19, 6, 1.5, 0.5), R(10.5, 20, 3, 1.4, 0.4)
  ],
  lock: [
    P('M8 10V7a4 4 0 0 1 8 0V10', { fill: 'none', strokeWidth: 2.4 }),
    R(5, 10, 14, 11, 2), K(C(12, 14.5, 1.4))
  ],
  price: [
    P('M4 4h8l8 8-8 8-8-8z'), K(C(8.5, 8.5, 1.3)),
    P('M13.5 12.5l3 3M16.5 12.5l-3 3', { fill: 'none', strokeWidth: 1.8 })
  ],
  power: [
    P('M7 6.5a8 8 0 1 0 10 0', { fill: 'none', strokeWidth: 2.4 }),
    P('M12 3v8', { fill: 'none', strokeWidth: 2.6 })
  ],
  service: [
    C(12, 8, 3.2), P('M5 20a7 7 0 0 1 14 0')
  ],
  phone: [
    P('M6 3h3l2 5-2.2 2a12 12 0 0 0 5.2 5.2L16 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z')
  ]
}

/* ===================== 目录与分类 ===================== */
export const ICON_CATEGORIES = [
  { id: 'hardware', name: '电脑硬件' },
  { id: 'peripheral', name: '外设显示' },
  { id: 'environment', name: '环境设备' },
  { id: 'other', name: '其他' }
]

export const HARDWARE_ICONS = [
  { id: 'cpu', name: 'CPU 处理器', category: 'hardware' },
  { id: 'gpu', name: '显卡', category: 'hardware' },
  { id: 'ram', name: '内存', category: 'hardware' },
  { id: 'disk', name: '硬盘', category: 'hardware' },
  { id: 'server', name: '服务器', category: 'hardware' },
  { id: 'case', name: '主机机箱', category: 'hardware' },
  { id: 'monitor', name: '显示器', category: 'peripheral' },
  { id: 'keyboard', name: '键盘', category: 'peripheral' },
  { id: 'mouse', name: '鼠标', category: 'peripheral' },
  { id: 'headset', name: '耳机', category: 'peripheral' },
  { id: 'mic', name: '麦克风', category: 'peripheral' },
  { id: 'webcam', name: '摄像头', category: 'peripheral' },
  { id: 'speaker', name: '音箱', category: 'peripheral' },
  { id: 'printer', name: '打印机', category: 'peripheral' },
  { id: 'aircon', name: '空调', category: 'environment' },
  { id: 'light', name: '灯光', category: 'environment' },
  { id: 'fan', name: '风扇', category: 'environment' },
  { id: 'chair', name: '电竞椅', category: 'environment' },
  { id: 'curtain', name: '窗帘', category: 'environment' },
  { id: 'socket', name: '插座', category: 'environment' },
  { id: 'wifi', name: '无线网络', category: 'environment' },
  { id: 'router', name: '路由器', category: 'environment' },
  { id: 'tv', name: '电视', category: 'environment' },
  { id: 'lock', name: '门锁', category: 'environment' },
  { id: 'price', name: '价格', category: 'other' },
  { id: 'power', name: '电源', category: 'other' },
  { id: 'service', name: '管家服务', category: 'other' },
  { id: 'phone', name: '电话', category: 'other' }
]

export const ICON_VARIANTS = [
  { id: 'line', name: '线性' },
  { id: 'solid', name: '实心' }
]

export function hasHardwareIcon(id) {
  return Object.prototype.hasOwnProperty.call(LINE_SHAPES, id)
}

function replaceCutout(node, cutout) {
  if (node === null || node === undefined || node === false) return
  if (node.props) {
    if (node.props.fill === '__CUT__') node.props.fill = cutout
    if (node.props.stroke === '__CUT__') node.props.stroke = cutout
    const kids = Array.isArray(node.props.children)
      ? node.props.children
      : node.props.children != null ? [node.props.children] : []
    kids.forEach((k) => replaceCutout(k, cutout))
  }
}

// 返回 satori svg 节点；未知 id 返回 null
export function hardwareIcon(
  id,
  { size = 24, color = '#ffffff', variant = 'line', cutout = '#2b7de9' } = {}
) {
  const shapes = variant === 'solid' ? SOLID_SHAPES[id] : LINE_SHAPES[id]
  if (!shapes) return null
  const cloned = structuredClone(shapes)
  if (variant === 'solid') {
    cloned.forEach((n) => replaceCutout(n, cutout))
    return el(
      'svg',
      {
        width: size, height: size, viewBox: '0 0 24 24',
        fill: color, stroke: color, strokeWidth: 2.2,
        strokeLinecap: 'round', strokeLinejoin: 'round'
      },
      cloned
    )
  }
  return el(
    'svg',
    {
      width: size, height: size, viewBox: '0 0 24 24',
      fill: 'none', stroke: color, strokeWidth: 2,
      strokeLinecap: 'round', strokeLinejoin: 'round'
    },
    cloned
  )
}

/* ===================== 浏览器 SVG 字符串（素材库缩略图） ===================== */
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
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;')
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
export function hardwareIconSvg(
  id,
  { size = 24, color = '#ffffff', variant = 'line', cutout = '#2b7de9' } = {}
) {
  const node = hardwareIcon(id, { size, color, variant, cutout })
  if (!node) return null
  return serializeNode(node).replace(
    '<svg ',
    '<svg xmlns="http://www.w3.org/2000/svg" '
  )
}
