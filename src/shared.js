import { readFile } from 'node:fs/promises'

// 完整配置卡尺寸（平台竖屏硬规格）
export const CARD_WIDTH = 800
export const CARD_HEIGHT = 1280
export const DPI = 72

// 机位状态图尺寸
export const SEAT_ICON_WIDTH = 96
export const SEAT_ICON_HEIGHT = 88

// 字体：satori 仅支持单 TTF/OTF，不支持 TTC，故固定使用黑体
const FONT_PATH = 'C:\\Windows\\Fonts\\simhei.ttf'
const FONT_FAMILY = 'SimHei'

let cachedFonts = null

export async function loadFonts() {
  if (cachedFonts) return cachedFonts
  const data = await readFile(FONT_PATH)
  cachedFonts = [{ name: FONT_FAMILY, data, weight: 400, style: 'normal' }]
  return cachedFonts
}

export const FONT_FAMILY_NAME = FONT_FAMILY

// 构造 satori 可渲染的类 React 节点
/**
 * 构造 satori 可渲染的类 React 节点；children 自动摊平并过滤 null/false，
 * 这样上层拼节点树时可以直接写条件渲染。
 * @param {string} type 标签名（div / img / span 等）
 * @param {object} [props={}] 属性与样式
 * @param {...any} children 子节点
 * @returns {{type: string, props: object}}
 */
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
