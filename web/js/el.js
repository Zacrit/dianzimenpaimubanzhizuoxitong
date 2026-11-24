// 完整配置卡尺寸（平台竖屏硬规格）
export const CARD_WIDTH = 800
export const CARD_HEIGHT = 1280
export const DPI = 72

// 横屏布局尺寸（旋转 90°，宽高互换）
export const LANDSCAPE_WIDTH = 1280
export const LANDSCAPE_HEIGHT = 800

/**
 * 按布局返回画布尺寸。竖屏布局沿用平台 800×1280，横屏布局为 1280×800。
 * @param {string} layout 布局 id
 * @returns {{w:number,h:number}} 画布宽高
 */
export function canvasSizeOf(layout) {
  return layout === 'landscape'
    ? { w: LANDSCAPE_WIDTH, h: LANDSCAPE_HEIGHT }
    : { w: CARD_WIDTH, h: CARD_HEIGHT }
}

// 机位状态图尺寸
export const SEAT_ICON_WIDTH = 96
export const SEAT_ICON_HEIGHT = 88

export const FONT_FAMILY_NAME = 'SimHei'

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
