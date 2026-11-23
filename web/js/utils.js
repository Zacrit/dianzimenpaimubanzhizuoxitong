/**
 * web/js/utils.js —— 浏览器侧通用工具函数（纯函数 / 无副作用优先）
 *
 * 这些函数原先在 app.js、fabric-editor.js、render-tree.js、themes.js、
 * image-tool.js、video-tool.js、watermark-tool.js、pollinations.js 里各写了一份，
 * 逻辑相同、细节漂移（默认值、报错文案不一致）。统一收到这里，改动只需一处。
 *
 * 约定：
 * - 只放与业务无关的通用能力（颜色、文件、DOM 下载、异步等待），不放布局/画布逻辑。
 * - 不 import 其他业务模块，避免循环依赖。
 */

/* ============ 颜色 ============ */

/**
 * hex 颜色解析成 RGB 分量。
 * 支持 #abc / #aabbcc / 不带 #；非法输入返回 null（调用方自行兜底）。
 * @param {string} hex 形如 '#2b7de9' 的颜色
 * @returns {{r: number, g: number, b: number} | null}
 */
export function hexToRgb(hex) {
  let h = String(hex || '').trim().replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (h.length !== 6) return null
  const n = parseInt(h, 16)
  if (!Number.isFinite(n)) return null
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

/**
 * hex 颜色转 rgba 字符串，用于半透明描边/分隔线。
 * 非法输入回退到品牌蓝，保证画布不会出现 `rgba(NaN,...)` 这种脏值。
 * @param {string} hex 形如 '#2b7de9' 的颜色
 * @param {number} alpha 0~1 的透明度
 * @returns {string} 'rgba(r,g,b,alpha)'
 */
export function hexA(hex, alpha) {
  const rgb = hexToRgb(hex)
  if (!rgb) return `rgba(43,125,233,${alpha})`
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`
}

/**
 * 相对亮度（0 全黑 ~ 1 全白），用于判断背景深浅、决定正文用浅色还是深色。
 * 采用 sRGB 亮度的经验权重，不做伽马校正，够用于二值判定。
 * @param {string} hex 颜色值
 * @returns {number | null} 0~1，非法输入返回 null
 */
export function hexLum(hex) {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255
}

/**
 * 两个颜色按比例混合，把 hex 往 target 方向靠拢。
 * 用于“只改主色”时自动派生深色/亮色变体。
 * @param {string} hex 源色
 * @param {[number, number, number]} target 目标 RGB 分量
 * @param {number} ratio 0~1，1 表示完全变成 target
 * @returns {string} 混合后的 #rrggbb
 */
export function mixHex(hex, target, ratio) {
  const rgb = hexToRgb(hex)
  if (!rgb || !Array.isArray(target)) return hex
  const out = [rgb.r, rgb.g, rgb.b].map((v, i) => Math.round(v * (1 - ratio) + target[i] * ratio))
  return '#' + out.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')
}

/**
 * 任意颜色写法统一成 #rrggbb：支持 #abc、#aabbcc、rgb()/rgba()。
 * 取色器、色板、localStorage 里可能存着各种写法，先归一化再比较/持久化。
 * @param {string} color 任意颜色字符串
 * @returns {string} #rrggbb，无法识别时回退品牌蓝
 */
export function normalizeHex(color) {
  const c = String(color || '').trim()
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c
  if (/^#[0-9a-fA-F]{3}$/.test(c)) return '#' + c.slice(1).split('').map((x) => x + x).join('')
  const m = c.match(/rgba?\(([^)]+)\)/)
  if (m) {
    const rgb = m[1].split(',').map((n) => parseInt(n, 10))
    return '#' + rgb.map((n) => Math.max(0, Math.min(255, n || 0)).toString(16).padStart(2, '0')).join('')
  }
  return '#2b7de9'
}

/* ============ 数值 ============ */

/**
 * 把数值夹在 [min, max] 区间内。
 * @param {number} v 原始值
 * @param {number} min 下界
 * @param {number} max 上界
 * @returns {number}
 */
export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

/* ============ 文件与下载 ============ */

/**
 * 从 File / Blob / URL 加载成 Image 对象。
 * 传 File/Blob 时用临时 objectURL，并在 onload/onerror 后立即释放，避免内存泄漏。
 * @param {File | Blob | string} src 文件、Blob 或图片地址
 * @returns {Promise<HTMLImageElement>}
 */
export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const objectUrl = typeof src === 'string' ? '' : URL.createObjectURL(src)
    img.onload = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      resolve(img)
    }
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      reject(new Error('图片加载失败'))
    }
    img.src = objectUrl || String(src)
  })
}

/**
 * 用隐藏的 <a download> 触发浏览器下载。
 * 延迟回收 objectURL，避免部分浏器在下载开始前就失效。
 * @param {Blob} blob 文件内容
 * @param {string} filename 保存的文件名（含扩展名）
 */
export function downloadBlob(blob, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1500)
}

/**
 * 直接下载 dataURL（画布导出、AI 出图都是这个形态）。
 * @param {string} dataUrl 形如 data:image/png;base64,...
 * @param {string} name 保存的文件名
 */
export function downloadDataUrl(dataUrl, name) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = name
  a.click()
}

/**
 * 读文件为 dataURL（图片素材入库、自定义图标上传用）。
 * @param {File | Blob} file 待读取的文件
 * @returns {Promise<string>} dataURL
 */
export function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('文件读取失败'))
    reader.readAsDataURL(file)
  })
}

/**
 * 去掉文件名的扩展名，作为默认导出名。
 * @param {string} name 原文件名
 * @param {string} [fallback='file'] 文件名为空时的兜底前缀
 * @returns {string}
 */
export function baseName(name, fallback = 'file') {
  return String(name || fallback).replace(/\.[^.]+$/, '')
}

/* ============ 文本 ============ */

/**
 * HTML 转义，防止用户填的房名/配置值破坏 DOM 结构。
 * 用于拼 innerHTML 的场景；能用 textContent 的地方优先用 textContent。
 * @param {unknown} s 任意待插入文本
 * @returns {string}
 */
export function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]))
}

/** escapeHtml 的同义别名，语义上用于属性值拼接，便于阅读时区分上下文。 */
export const escapeAttr = escapeHtml

/* ============ 异步 ============ */

/**
 * 等待若干毫秒。
 * @param {number} ms 毫秒
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}
