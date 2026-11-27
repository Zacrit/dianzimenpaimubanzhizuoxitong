// 纹样素材（线条描边风格，颜色可改）：给餐饮 / 酒店 / 固定门牌的画布添装饰用。
// 都是 64×64 viewBox 的纯线条 SVG，不占体积，也不受分辨率影响。
export const ORNAMENTS = [
  { id: 'orn-fret', name: '回纹', tag: '边框纹' },
  { id: 'orn-cloud', name: '云纹', tag: '边框纹' },
  { id: 'orn-cloudband', name: '祥云带', tag: '边框纹' },
  { id: 'orn-seal', name: '印章', tag: '圆形纹' },
  { id: 'orn-coin', name: '铜钱', tag: '圆形纹' },
  { id: 'orn-corner', name: '角花', tag: '角饰' },
  { id: 'orn-window', name: '窗棂', tag: '角饰' },
  { id: 'orn-lotus', name: '莲花', tag: '花木' },
  { id: 'orn-branch', name: '花枝', tag: '花木' },
  { id: 'orn-peony', name: '花头', tag: '花木' },
  { id: 'orn-chain', name: '缠枝', tag: '花木' },
  { id: 'orn-bowl', name: '筷碗', tag: '宴席' },
  { id: 'orn-tea', name: '茶盏', tag: '宴席' },
  { id: 'orn-smoke', name: '茶烟', tag: '宴席' },
  { id: 'orn-lantern', name: '灯笼', tag: '宴席' },
  { id: 'orn-fan', name: '扇面', tag: '器物' }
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
    `<path d="M34 20 C36 14 38 14 40 20" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-cloudband': (c) =>
    `<path d="M8 44 C8 34 16 30 22 34 C24 26 34 26 36 34 C40 28 50 30 50 38 C56 36 58 40 58 44" fill="none" stroke="${c}" stroke-width="3.8"/>` +
    `<path d="M10 51 H54" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-coin': (c) =>
    `<circle cx="32" cy="32" r="24" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<rect x="24" y="24" width="16" height="16" rx="2" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-window': (c) =>
    `<rect x="14" y="12" width="36" height="40" rx="2" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<path d="M32 12 V52" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<path d="M14 32 H50" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-peony': (c) =>
    `<circle cx="32" cy="32" r="6" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<circle cx="32" cy="17" r="7" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<circle cx="46" cy="27" r="7" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<circle cx="18" cy="27" r="7" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<circle cx="40" cy="44" r="7" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<circle cx="24" cy="44" r="7" stroke="${c}" stroke-width="2.6" fill="none"/>`,
  'orn-chain': (c) =>
    `<path d="M12 52 C24 44 20 30 32 26 C44 22 44 38 52 34" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<circle cx="22" cy="40" r="3.6" stroke="${c}" stroke-width="2.2" fill="none"/>` +
    `<circle cx="40" cy="26" r="3.6" stroke="${c}" stroke-width="2.2" fill="none"/>`,
  'orn-smoke': (c) =>
    `<path d="M24 52 C20 42 30 38 26 28 C24 20 30 16 28 10" stroke="${c}" stroke-width="3" fill="none"/>` +
    `<path d="M40 52 C44 42 34 38 38 28 C40 20 34 16 36 10" stroke="${c}" stroke-width="3" fill="none"/>`,
  'orn-lantern': (c) =>
    `<ellipse cx="32" cy="32" rx="12" ry="15" stroke="${c}" stroke-width="3.8" fill="none"/>` +
    `<path d="M20 17 H44" stroke="${c}" stroke-width="3" fill="none"/>` +
    `<path d="M20 47 H44" stroke="${c}" stroke-width="3" fill="none"/>` +
    `<path d="M32 12 V7" stroke="${c}" stroke-width="2.6" fill="none"/>` +
    `<path d="M26 52 V58 M32 52 V60 M38 52 V58" stroke="${c}" stroke-width="2.2" fill="none"/>`,
  'orn-fan': (c) =>
    `<path d="M32 56 L10 26 A24 24 0 0 1 54 26 Z" stroke="${c}" stroke-width="3.4" fill="none"/>` +
    `<path d="M26 52 L21 26 M32 54 L32 24 M38 52 L43 26" stroke="${c}" stroke-width="2.2" fill="none"/>`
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
