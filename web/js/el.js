// 完整配置卡尺寸（平台竖屏硬规格）
export const CARD_WIDTH = 800
export const CARD_HEIGHT = 1280
export const DPI = 72

// 横屏布局尺寸（旋转 90°，宽高互换）
export const LANDSCAPE_WIDTH = 1280
export const LANDSCAPE_HEIGHT = 800

// 空白布局：竖屏 / 横屏各一个，画布上不放任何元素（背景仍由「背景设置」决定）
// 整幅底图版式（餐饮 3 套 / 酒店 2 套 / 办公室会议门牌 1 套）与空白画布同构：元素都是自由元素，
// 所以同样走这套「可自由编辑」的路径（背景图由 poster-layouts.js 提供）
export const BLANK_LAYOUTS = [
  'blank', 'blank-landscape',
  'dining-red', 'dining-cream', 'dining-ink',
  'hotel-jade', 'hotel-slate', 'fixed-office'
]

/**
 * 判断布局是否属于横屏方向（横屏布局 + 横屏空白）
 * @param {string} layout 布局 id
 */
export function isLandscapeLayout(layout) {
  return layout === 'landscape' || layout === 'blank-landscape'
}

/**
 * 按布局返回画布尺寸。竖屏布局沿用平台 800×1280，横屏布局为 1280×800。
 * @param {string} layout 布局 id
 * @returns {{w:number,h:number}} 画布宽高
 */
export function canvasSizeOf(layout) {
  return isLandscapeLayout(layout)
    ? { w: LANDSCAPE_WIDTH, h: LANDSCAPE_HEIGHT }
    : { w: CARD_WIDTH, h: CARD_HEIGHT }
}

// 机位状态图尺寸
export const SEAT_ICON_WIDTH = 96
export const SEAT_ICON_HEIGHT = 88

export const FONT_FAMILY_NAME = 'SimHei'

// 布局 → 场景：背景设置按场景分开存，渲染时用布局反推它属于哪个场景。
// 「*」表示空白画布四场景共用，要读 config.scene 才知道当前是哪个场景。
export const LAYOUT_SCENE = {
  classic: 'esports', 'media-top': 'esports', 'media-bg': 'esports',
  compact: 'esports', 'tech-card': 'esports', 'media-card': 'esports',
  landscape: 'esports',
  'dining-red': 'dining', 'dining-cream': 'dining', 'dining-ink': 'dining',
  'hotel-jade': 'hotel', 'hotel-slate': 'hotel',
  'fixed-office': 'fixed',
  blank: '*', 'blank-landscape': '*'
}

/**
 * 取布局所属场景；空白画布按 config.scene 走
 * @param {string} layout 布局 id
 * @param {object} config 当前配置
 */
export function sceneOfLayout(layout, config) {
  const s = LAYOUT_SCENE[layout]
  if (!s || s === '*') return (config && config.scene) || 'esports'
  return s
}

/**
 * 取某场景的背景设置对象（不存在就建一份默认的写回 config）
 * @param {object} config 当前配置
 * @param {string} scene 场景 id
 */
export function bgFor(config, scene) {
  const key = scene || 'esports'
  if (!config.backgrounds) config.backgrounds = {}
  if (!config.backgrounds[key]) {
    config.backgrounds[key] = {
      enabled: false, mode: 'gradient', from: '#0a1428', to: '#173056', angle: 160,
      solid: '#0c1830', image: '', imageLum: null, grid: 'none'
    }
  }
  return config.backgrounds[key]
}

// 构造 satori 可渲染的类 React 节点
export function el(type, props = {}, ...children) {
  const flat = children
    .flat(Infinity)
    .filter((c) => c !== null && c !== undefined && c !== false)
  return {
    type,
    props: {
      ...props,
      children: flat.length === 0 ? [] : flat.length === 1 ? flat[0] : flat
    }
  }
}
