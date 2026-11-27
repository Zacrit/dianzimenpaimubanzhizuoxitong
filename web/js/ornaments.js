// 纹样素材（线条描边风格，颜色可改）：给餐饮 / 酒店 / 固定门牌的画布添装饰用。
// 都是 64×64 viewBox 的纯线条 SVG，不占体积，也不受分辨率影响。
export const ORNAMENTS = [
  { id: 'orn-fret', name: '回纹', tag: '边框纹' },
  { id: 'orn-cloud', name: '云纹', tag: '边框纹' },
  { id: 'orn-seal', name: '印章', tag: '圆形纹' },
  { id: 'orn-corner', name: '角花', tag: '角饰' },
  { id: 'orn-lotus', name: '莲花', tag: '花木' },
  { id: 'orn-branch', name: '花枝', tag: '花木' },
  { id: 'orn-bowl', name: '筷碗', tag: '宴席' },
  { id: 'orn-tea', name: '茶盏', tag: '宴席' }
]

const BODY = {
  'orn-fret': (c) =>
    `<path d="M10 54 V10 H54 V40 H26 V26 H40" fill="none" stroke="${c}" stroke-width="3.8"/>`,
  'orn-cloud': (c) =>
    `<path d="M12 42 C12 32 20 26 28 30 C30 22 44 22 46 32 C54 30 58 36 56 42" fill="none" stroke="${c}" stroke-width="3.8"/>` +
    `<path d="M16 48 H48" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-seal': (c) =>
    `<circle cx="32" cy="32" r="26" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<circle cx="32" cy="32" r="20" stroke="${c}" stroke-width="1.6" fill="none"/>` +
    `<rect x="22" y="22" width="20" height="20" rx="3" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-corner': (c) =>
    `<path d="M8 8 H28 M8 8 V28" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<path d="M12 12 C26 14 30 22 30 30" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<path d="M14 24 C18 20 22 20 26 24" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-lotus': (c) =>
    `<path d="M32 54 C28 40 18 34 18 26 C26 28 30 34 32 40 C34 34 38 28 46 26 C46 34 36 40 32 54 Z" stroke="${c}" stroke-width="3.2" fill="none"/>`,
  'orn-branch': (c) =>
    `<path d="M14 56 C18 40 30 28 50 22" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<circle cx="24" cy="42" r="4" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<circle cx="34" cy="32" r="4" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<circle cx="44" cy="25" r="4" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-bowl': (c) =>
    `<path d="M12 20 L34 38" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<path d="M18 16 L40 34" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<path d="M30 32 C30 46 46 46 46 32" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<path d="M28 50 H48" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-tea': (c) =>
    `<path d="M18 30 C18 44 46 44 46 30" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<path d="M14 32 H50" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<path d="M10 50 H54" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<path d="M26 22 C28 16 30 16 32 22" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<path d="M34 20 C36 14 38 14 40 20" stroke="${c}" stroke-width="2.6" fill="none"/>`
}

export function ornamentSvg(id, opts = {}) {
  const body = BODY[id]
  if (!body) return null
  const size = opts.size || 64
  const color = opts.color || '#c9a44f'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">${body(color)}</svg>`
}

export function ornamentName(id) {
  const o = ORNAMENTS.find((x) => x.id === id)
  return o ? o.name : ''
}

export function isOrnament(id) { return !!BODY[id] }
