// 多风格配色主题。每套主题描述背景图、完整卡与座位图所需的颜色。
export const THEMES = [
  {
    id: 'tech-blue',
    name: '科技蓝',
    primary: '#2b7de9',
    primaryDark: '#1e6fd9',
    accent: '#5aa6ff',
    background: '#ffffff',
    panel: '#f4f8ff',
    border: '#cfe0f7',
    seatOnline: '#ed2633',
    seatOffline: '#1fd655',
    dark: false
  },
  {
    id: 'cyber-red',
    name: '赛博红',
    primary: '#e53935',
    primaryDark: '#c62828',
    accent: '#ff6f60',
    background: '#ffffff',
    panel: '#fff5f5',
    border: '#f3c9c7',
    seatOnline: '#ed2633',
    seatOffline: '#1fd655',
    dark: false
  },
  {
    id: 'esports-purple',
    name: '电竞紫',
    primary: '#7c3aed',
    primaryDark: '#6d28d9',
    accent: '#a78bfa',
    background: '#ffffff',
    panel: '#f8f5ff',
    border: '#ddd2f7',
    seatOnline: '#ed2633',
    seatOffline: '#1fd655',
    dark: false
  },
  {
    id: 'vivid-orange',
    name: '活力橙',
    primary: '#f97316',
    primaryDark: '#ea580c',
    accent: '#fb923c',
    background: '#ffffff',
    panel: '#fff8f1',
    border: '#f7dcc3',
    seatOnline: '#ed2633',
    seatOffline: '#1fd655',
    dark: false
  },
  {
    id: 'emerald',
    name: '翡翠绿',
    primary: '#10b981',
    primaryDark: '#059669',
    accent: '#34d399',
    background: '#ffffff',
    panel: '#f1fbf7',
    border: '#c3ecd9',
    seatOnline: '#ed2633',
    seatOffline: '#1fd655',
    dark: false
  },
  {
    id: 'space-dark',
    name: '深空黑',
    primary: '#38bdf8',
    primaryDark: '#0ea5e9',
    accent: '#7dd3fc',
    background: '#0f172a',
    panel: '#1e293b',
    border: '#334155',
    seatOnline: '#f87171',
    seatOffline: '#4ade80',
    dark: true
  },
  {
    id: 'black-gold',
    name: '黑金',
    primary: '#d4af37',
    primaryDark: '#b8941f',
    accent: '#e8c96a',
    background: '#14110a',
    panel: '#241f14',
    border: '#4a3f24',
    seatOnline: '#f87171',
    seatOffline: '#4ade80',
    dark: true
  }
]

export const DEFAULT_THEME_ID = 'tech-blue'

export function getTheme(id) {
  return THEMES.find((t) => t.id === id) || THEMES.find((t) => t.id === DEFAULT_THEME_ID)
}

// 颜色混合：把 hex 往 target 方向按 ratio 靠拢
function mixHex(hex, target, ratio) {
  let h = String(hex || '').replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (h.length !== 6) return hex
  const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  const out = rgb.map((v, i) => Math.round(v * (1 - ratio) + target[i] * ratio))
  return '#' + out.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')
}

// 支持传入主题 id 或主题对象，并合并 overrides（自定义颜色）
export function resolveTheme(input, overrides = {}) {
  const base = typeof input === 'string' || input == null
    ? getTheme(input || DEFAULT_THEME_ID)
    : input
  const cleanOverrides = Object.fromEntries(
    Object.entries(overrides || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')
  )
  const merged = { ...base, ...cleanOverrides }
  // 只改主色时自动派生深色/亮色变体，避免一张卡片一半新色一半旧色
  if (cleanOverrides.primary) {
    if (!cleanOverrides.primaryDark) merged.primaryDark = mixHex(merged.primary, [0, 0, 0], 0.24)
    if (!cleanOverrides.accent) merged.accent = mixHex(merged.primary, [255, 255, 255], 0.32)
  }
  return merged
}
