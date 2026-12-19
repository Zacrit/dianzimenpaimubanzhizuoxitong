// 基于 Fabric.js 的门牌渲染与预览编辑器：布局渲染（模块级，可复用）+ 画布内编辑/拖拽 + 原始尺寸导出 + 布局缩略图
import { CARD_WIDTH, CARD_HEIGHT, LANDSCAPE_WIDTH, LANDSCAPE_HEIGHT, canvasSizeOf, BLANK_LAYOUTS, isLandscapeLayout, bgFor, sceneOfLayout } from './el.js?v=20261220a'
import { resolveTheme } from './themes.js?v=20261127h'
import { hardwareIconSvg } from './hardware-icons.js?v=20261127h'
import { resolveTypography, pickColor } from './typography.js?v=20261127h'
import { FONT_OPTIONS } from './fonts.js?v=20261127h'
import { findBackgroundByFile } from './backgrounds.js?v=20261220a'
import { bgBackgroundOf, bgPageOf } from './poster-layouts.js?v=20261220a'
import { ornamentSvg } from './ornaments.js?v=20261127h'
import { hexA, hexLum } from './utils.js?v=20261127h'

let fab = null
async function F() {
  if (!fab) fab = await import('../vendor/fabric.bundle.js')
  return fab
}

/* ============ 字体：@font-face 注册并确保就绪 ============ */
// 按需加载：只下载当前用到的那个字体文件（每个字体 TTF 9–11MB，5 个全下要 50MB+，会拖慢首屏）；
// 其它字体等用户真的切换字体时再加载，同一个字体只下载/注册一次
const fontPromises = new Map() // family -> Promise
async function loadFontFamily(family) {
  const opt = FONT_OPTIONS.find((f) => f.family === family)
  if (!opt) throw new Error('未知字体：' + family)
  const url = new URL('../vendor/fonts/' + opt.file, import.meta.url).href
  const face = new FontFace(opt.family, `url("${url}")`)
  await face.load()
  document.fonts.add(face)
}
function ensureFont(family) {
  const fam = FONT_OPTIONS.some((f) => f.family === family) ? family : FONT_OPTIONS[0].family
  if (!fontPromises.has(fam)) {
    const p = (async () => {
      try {
        await loadFontFamily(fam)
        await document.fonts.load(`400 16px "${fam}"`)
        await document.fonts.load(`700 16px "${fam}"`)
      } catch (e) {
        fontPromises.delete(fam) // 失败允许下次重试
        throw e
      }
    })()
    fontPromises.set(fam, p)
  }
  return fontPromises.get(fam)
}
const ZERO = { x: 0, y: 0 }
const rowOff = (item, part) => (item.offsets && item.offsets[part]) || ZERO

/* ============ 基础对象构造（模块级） ============ */
function baseTextProps(meta) {
  return {
    hasControls: false,
    hasBorders: !!meta,
    borderColor: '#2b7de9',
    cornerSize: 0,
    lockRotation: true,
    transparentCorners: false,
    _meta: meta || null,
    selectable: !!meta,
    evented: true,
    // 文字不用对象缓存：预览缩放时（尤其是缩小到 45%）缓存位图会被重采样变糊，
    // 直接让字形按最终显示尺寸栅格化，边缘才清晰
    objectCaching: false
  }
}

function makeText(str, o) {
  const t = new fab.IText(String(str == null ? '' : str), {
    left: o.left, top: o.top,
    fontSize: o.size, fill: o.color, fontFamily: o.family,
    fontWeight: String(o.weight || (o.bold ? 700 : 400)),
    originX: o.originX || 'left', originY: o.originY || 'top',
    shadow: o.shadow ? new fab.Shadow({ color: o.shadow, blur: 6, offsetX: 0, offsetY: 2 }) : null,
    ...baseTextProps(o.meta)
  })
  if (!o.meta) t.set({ evented: false })
  return t
}

/* ============ 媒体区：选中后可直接拖拽 / 八向缩放（禁止旋转） ============ */
// 只有「上媒体下配置」布局的媒体区参与 box 级尺寸联动，其余布局媒体尺寸由布局固定
let mediaResizable = true

function mediaSelectProps(meta) {
  return {
    hasControls: true,
    hasBorders: true,
    borderColor: '#6f5cf0',
    borderScaleFactor: 1.6,
    cornerColor: '#ffffff',
    cornerStrokeColor: '#6f5cf0',
    cornerStyle: 'circle',
    cornerSize: 16,
    transparentCorners: false,
    padding: 0,
    lockRotation: true,
    lockScalingFlip: true,
    _meta: meta,
    selectable: true,
    evented: true,
    objectCaching: false
  }
}

// 上下/左右中点改成白色胶囊（贴近常见设计工具手感），四角仍用圆点
// 注意：只替换内置控件的 render，保留其 x/y/offset/actionHandler/命中区，避免自定义控件定位偏移
function applyPillControls(obj) {
  const ctr = obj && obj.controls
  if (!ctr) return
  const makeRender = (vertical) => function (ctx, left, top) {
    const base = obj.cornerSize || 16
    const w = vertical ? Math.round(base * 0.9) : Math.round(base * 1.8)
    const h = vertical ? Math.round(base * 1.8) : Math.round(base * 0.9)
    const r = Math.min(w, h) / 2
    const lw = Math.max(1.5, (obj.borderScaleFactor || 1.6) * 1.4)
    ctx.save()
    ctx.translate(left, top)
    ctx.beginPath()
    ctx.moveTo(-w / 2 + r, -h / 2)
    ctx.arcTo(w / 2, -h / 2, w / 2, h / 2, r)
    ctx.arcTo(w / 2, h / 2, -w / 2, h / 2, r)
    ctx.arcTo(-w / 2, h / 2, -w / 2, -h / 2, r)
    ctx.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r)
    ctx.closePath()
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.lineWidth = lw
    ctx.strokeStyle = '#6f5cf0'
    ctx.stroke()
    ctx.restore()
  }
  if (ctr.ml) ctr.ml.render = makeRender(true)
  if (ctr.mr) ctr.mr.render = makeRender(true)
  if (ctr.mt) ctr.mt.render = makeRender(false)
  if (ctr.mb) ctr.mb.render = makeRender(false)
}

function makeRect(o) {
  const r = new fab.Rect({
    left: o.left, top: o.top, width: o.w, height: o.h,
    rx: o.rx || 0, ry: o.ry || 0,
    fill: o.fill || 'transparent',
    stroke: o.stroke || null, strokeWidth: o.strokeWidth || 0,
    originX: o.originX || 'left', originY: o.originY || 'top',
    ...baseTextProps(o.meta)
  })
  if (!o.meta) r.set({ evented: false, selectable: false })
  return r
}

function gradient(x1, y1, x2, y2, c1, c2, mid) {
  const stops = mid
    ? [{ offset: 0, color: c1 }, { offset: 0.6, color: mid }, { offset: 1, color: c2 }]
    : [{ offset: 0, color: c1 }, { offset: 1, color: c2 }]
  return new fab.Gradient({ type: 'linear', coords: { x1, y1, x2, y2 }, colorStops: stops })
}

function angleGradient(w, h, angle, from, to) {
  const rad = ((angle - 90) * Math.PI) / 180
  const cx = w / 2, cy = h / 2
  const len = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2
  const dx = Math.cos(rad) * len, dy = Math.sin(rad) * len
  return gradient(cx - dx, cy - dy, cx + dx, cy + dy, from, to)
}

// 纹理底纹：深底用浅线、浅底用深线，选纹理不改背景色
function textureTile(style, opts = {}) {
  const dark = opts.dark !== false
  const ink = (a) => dark
    ? 'rgba(150,195,255,' + a + ')'
    : 'rgba(28,64,124,' + Math.min(0.45, a * 1.4) + ')'
  const c = document.createElement('canvas')

  if (style === 'dots') {
    c.width = c.height = 26
    const x = c.getContext('2d')
    x.fillStyle = ink(dark ? 0.3 : 0.2)
    x.beginPath()
    x.arc(13, 13, 1.7, 0, Math.PI * 2)
    x.fill()
    return c
  }

  if (style === 'fine' || style === 'coarse') {
    const size = style === 'coarse' ? 60 : 34
    c.width = c.height = size
    const x = c.getContext('2d')
    x.strokeStyle = ink(style === 'coarse' ? 0.17 : 0.13)
    x.lineWidth = style === 'coarse' ? 1.6 : 1
    x.beginPath(); x.moveTo(0, size); x.lineTo(size, 0); x.stroke()
    x.beginPath(); x.moveTo(0, 0); x.lineTo(size, size); x.stroke()
    return c
  }

  if (style === 'lines') {
    c.width = c.height = 34
    const x = c.getContext('2d')
    x.strokeStyle = ink(0.13)
    x.lineWidth = 1
    x.beginPath(); x.moveTo(0, 0); x.lineTo(c.width, 0); x.stroke()
    x.beginPath(); x.moveTo(0, 0); x.lineTo(0, c.height); x.stroke()
    return c
  }

  if (style === 'diamond') {
    c.width = c.height = 46
    const x = c.getContext('2d')
    x.strokeStyle = ink(0.16)
    x.lineWidth = 1
    const s = 46
    x.beginPath()
    x.moveTo(0, 23); x.lineTo(23, 0); x.lineTo(s, 23); x.lineTo(23, s); x.closePath()
    x.stroke()
    return c
  }

  if (style === 'wave') {
    c.width = 48; c.height = 20
    const x = c.getContext('2d')
    x.strokeStyle = ink(0.16)
    x.lineWidth = 1.2
    for (let row = 0; row < 2; row++) {
      const baseY = row === 0 ? 6 : 16
      x.beginPath()
      for (let i = 0; i <= 48; i += 2) {
        const yy = baseY + Math.sin((i / 48) * Math.PI * 2) * 3
        if (i === 0) x.moveTo(i, yy)
        else x.lineTo(i, yy)
      }
      x.stroke()
    }
    return c
  }

  if (style === 'zigzag') {
    c.width = 32; c.height = 16
    const x = c.getContext('2d')
    x.strokeStyle = ink(0.18)
    x.lineWidth = 1.2
    for (let row = 0; row < 2; row++) {
      const y0 = row === 0 ? 4 : 12
      x.beginPath()
      x.moveTo(0, y0 + 4)
      x.lineTo(8, y0 - 4)
      x.lineTo(16, y0 + 4)
      x.lineTo(24, y0 - 4)
      x.lineTo(32, y0 + 4)
      x.stroke()
    }
    return c
  }

  if (style === 'pinstripe') {
    c.width = 12; c.height = 12
    const x = c.getContext('2d')
    x.strokeStyle = ink(0.14)
    x.lineWidth = 1
    x.beginPath(); x.moveTo(3.5, 0); x.lineTo(3.5, 12); x.stroke()
    x.beginPath(); x.moveTo(8.5, 0); x.lineTo(8.5, 12); x.lineWidth = 2.2; x.strokeStyle = ink(0.07); x.stroke()
    return c
  }

  if (style === 'cross') {
    c.width = c.height = 30
    const x = c.getContext('2d')
    x.strokeStyle = ink(0.2)
    x.lineWidth = 1.2
    const cx = 15, cy = 15, r = 3.5
    x.beginPath(); x.moveTo(cx - r, cy); x.lineTo(cx + r, cy); x.stroke()
    x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx, cy + r); x.stroke()
    return c
  }

  if (style === 'rings') {
    c.width = c.height = 60
    const x = c.getContext('2d')
    x.strokeStyle = ink(0.14)
    ;[6, 13, 20].forEach((r, i) => {
      x.lineWidth = i === 2 ? 1.6 : 1
      x.beginPath(); x.arc(30, 30, r, 0, Math.PI * 2); x.stroke()
    })
    return c
  }

  if (style === 'hex') {
    c.width = c.height = 38
    const x = c.getContext('2d')
    x.strokeStyle = ink(0.17)
    x.lineWidth = 1.2
    const cx = 19, cy = 19, r = 10
    x.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6
      const px = cx + r * Math.cos(a)
      const py = cy + r * Math.sin(a)
      if (i === 0) x.moveTo(px, py)
      else x.lineTo(px, py)
    }
    x.closePath()
    x.stroke()
    return c
  }

  if (style === 'scale') {
    c.width = 34; c.height = 22
    const x = c.getContext('2d')
    x.strokeStyle = ink(0.16)
    x.lineWidth = 1.2
    for (let row = 0; row < 2; row++) {
      const cy = row === 0 ? 0 : 11
      for (let i = 0; i <= 2; i++) {
        const cx = i * 17
        x.beginPath()
        x.arc(cx, cy, 8, 0, Math.PI)
        x.stroke()
      }
    }
    return c
  }

  if (style === 'noise') {
    c.width = c.height = 64
    const x = c.getContext('2d')
    for (let i = 0; i < 260; i++) {
      const px = Math.random() * 64
      const py = Math.random() * 64
      x.fillStyle = ink(dark ? 0.08 + Math.random() * 0.16 : 0.05 + Math.random() * 0.12)
      x.fillRect(px, py, 1.2, 1.2)
    }
    return c
  }

  return null
}

// 把 tile 包成 fabric 图案；fabric 尚未加载时返回 null（缩略图走 textureTile，不受影响）
function gridPattern(style, opts = {}) {
  const tile = textureTile(style, opts)
  return tile && fab ? new fab.Pattern({ source: tile, repeat: 'repeat' }) : null
}

// 素材页缩略图：直接用真实纹理渲染，保证预览和画布一致
export function texturePreviewDataUrl(style, dark = true) {
  const w = 150, h = 90
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const x = c.getContext('2d')
  x.fillStyle = dark ? '#10203a' : '#ffffff'
  x.fillRect(0, 0, w, h)
  if (style && style !== 'none') {
    const tile = textureTile(style, { dark })
    if (tile) {
      const rep = x.createPattern(tile, 'repeat')
      if (rep) {
        x.fillStyle = rep
        x.fillRect(0, 0, w, h)
      }
    }
  }
  return c.toDataURL('image/png')
}

/* ============ 图标块 ============ */
async function makeIcon(item, o) {
  const size = o.size
  const box = new fab.Rect({
    left: 0, top: 0, width: size, height: size,
    rx: Math.round(size * 0.22), ry: Math.round(size * 0.22),
    fill: o.gradientFill || o.fill, originX: 'left', originY: 'top'
  })
  const parts = [box]
  const inner = Math.round(size * 0.5)
  let iconObj = null
  try {
    let url = null
    if (item.customIcon) url = item.customIcon
    else {
      const svg = hardwareIconSvg(item.icon, {
        size: inner, color: '#ffffff', variant: item.iconVariant || 'line', cutout: o.cutout || '#2b7de9'
      })
      if (svg) url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    }
    if (url) {
      const img = await fab.FabricImage.fromURL(url)
      const target = item.customIcon ? Math.round(size * 0.62) : inner
      img.scaleToWidth(target)
      if (img.getScaledHeight() > target) img.scaleToHeight(target)
      img.set({
        left: (size - img.getScaledWidth()) / 2,
        top: (size - img.getScaledHeight()) / 2,
        originX: 'left', originY: 'top'
      })
      iconObj = img
    }
  } catch (e) { iconObj = null }
  if (!iconObj) {
    iconObj = new fab.FabricText((item.label || '?').charAt(0), {
      left: size / 2, top: size / 2, originX: 'center', originY: 'center',
      fontSize: Math.round(size * 0.34), fill: '#ffffff', fontFamily: o.family
    })
  }
  parts.push(iconObj)
  const g = new fab.Group(parts, { left: o.left, top: o.top, ...baseTextProps(o.meta) })
  if (!o.meta) g.set({ evented: false, selectable: false })
  return g
}

/* ============ 媒体图 ============ */
async function makeMedia(m, o) {
  const cover = m && m.cover
  const w = o.w, h = o.h
  const meta = o.meta ? Object.assign({}, o.meta, { baseW: w, baseH: h }) : null
  if (!cover) {
    const phRect = makeRect({ left: o.left, top: o.top, w, h, fill: o.placeholderFill || '#e9eef5', meta })
    phRect.set('_ph', true)
    if (meta) {
      meta.baseScaleX = 1
      meta.baseScaleY = 1
      if (mediaResizable) {
        phRect.set(mediaSelectProps(meta))
        applyPillControls(phRect)
      }
    }
    const objs = [phRect]
    if (o.placeholderText) {
      const t1 = makeText(o.placeholderText, {
        left: o.left + w / 2, top: o.top + h / 2 - 10, size: 18,
        color: o.placeholderColor || '#8a97a8',
        family: o.family, originX: 'center', originY: 'center'
      })
      const t2 = makeText(o.placeholderSub || '在左侧「顶部 / 背景媒体」上传', {
        left: o.left + w / 2, top: o.top + h / 2 + 22, size: 13,
        color: o.placeholderColor2 || '#a6b3c4',
        family: o.family, originX: 'center', originY: 'center'
      })
      // 占位提示只作预览提示，标记后导出成品时隐藏，不把提示“水印”烙在背景图上
      t1.set('_ph', true)
      t2.set('_ph', true)
      objs.push(t1, t2)
    }
    return objs
  }
  const img = await fab.FabricImage.fromURL(cover)
  const fitMode = m.fit || 'contain'
  const scale = fitMode === 'contain'
    ? Math.min(w / img.width, h / img.height)
    : Math.max(w / img.width, h / img.height)
  const centerTop = o.top + (h - img.height * scale) / 2
  // cover 时框比图小：允许在框内上下取景（offsetY 存“图片相对居中位置的偏移”）
  const overflowY = Math.max(0, (img.height * scale - h) / 2)
  const offsetY = fitMode === 'cover'
    ? Math.min(overflowY, Math.max(-overflowY, Number(m.offsetY) || 0))
    : 0
  img.set({
    scaleX: scale, scaleY: scale,
    left: o.left + (w - img.width * scale) / 2,
    top: centerTop + offsetY,
    originX: 'left', originY: 'top'
  })
  if (fitMode === 'cover') {
    // 绝对裁剪窗固定=媒体框；拖动图片即在窗内滑动取景，能一直拖到图的边缘
    img.clipPath = new fab.Rect({
      left: o.left, top: o.top, width: w, height: h,
      originX: 'left', originY: 'top', absolutePositioned: true
    })
  }
  if (meta) {
    meta.baseScaleX = scale
    meta.baseScaleY = scale
    // contain/cover 时图片在框内居中，记住它的初始落点，拖拽用位移量折算，
    // 否则居中偏移会被当成“拖不动 / 到不了边”的差值
    meta.img0Left = img.left
    meta.img0Top = img.top
    meta.centerTop = centerTop
    meta.overflowY = overflowY
    meta.fit = fitMode
    img.set(mediaSelectProps(meta))
    applyPillControls(img)
  } else {
    img.set({ evented: false, selectable: false })
  }
  return [img]
}

/* ============ 配置行框（素材页「框框素材」） ============ */
/** 参照样图的固定红；关闭「跟随主题」时使用 */
const FRAME_RED = '#c62828'
/** 框内上下留白：图标在框内垂直居中的空间 */
const FRAME_PAD_Y = 9
/** 斜切标签块右边缘的倾斜量 */
const FRAME_SKEW = 10
/** 相邻两个框之间的竖向间隙 */
const FRAME_GAP_Y = 12
/** 标签块内图标相对左边的内缩，避免图标压到框线上 */
const FRAME_PAD_X = 14
/** 标签块宽度占整行宽度的比例（参考图里红块只包住图标） */
const FRAME_TAB_RATIO = 0.205
/** 标签文字与标签块右边缘的间距 */
const FRAME_LABEL_PAD = 18
/** 外框四个角的切角长度 */
const FRAME_CHAMFER = 7
/** 值列起点占整行宽度的比例（参考图值列偏右） */
const FRAME_VALUE_RATIO = 0.6
/** 旧版式里 iconY 的默认值（图标在水印位置垂直居中），套框后以此为 0 点算增量 */
const ICON_Y_LEGACY = 25

/**
 * 框颜色：默认用参考图的固定红，开启「跟随主题色」后取当前主题主色。
 * @param {object} config 运行时配置
 * @param {object} theme 解析后的配色
 * @returns {string} 颜色值
 */
function frameColorOf(config, theme) {
  if (config && config.frameFollowTheme) return (theme && theme.primary) || '#2b7de9'
  return FRAME_RED
}

/**
 * 单行框的几何尺寸（相对量，调用方再加 left/top 偏移）。
 * @param {number} rowW 框宽度
 * @param {number} iconSize 图标边长，决定框高
 * @param {number} gap 图标与标签的间距
 * @returns {{h: number, tabW: number}} h=框高，tabW=左侧标签块宽度
 */
function rowFrameGeom(rowW, iconSize, gap) {
  const h = iconSize + FRAME_PAD_Y * 2
  // 红块只装图标：按整行宽度取比例，同时保证图标两侧至少留出内缩
  const tabW = Math.max(
    FRAME_PAD_X + iconSize + 8,
    Math.min(Math.round(rowW * FRAME_TAB_RATIO), Math.round(rowW * 0.32))
  )
  return { h, tabW }
}

/**
 * 画一条配置行的框底板：白底外框 + 左侧标签块 + 标签与值之间的竖分隔条。
 * 只画形，不含文字；文字颜色由 makeRow 按框配色重设。
 * @param {{left: number, top: number, w: number, h: number, tabW: number, style: string, color: string}} o 几何参数
 * @returns {Array<object>} Fabric 对象数组
 */
function buildRowFrame(o) {
  const { left, top, w, h, tabW, style, color } = o
  const c = FRAME_CHAMFER
  // 外框切角八边形：四个角各切一小段，和参考图的收边一致
  const outlinePts = [
    { x: c, y: 0 }, { x: w - c, y: 0 }, { x: w, y: c }, { x: w, y: h - c },
    { x: w - c, y: h }, { x: c, y: h }, { x: 0, y: h - c }, { x: 0, y: c }
  ]
  // 白底先铺（不带描边），标签块盖在左侧，最后补一圈空心描边，外轮廓才不会被标签块吃掉
  const objs = [makeRect({ left, top, w, h, fill: '#ffffff' })]
  if (style !== 'outline') {
    if (style === 'tabRound') {
      objs.push(makeRect({ left, top: top + 1.5, w: tabW, h: h - 3, fill: color, rx: 5 }))
    } else {
      // 斜切块：左边缘竖直，左侧两个角跟着外框一起切角，右边缘向下内收
      objs.push(new fab.Polygon(
        [{ x: c, y: 0 }, { x: tabW, y: 0 }, { x: tabW - FRAME_SKEW, y: h }, { x: c, y: h },
          { x: 0, y: h - c }, { x: 0, y: c }],
        {
          left, top, originX: 'left', originY: 'top',
          fill: color, strokeWidth: 0, objectCaching: false,
          selectable: false, evented: false
        }
      ))
    }
  }
  // 竖分隔条紧跟在标签列之后（细描边框没有标签块，只留一小段留白）
  const barX = left + tabW + FRAME_LABEL_PAD + LABEL_COL
  objs.push(makeRect({ left: barX, top: top + h * 0.22, w: 2.5, h: h * 0.56, fill: color }))
  objs.push(new fab.Polygon(outlinePts, {
    left, top, originX: 'left', originY: 'top',
    fill: 'transparent', stroke: color, strokeWidth: 2,
    objectCaching: false, selectable: false, evented: false
  }))
  return objs
}

/**
 * 生成一个独立的空框（装饰底板），可拖动、四角等比缩放。
 * @param {object} item 画布上的框记录 { id, style, color, x, y, w, cx, cy, centered }
 * @param {object} theme 解析后的配色
 * @param {object} config 运行时配置
 * @returns {object} Fabric Group
 */
function makeFrame(item, theme, config) {
  const style = item.style || 'tab'
  const color = item.color || frameColorOf(config, theme)
  const baseW = 700
  const baseH = 76
  const tabW = Math.round(baseW * FRAME_TAB_RATIO)
  const objs = buildRowFrame({ left: 0, top: 0, w: baseW, h: baseH, tabW, style, color })
  const scale = item.w ? Math.max(0.3, Math.min(2.6, Number(item.w) / baseW)) : 1
  const x = item.centered
    ? Math.round((Number(item.cx) || 400) - (baseW * scale) / 2)
    : Math.round(Number(item.x) || 0)
  const y = item.centered
    ? Math.round((Number(item.cy) || 640) - (baseH * scale) / 2)
    : Math.round(Number(item.y) || 0)
  const g = new fab.Group(objs, {
    left: x, top: y, originX: 'left', originY: 'top',
    scaleX: scale, scaleY: scale,
    lockRotation: true, lockScalingFlip: true, lockUniScaling: true, objectCaching: false,
    hasControls: true, hasBorders: true, borderColor: '#6f5cf0', borderScaleFactor: 1.6,
    cornerColor: '#ffffff', cornerStrokeColor: '#6f5cf0', cornerStyle: 'circle', cornerSize: 16,
    transparentCorners: false,
    _meta: { scope: 'frame', id: item.id, baseW, baseH, baseScaleX: 1, baseScaleY: 1, baseLeft: x, baseTop: y },
    selectable: true, evented: true
  })
  g.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  return g
}

/**
 * 构建画布上所有独立空框。
 * @param {object} config 运行时配置
 * @param {object} theme 解析后的配色
 * @returns {Array<object>} Fabric 对象数组
 */
function buildFrameObjects(config, theme) {
  return (config.frames || []).map((f) => makeFrame(f, theme, config)).filter(Boolean)
}

/* ============ 行（图标 + 标签 + 值） ============ */
const LABEL_COL = 72
async function makeRow(item, idx, o) {
  const typo = o.typo
  const objs = []
  const framed = !!o.frame
  // 细描边框只有白底描边，没有红块，图标不能拿框色当底色
  const boxed = framed && o.frame.style !== 'outline'
  // 图标 Group 的原点是中心：
  // - 不套框：沿用旧版式，中心落在 o.top + iconY（state 默认 25 就是旧版式的垂直居中）
  // - 套框：按框内垂直居中定位，iconY 以旧版式默认值为 0 点做增量，滑杆仍可微调
  const half = o.iconSize / 2
  const iconCx = (framed ? o.left + Math.round(o.frame.tabW / 2) : o.left) + typo.iconX
  const iconCy = framed
    ? o.top + half + (typo.iconY - ICON_Y_LEGACY)
    : o.top + typo.iconY
  const icon = await makeIcon(item, {
    left: iconCx + rowOff(item, 'icon').x,
    top: iconCy + rowOff(item, 'icon').y,
    size: o.iconSize,
    // 套框时底色与红块一致、只留白色描线图标；不套框沿用主色→深色渐变
    fill: boxed ? o.frame.color : undefined,
    gradientFill: boxed ? undefined : gradient(0, 0, o.iconSize, o.iconSize, o.theme.primary, o.theme.primaryDark),
    cutout: boxed ? '#ffffff' : o.theme.primary, family: o.family,
    meta: { scope: 'icon', index: idx, baseLeft: iconCx, baseTop: iconCy }
  })
  objs.push(icon)
  // 标签：套框时落在红块右侧白底上，用框色深红粗体（参考图就是这样）
  const labelX = framed ? o.frame.labelX : o.left + o.iconSize + o.gap
  const labelTop = o.top + (o.iconSize - typo.labelSize * 1.2) / 2
  // baseLeft/baseTop 记的是「偏移为 0 时对象实际落点」，拖动写回时直接减它，不会被全局排版量重复计入
  // 套框与否都叠加全局排版量，保证「元素位置」滑杆始终可用
  const labelBaseX = labelX + typo.labelX
  const labelBaseY = labelTop + typo.labelY
  objs.push(makeText(item.label || '', {
    left: labelBaseX + rowOff(item, 'label').x,
    top: labelBaseY + rowOff(item, 'label').y,
    size: typo.labelSize, bold: framed ? true : typo.labelBold, weight: framed ? 700 : typo.labelWeight, color: framed ? o.frame.color : o.labelColor, family: o.family,
    meta: { scope: 'label', index: idx, baseLeft: labelBaseX, baseTop: labelBaseY }
  }))
  // 值列：套框时按行宽比例右移，落在分隔条右侧的白底
  const valueX = framed ? o.frame.valueX : labelX + LABEL_COL + o.gap
  const valueTop = o.top + (o.iconSize - typo.valueSize * 1.2) / 2
  const valueBaseX = valueX + typo.valueX
  const valueBaseY = valueTop + typo.valueY
  objs.push(makeText(item.value || '', {
    left: valueBaseX + rowOff(item, 'value').x,
    top: valueBaseY + rowOff(item, 'value').y,
    size: typo.valueSize, bold: framed ? false : typo.valueBold, weight: framed ? 400 : typo.valueWeight, color: framed ? o.frame.color : o.valueColor, family: o.family,
    meta: { scope: 'value', index: idx, baseLeft: valueBaseX, baseTop: valueBaseY }
  }))
  return objs
}

async function buildRows(config, typo, theme, o) {
  const out = []
  let y = o.startY
  const gap = o.tech ? 18 : 14
  const frameStyle = config.rowFrame && config.rowFrame !== 'none' ? config.rowFrame : ''
  const rowW = Math.max(240, o.rowW || CARD_WIDTH - o.left * 2)
  const frameColor = frameStyle ? frameColorOf(config, theme) : '#ffffff'
  const geom = frameStyle ? rowFrameGeom(rowW, typo.iconSize, gap) : null
  const step = geom ? geom.h + FRAME_GAP_Y : typo.iconSize + typo.lineGap
  for (let i = 0; i < (config.items || []).length; i++) {
    const item = config.items[i]
    const frame = geom
      ? {
        style: frameStyle,
        color: frameColor,
        tabW: geom.tabW,
        labelX: o.left + geom.tabW + FRAME_LABEL_PAD,
        valueX: o.left + Math.round(rowW * FRAME_VALUE_RATIO)
      }
      : null
    if (frame) {
      // 框在最底层：先画框，再画图标/文字，保证文字压在框上
      out.push(...buildRowFrame({
        left: o.left, top: y - FRAME_PAD_Y, w: rowW, h: geom.h, tabW: geom.tabW,
        style: frameStyle, color: frameColor
      }))
    }
    const rowObjs = await makeRow(item, i, {
      left: o.left, top: y, iconSize: typo.iconSize, gap,
      theme, typo, family: typo.fontFamily,
      labelColor: o.tech ? pickColor(typo.labelColor, '#9fb2cc') : pickColor(typo.labelColor, o.textColor),
      valueColor: o.tech ? pickColor(typo.valueColor, '#f4f8ff') : pickColor(typo.valueColor, o.textColor),
      tech: o.tech,
      frame
    })
    out.push(...rowObjs)
    if (o.tech && !frame && i < config.items.length - 1) {
      out.push(makeRect({ left: o.left, top: y + typo.iconSize + 8, w: o.rowW || 600, h: 1, fill: hexA(theme.accent, 0.26) }))
    }
    y += step
  }
  return { objects: out, endY: y }
}
// 正文是否落在深色背景上：自定义背景（渐变/纯色/图片）按其实际深浅判断，否则按主题
function onDarkBg(config, theme) {
  const bg = bgFor(config, sceneOfLayout(config.layout, config))
  // 科技卡片忽略实景图，按渐变算深浅
  const mode = config.layout === 'tech-card' && bg.mode === 'image' ? 'gradient' : bg.mode
  const active = bg.enabled || config.layout === 'tech-card'
  if (active) {
    if (mode === 'image' && bg.image) {
      if (bg.imageLum != null) return Number(bg.imageLum) < 0.55
      const info = findBackgroundByFile(bg.image)
      return info ? info.dark : true
    }
    if (mode === 'solid') {
      const l = hexLum(bg.solid)
      if (l != null) return l < 0.55
    } else {
      const l1 = hexLum(bg.from)
      const l2 = hexLum(bg.to)
      if (l1 != null && l2 != null) return (l1 + l2) / 2 < 0.55
    }
  }
  // 科技卡片自带深色底；其他布局未启用自定义背景时是白底
  return config.layout === 'tech-card'
}

async function buildClassicLike(config, theme, typo, layout) {
  const objs = []
  const textColor = onDarkBg(config, theme) ? '#f1f5f9' : '#1f2937'
  const m = config.media || {}
  const isMediaTop = layout === 'media-top'
  const mw = isMediaTop ? Math.max(100, Math.min(CARD_WIDTH, Number(m.width) || CARD_WIDTH)) : CARD_WIDTH
  const mh = isMediaTop ? Math.max(80, Number(m.height) || 400) : 400
  const mx = isMediaTop ? Number(m.x) || 0 : 0
  const my = isMediaTop ? Math.max(0, Number(m.y) || 0) : 0
  // 媒体区宽度小于画布时默认水平居中，X 偏移在此基础上叠加
  const ml = mx + (CARD_WIDTH - mw) / 2
  if (isMediaTop) {
    const media = await makeMedia(m, {
      left: ml, top: my, w: mw, h: mh, family: typo.fontFamily,
      placeholderFill: theme.primaryDark, placeholderText: '请上传顶部图片或视频', meta: null
    })
    objs.push(...media)
    objs.push(makeRect({ left: ml, top: my + mh - 170, w: mw, h: 170, fill: gradient(0, 0, 0, 170, 'rgba(0,0,0,0)', 'rgba(0,0,0,0.68)') }))
    objs.push(makeText(config.roomName || '', {
      left: ml + mw / 2 + typo.titleX, top: my + mh - 34 - typo.titleSize + typo.titleY,
      size: typo.titleSize, bold: typo.titleBold, weight: typo.titleWeight, color: pickColor(typo.titleColor, '#ffffff'),
      family: typo.fontFamily, originX: 'center', shadow: 'rgba(0,0,0,0.45)',
      meta: { scope: 'title', baseLeft: ml + mw / 2, baseTop: my + mh - 34 - typo.titleSize }
    }))
  } else {
    objs.push(makeRect({ left: 0, top: 0, w: CARD_WIDTH, h: 400, fill: gradient(0, 0, CARD_WIDTH, 400, theme.primaryDark, theme.accent, theme.primary) }))
    objs.push(makeText(config.roomName || '', {
      left: CARD_WIDTH / 2 + typo.titleX, top: 200 + typo.titleY,
      size: typo.titleSize, bold: typo.titleBold, weight: typo.titleWeight, color: pickColor(typo.titleColor, '#ffffff'),
      family: typo.fontFamily, originX: 'center', originY: 'center', shadow: 'rgba(0,0,0,0.35)',
      meta: { scope: 'title', baseLeft: CARD_WIDTH / 2, baseTop: 200 }
    }))
  }
  let y = my + mh + 28 + typo.vOffset
  objs.push(makeText(config.subtitle || '', {
    left: CARD_WIDTH / 2 + typo.subtitleX, top: y + typo.subtitleY,
    size: typo.subtitleSize, bold: typo.subtitleBold, weight: typo.subtitleWeight, color: pickColor(typo.subtitleColor, onDarkBg(config, theme) ? '#c7d2e0' : theme.primary),
    family: typo.fontFamily, originX: 'center',
    meta: { scope: 'subtitle', baseLeft: CARD_WIDTH / 2, baseTop: y }
  }))
  y += typo.subtitleSize * 1.2 + 20
  const rows = await buildRows(config, typo, theme, { left: typo.hPadding, startY: y, textColor })
  objs.push(...rows.objects)
  // 机位号改用素材页「机位素材」拖入，布局里不再内置
  return objs
}

async function buildMediaCard(config, theme, typo) {
  const objs = []
  const m = config.media || {}
  const mw = Math.max(100, m.width || 800)
  const mh = Math.max(80, m.height || 438)
  const mx = m.x || 0, my = m.y || 0
  // 实景/AI 背景：遮罩从媒体区下沿开始压暗，文字一律走浅色
  const scrim = photoScrim(config, my + mh - 36)
  if (scrim) objs.push(scrim)
  const photo = photoInfo(config)
  const textColor = onDarkBg(config, theme) ? '#f1f5f9' : '#1f2937'
  const darkBg = onDarkBg(config, theme)
  // 浅底上深色主题（深空黑/黑金）用它的深色主色，避免亮色在白底上看不清
  const ink = theme.dark ? theme.primaryDark : theme.primary
  // 媒体区宽度小于画布时默认水平居中
  const ml = mx + (CARD_WIDTH - mw) / 2
  const media = await makeMedia(m, {
    left: ml, top: my, w: mw, h: mh, family: typo.fontFamily,
    // 深色背景时用半透明占位，避免一块浅灰把背景切断；提示文字同步调亮
    placeholderFill: darkBg ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
    placeholderColor: darkBg ? '#b9c8dd' : '#8a97a8',
    placeholderColor2: darkBg ? '#7d8fa6' : '#a6b3c4',
    placeholderText: '请上传图片或视频', meta: { scope: 'media', baseLeft: ml, baseTop: 0 }
  })
  objs.push(...media)
  let y = my + mh + 26
  // 有实景背景时标题/副标题用高对比浅色并加轻微投影，避免压在原图亮处看不清
  const titleOnPhoto = photo && photo.dark ? '#ffffff' : (darkBg ? theme.accent : ink)
  const subOnPhoto = photo && photo.dark ? '#e2ecf8' : theme.accent
  objs.push(makeText(config.roomName || '', {
    left: CARD_WIDTH / 2 + typo.titleX, top: y + typo.titleY,
    size: typo.titleSize, bold: typo.titleBold, weight: typo.titleWeight, color: pickColor(typo.titleColor, titleOnPhoto),
    family: typo.fontFamily, originX: 'center', shadow: photo && photo.dark ? 'rgba(0,0,0,0.45)' : null,
    meta: { scope: 'title', baseLeft: CARD_WIDTH / 2, baseTop: y }
  }))
  y += typo.titleSize * 1.2 + 6
  objs.push(makeText(config.subtitle || '', {
    left: CARD_WIDTH / 2 + typo.subtitleX, top: y + typo.subtitleY,
    size: typo.subtitleSize, bold: typo.subtitleBold, weight: typo.subtitleWeight, color: pickColor(typo.subtitleColor, subOnPhoto),
    family: typo.fontFamily, originX: 'center',
    meta: { scope: 'subtitle', baseLeft: CARD_WIDTH / 2, baseTop: y }
  }))
  y += typo.subtitleSize * 1.2 + 22
  const rows = await buildRows(config, typo, theme, { left: typo.hPadding, startY: y, textColor })
  objs.push(...rows.objects)
  // 机位号（A-01 胶囊）不再内置：改用素材页「机位素材」拖入，位置/大小/颜色可自定
  return objs
}

/**
 * 横屏布局（1280×800）：左侧媒体大图占满高度，右侧标题 + 分隔线 + 配置行。
 * 媒体区仍由「媒体区尺寸与位置」滑块控制（宽度/高度/XY），默认 596×696 贴左边距。
 */
async function buildLandscape(config, theme, typo) {
  const W = LANDSCAPE_WIDTH
  const H = LANDSCAPE_HEIGHT
  const objs = []
  const family = typo.fontFamily
  const bg = bgFor(config, sceneOfLayout(config.layout, config))
  // 用实景/背景图时压一层横向暗罩，保证右侧文字始终可读
  if (bg.mode === 'image' && bg.image) {
    const scrim = makeRect({
      left: 0, top: 0, w: W, h: H,
      fill: gradient(0, 0, W, 0, 'rgba(4,10,20,0.82)', 'rgba(4,10,20,0.55)')
    })
    scrim.set({ evented: false, selectable: false })
    objs.push(scrim)
  }
  const P = 40
  const framePad = 12
  const m = config.media || {}
  const mw = Math.max(100, Math.min(W - 240, Number(m.width) || 596))
  const mh = Math.max(80, Math.min(H - P * 2 - framePad * 2, Number(m.height) || 696))
  const mx = Number(m.x) || 0
  const my = Math.max(0, Math.min(H - mh - P * 2 - framePad * 2, Number(m.y) || 0))
  const frameX = P + mx
  const frameY = P + my
  // 媒体外框：圆角 + 主题色细描边，压住照片边缘不发虚
  objs.push(makeRect({
    left: frameX, top: frameY, w: mw + framePad * 2, h: mh + framePad * 2,
    rx: 16, ry: 16, fill: 'rgba(8,18,38,0.35)', stroke: hexA(theme.accent, 0.42), strokeWidth: 1
  }))
  const mediaObjs = await makeMedia(m, {
    left: frameX + framePad, top: frameY + framePad, w: mw, h: mh, family,
    placeholderFill: 'rgba(255,255,255,0.07)', placeholderColor: '#b9c8dd', placeholderColor2: '#7d8fa6',
    placeholderText: '视频 / 图片（在左侧上传）',
    meta: { scope: 'media', baseLeft: frameX + framePad, baseTop: frameY + framePad }
  })
  objs.push(...mediaObjs)

  // 右侧信息栏：顶部小标 / 房间名 / 副标题 / 分隔线 / 配置行 / 页脚
  const rightL = frameX + mw + framePad * 2 + 44
  const rowW = Math.max(240, W - rightL - P)
  objs.push(makeText('TECH CONFIG', { left: rightL, top: 60, size: 14, color: theme.accent, bold: true, family, meta: null }))
  objs.push(makeText(config.roomName || '', {
    left: rightL + typo.titleX, top: 84 + typo.titleY,
    size: typo.titleSize, bold: typo.titleBold, weight: typo.titleWeight, color: pickColor(typo.titleColor, theme.accent), family,
    meta: { scope: 'title', baseLeft: rightL, baseTop: 84 }
  }))
  const subY = 84 + typo.titleSize * 1.2 + 14
  objs.push(makeText(config.subtitle || '', {
    left: rightL + typo.subtitleX, top: subY + typo.subtitleY,
    size: typo.subtitleSize, bold: typo.subtitleBold, weight: typo.subtitleWeight, color: pickColor(typo.subtitleColor, '#9fb2cc'), family,
    meta: { scope: 'subtitle', baseLeft: rightL, baseTop: subY }
  }))
  const lineY = subY + typo.subtitleSize * 1.2 + 22
  objs.push(makeRect({ left: rightL, top: lineY, w: rowW, h: 2, fill: gradient(rightL, 0, rightL + rowW, 0, theme.primary, hexA(theme.primary, 0)) }))

  const rows = await buildRows(config, typo, theme, {
    left: rightL, startY: lineY + 30, rowW, tech: true, textColor: '#f1f5f9'
  })
  objs.push(...rows.objects)

  // 页脚：底部渐变短线 + 英文小标（机位号仍由素材页「机位素材」拖入）
  const footY = H - 56
  objs.push(makeRect({ left: rightL, top: footY, w: 180, h: 2, fill: gradient(rightL, 0, rightL + 180, 0, theme.primary, hexA(theme.primary, 0)) }))
  objs.push(makeText('ESPORTS · TECHNOLOGY', { left: W - P, top: footY - 6, size: 13, color: '#7d93b5', family, originX: 'right', meta: null }))
  return objs
}

async function buildMediaBg(config, theme, typo) {
  const objs = []
  const media = await makeMedia(config.media || {}, {
    left: 0, top: 0, w: CARD_WIDTH, h: CARD_HEIGHT, family: typo.fontFamily,
    placeholderFill: theme.primaryDark, placeholderText: '请上传背景图片或视频', meta: null
  })
  objs.push(...media)
  objs.push(makeRect({ left: 0, top: 0, w: CARD_WIDTH, h: CARD_HEIGHT, fill: 'rgba(0,0,0,0.48)' }))
  let y = 46
  objs.push(makeText(config.roomName || '', {
    left: CARD_WIDTH / 2 + typo.titleX, top: y + typo.titleY,
    size: typo.titleSize, bold: typo.titleBold, weight: typo.titleWeight, color: pickColor(typo.titleColor, '#ffffff'),
    family: typo.fontFamily, originX: 'center', shadow: 'rgba(0,0,0,0.5)',
    meta: { scope: 'title', baseLeft: CARD_WIDTH / 2, baseTop: y }
  }))
  y += typo.titleSize * 1.2 + 22 + typo.vOffset
  objs.push(makeText(config.subtitle || '', {
    left: CARD_WIDTH / 2 + typo.subtitleX, top: y + typo.subtitleY,
    size: typo.subtitleSize, bold: typo.subtitleBold, weight: typo.subtitleWeight, color: pickColor(typo.subtitleColor, '#e8eef7'),
    family: typo.fontFamily, originX: 'center',
    meta: { scope: 'subtitle', baseLeft: CARD_WIDTH / 2, baseTop: y }
  }))
  y += typo.subtitleSize * 1.2 + 20
  const rows = await buildRows(config, typo, theme, { left: typo.hPadding, startY: y, textColor: '#f1f5f9' })
  objs.push(...rows.objects)
  // 机位号改用素材页「机位素材」拖入，布局里不再内置
  return objs
}

async function buildCompact(config, theme, typo) {
  const objs = []
  const textColor = onDarkBg(config, theme) ? '#f1f5f9' : '#1f2937'
  let y = 52
  objs.push(makeText(config.roomName || '', {
    left: CARD_WIDTH / 2 + typo.titleX, top: y + typo.titleY,
    size: typo.titleSize, bold: typo.titleBold, weight: typo.titleWeight, color: pickColor(typo.titleColor, onDarkBg(config, theme) ? '#ffffff' : theme.primary),
    family: typo.fontFamily, originX: 'center',
    meta: { scope: 'title', baseLeft: CARD_WIDTH / 2, baseTop: y }
  }))
  y += typo.titleSize * 1.2 + 24 + typo.vOffset
  objs.push(makeText(config.subtitle || '', {
    left: CARD_WIDTH / 2 + typo.subtitleX, top: y + typo.subtitleY,
    size: typo.subtitleSize, bold: typo.subtitleBold, weight: typo.subtitleWeight, color: pickColor(typo.subtitleColor, onDarkBg(config, theme) ? '#c7d2e0' : theme.primary),
    family: typo.fontFamily, originX: 'center',
    meta: { scope: 'subtitle', baseLeft: CARD_WIDTH / 2, baseTop: y }
  }))
  y += typo.subtitleSize * 1.2 + 20
  const rows = await buildRows(config, typo, theme, { left: typo.hPadding, startY: y, textColor })
  objs.push(...rows.objects)
  // 机位号改用素材页「机位素材」拖入，布局里不再内置
  return objs
}

/**
 * 科技卡片布局：深色圆角卡片 + 图标列 + 标签列 + 值列 + 分隔线，右上角发光描边。
 * @param {object} config 运行时配置
 * @param {object} theme 解析后的配色
 * @param {object} typo 解析后的排版参数
 * @returns {Promise<Array<object>>} 该布局的对象数组
 */
async function buildTechCard(config, theme, typo) {
  const objs = []
  const scrimTech = photoScrim(config)
  if (scrimTech) objs.push(scrimTech)
  const family = typo.fontFamily
  const L = 40
  objs.push(makeText('TECH CONFIG', { left: L, top: 44, size: 14, color: theme.accent, bold: true, family, meta: null }))
  // 右上 NO. 机号胶囊已移除，机位号改用「机位素材」

  objs.push(makeText(config.roomName || '', {
    left: L + typo.titleX, top: 44 + 22 + typo.titleY,
    size: typo.titleSize, bold: typo.titleBold, weight: typo.titleWeight, color: pickColor(typo.titleColor, theme.accent), family,
    meta: { scope: 'title', baseLeft: L, baseTop: 44 + 22 }
  }))
  const subY = 44 + 22 + typo.titleSize * 1.2 + 12
  objs.push(makeText(config.subtitle || '', {
    left: L + typo.subtitleX, top: subY + typo.subtitleY,
    size: typo.subtitleSize, bold: typo.subtitleBold, weight: typo.subtitleWeight, color: pickColor(typo.subtitleColor, theme.accent), family,
    meta: { scope: 'subtitle', baseLeft: L, baseTop: subY }
  }))
  const lineY = subY + typo.subtitleSize * 1.2 + 24
  const lineStyle = config.lineStyle || 'accent'
  if (lineStyle === 'solid') {
    objs.push(makeRect({ left: L, top: lineY, w: CARD_WIDTH - L * 2, h: 2, fill: theme.primary }))
  } else if (lineStyle === 'thick') {
    objs.push(makeRect({ left: L, top: lineY, w: CARD_WIDTH - L * 2, h: 6, fill: theme.primary }))
  } else if (lineStyle === 'dashed') {
    const segW = 26, gapW = 16
    for (let x = L; x < CARD_WIDTH - L; x += segW + gapW) {
      objs.push(makeRect({ left: x, top: lineY, w: Math.min(segW, CARD_WIDTH - L - x), h: 2, fill: theme.accent }))
    }
  } else {
    objs.push(makeRect({ left: L, top: lineY, w: CARD_WIDTH - L * 2, h: 2, fill: gradient(L, 0, CARD_WIDTH - L, 0, theme.primary, hexA(theme.primary, 0)) }))
  }

  // 中间深色框：内部放视频/图片，尺寸跟随「媒体区尺寸与位置」
  const cardY = lineY + 24
  const mediaPad = 14
  const m = config.media || {}
  const defaultW = CARD_WIDTH - L * 2 - mediaPad * 2
  const rowsBottom = CARD_HEIGHT - 34 - 60
  const minRowsH = 240
  const maxMh = Math.max(120, rowsBottom - 26 - cardY - mediaPad * 2 - minRowsH)
  const mw = Math.max(100, Math.min(defaultW, Number(m.width) || defaultW))
  const mh = Math.max(80, Math.min(maxMh, Number(m.height) || 432))
  const mx = Number(m.x) || 0
  const my = Math.max(0, Number(m.y) || 0)
  const frameW = mw + mediaPad * 2
  const frameH = mh + mediaPad * 2
  const frameX = (CARD_WIDTH - frameW) / 2 + mx
  const frameY = cardY + my
  objs.push(makeRect({ left: frameX, top: frameY, w: frameW, h: frameH, rx: 14, ry: 14, fill: 'rgba(8,18,38,0.42)', stroke: hexA(theme.accent, 0.4), strokeWidth: 1 }))
  const mediaObjs = await makeMedia(m, {
    left: frameX + mediaPad, top: frameY + mediaPad, w: mw, h: mh,
    family, placeholderText: '视频 / 图片（在左侧上传）', placeholderFill: 'rgba(255,255,255,0.06)',
    meta: { scope: 'media', baseLeft: frameX + mediaPad, baseTop: frameY + mediaPad }
  })
  objs.push(...mediaObjs)

  // 配置行：移到深色框外面（下方）；整块比标题/媒体框再往右让一点，视觉上不那么贴边
  const ROW_SHIFT = 24
  const rowL = L + ROW_SHIFT
  const rowsTop = frameY + frameH + 26
  const rowsAreaH = rowsBottom - rowsTop
  const rowH = rowsAreaH / Math.max(1, (config.items || []).length)
  for (let i = 0; i < (config.items || []).length; i++) {
    const item = config.items[i]
    const ry = rowsTop + i * rowH + (rowH - typo.iconSize) / 2
    const rowObjs = await makeRow(item, i, {
      left: rowL, top: ry, iconSize: typo.iconSize, gap: 18, theme, typo, family,
      labelColor: pickColor(typo.labelColor, '#9fb2cc'), valueColor: pickColor(typo.valueColor, '#f4f8ff'), tech: true
    })
    objs.push(...rowObjs)
    if (i < config.items.length - 1) {
      // 分隔线左端对齐图标左缘，不跟着行内容一起右移
      objs.push(makeRect({ left: L, top: rowsTop + (i + 1) * rowH, w: CARD_WIDTH - L * 2, h: 1, fill: hexA(theme.accent, 0.26) }))
    }
  }
  const footY = CARD_HEIGHT - 34 - 20
  objs.push(makeRect({ left: L, top: footY, w: 200, h: 2, fill: gradient(L, 0, L + 200, 0, hexA(theme.primary, 0), theme.primary) }))
  objs.push(makeText('ESPORTS · TECHNOLOGY', { left: CARD_WIDTH - L, top: footY - 8, size: 13, color: '#7d93b5', family, originX: 'right', meta: null }))
  return objs
}

/* ============ 背景（操作传入的 canvas，支持渐变/纯色/图片） ============ */
async function applyBackground(canvas, config, layout, size) {
  const sz = size || { w: CARD_WIDTH, h: CARD_HEIGHT }
  // 整幅底图版式：背景是版式自带的整幅图；可在「背景设置」里换成别的图、调缩放/位移/透明度
  const dinBg = bgBackgroundOf(layout, config)
  if (dinBg) {
    canvas.backgroundColor = dinBg.color || '#ffffff'
    canvas.backgroundImage = null
    try {
      const dimg = await fab.FabricImage.fromURL(dinBg.src)
      const scale = Math.max(sz.w / dimg.width, sz.h / dimg.height) * (dinBg.zoom || 1)
      const dw = dimg.width * scale
      const dh = dimg.height * scale
      dimg.set({
        left: (sz.w - dw) / 2 + (dinBg.shiftX || 0),
        top: (sz.h - dh) / 2 + (dinBg.shiftY || 0),
        scaleX: scale, scaleY: scale, originX: 'left', originY: 'top',
        opacity: dinBg.opacity == null ? 1 : dinBg.opacity
      })
      canvas.backgroundImage = dimg
    } catch (e) { /* 加载失败时用底色兜底 */ }
    return
  }
  const theme = resolveTheme(config.themeId, config.themeOverrides)
  const bg = bgFor(config, sceneOfLayout(layout, config))
  // 「科技卡片」「横屏」深色底属于布局本身；其他布局的底色只由「背景设置」决定，
  // 未启用自定义背景时固定白底，避免选「深空黑/黑金」主题时整张画布被刷黑。
  // 主题只改配色，不参与底色：画布始终由「背景设置」或布局本身决定，
  // 避免选深空黑 / 黑金时整张卡被刷成黑底。
  const useCustom = layout === 'tech-card' || layout === 'landscape' || bg.enabled
  canvas.backgroundColor = '#ffffff'
  canvas.backgroundImage = null
  let isDark = layout === 'tech-card' || layout === 'landscape'
  // 科技卡片自带深色底：实景背景图会整张盖住、把上半部分的配置行压掉，这里忽略 image，退回渐变
  const mode = layout === 'tech-card' && bg.mode === 'image' ? 'gradient' : bg.mode
  if (useCustom) {
    if (mode === 'image' && bg.image) {
      try {
        const img = await fab.FabricImage.fromURL(bg.image)
        const scale = Math.max(sz.w / img.width, sz.h / img.height)
        img.set({
          left: (sz.w - img.width * scale) / 2,
          top: (sz.h - img.height * scale) / 2,
          scaleX: scale, scaleY: scale, originX: 'left', originY: 'top'
        })
        canvas.backgroundImage = img
        const info = findBackgroundByFile(bg.image)
        isDark = bg.imageLum != null ? Number(bg.imageLum) < 0.55 : (info ? !!info.dark : true)
      } catch (e) {
        canvas.backgroundColor = '#0b1220'
        isDark = true
      }
    } else if (mode === 'solid') {
      canvas.backgroundColor = bg.solid || '#0c1830'
      const l = hexLum(bg.solid)
      isDark = l != null ? l < 0.55 : true
    } else {
      canvas.backgroundColor = angleGradient(sz.w, sz.h, bg.angle ?? 135, bg.from || '#0b1220', bg.to || '#16233f')
      const l1 = hexLum(bg.from)
      const l2 = hexLum(bg.to)
      isDark = l1 != null && l2 != null ? (l1 + l2) / 2 < 0.55 : true
    }
  }
  // 纹理与底色彻底解耦：选了纹理只叠纹理层，不改「背景设置」的底色
  const gridStyle = bg.grid === true ? 'fine' : String(bg.grid || 'none')
  if (gridStyle !== 'none') {
    const pattern = gridPattern(gridStyle, { dark: isDark })
    if (pattern) {
      const grid = makeRect({ left: 0, top: 0, w: sz.w, h: sz.h, fill: pattern })
      grid.set({ evented: false, selectable: false, _isGrid: true })
      canvas.add(grid) // 最先添加，位于内容之下
    }
  }
}

/* ============ 拖入画布的装饰线（素材页「线条素材」拖拽生成） ============ */
const DECO_STYLES = ['accent', 'solid', 'thick', 'dashed']

function makeDecoLine(item, theme) {
  const style = DECO_STYLES.indexOf(item.style) >= 0 ? item.style : 'accent'
  const w = Math.max(60, Math.round(Number(item.w) || 320))
  const padH = 14 // 命中区高度（比线本身高，方便用鼠标抓）
  const thick = style === 'thick' ? 7 : 3
  const x = Math.round(Number(item.x) || 0)
  const y = Math.round(Number(item.y) || 0)
  const parts = [new fab.Rect({
    left: 0, top: 0, width: w, height: padH, fill: 'rgba(255,255,255,0.002)',
    originX: 'left', originY: 'top', selectable: false, evented: false, stroke: null
  })]
  const lineTop = Math.round((padH - thick) / 2)
  if (style === 'dashed') {
    const segW = Math.max(12, Math.round(w / 12))
    const gapW = Math.max(8, Math.round(w / 24))
    for (let cx = 0; cx < w; cx += segW + gapW) {
      parts.push(new fab.Rect({
        left: cx, top: lineTop, width: Math.min(segW, w - cx), height: thick,
        fill: theme.accent, originX: 'left', originY: 'top', selectable: false, evented: false
      }))
    }
  } else {
    const fill = style === 'accent' ? gradient(0, 0, w, 0, theme.primary, hexA(theme.primary, 0)) : theme.primary
    parts.push(new fab.Rect({
      left: 0, top: lineTop, width: w, height: thick,
      fill, originX: 'left', originY: 'top', selectable: false, evented: false
    }))
  }
  const g = new fab.Group(parts, {
    left: x, top: y, originX: 'left', originY: 'top',
    lockRotation: true, lockScalingFlip: true, subTargetCheck: false, objectCaching: false,
    hasControls: true, hasBorders: true, borderColor: '#6f5cf0', borderScaleFactor: 1.6,
    cornerColor: '#ffffff', cornerStrokeColor: '#6f5cf0', cornerStyle: 'circle', cornerSize: 16,
    transparentCorners: false,
    _meta: { scope: 'deco', id: item.id, baseW: w, baseLeft: x, baseTop: y, baseScaleX: 1 },
    selectable: true, evented: true
  })
  // 只留左右两个把手：线只允许水平拉长，不能旋转/竖向变形
  g.setControlsVisibility({ mt: false, mb: false, tl: false, tr: false, bl: false, br: false, mtr: false })
  return g
}

function buildDecoObjects(config, theme) {
  const list = config.decoLines || []
  return list.map((d) => makeDecoLine(d, theme)).filter(Boolean)
}

/* ============ 拖入画布的机位牌（素材页「机位素材」拖拽生成） ============ */
const BOOTH_STYLES = ['pill', 'round', 'square', 'tag', 'neon']

function makeBooth(item, theme, fallbackText, family) {
  const style = BOOTH_STYLES.indexOf(item.style) >= 0 ? item.style : 'pill'
  // 文字默认跟随「基础信息」里的机位号，改机位号所有机位牌一起变
  const text = String(item.text || fallbackText || 'A-01')
  const color = item.color || theme.accent || '#e53935'
  const t = new fab.IText(text, {
    fontSize: 24, fontWeight: '700', fontFamily: family, fill: '#ffffff',
    left: 0, top: 0, originX: 'center', originY: 'center',
    selectable: false, evented: false
  })
  const tw = Math.round(t.width + 6)
  const th = Math.round(t.height)
  let w, h, rx, fill = color, stroke = null, strokeW = 0
  if (style === 'round') {
    w = Math.max(tw + 30, th + 28); h = th + 26; rx = Math.min(w, h) / 2
  } else if (style === 'square') {
    w = tw + 30; h = th + 18; rx = 4
  } else if (style === 'tag') {
    w = tw + 26; h = th + 16; rx = 3
  } else if (style === 'neon') {
    w = tw + 32; h = th + 18; rx = 7; fill = 'rgba(6,12,22,0.86)'; stroke = color; strokeW = 2
  } else {
    w = tw + 36; h = th + 18; rx = h / 2
  }
  const bg = new fab.Rect({
    left: 0, top: 0, width: w, height: h, rx, ry: rx,
    fill: style === 'tag' ? hexA(color, 0.16) : fill,
    stroke: style === 'tag' ? color : stroke,
    strokeWidth: style === 'tag' ? 1 : strokeW,
    originX: 'left', originY: 'top', selectable: false, evented: false
  })
  t.set({
    left: w / 2, top: h / 2, fill: style === 'tag' ? color : '#ffffff',
    shadow: style === 'neon' ? new fab.Shadow({ color: hexA(color, 0.6), blur: 8, offsetX: 0, offsetY: 0 }) : null
  })
  const savedW = Number(item.w) || 0
  const scale = savedW ? Math.max(0.4, Math.min(4, savedW / w)) : 1
  // 刚拖/点进来时按落点居中；之后按保存的 x/y 定位
  const x = item.centered
    ? Math.round((Number(item.cx) || 0) - (w * scale) / 2)
    : Math.round(Number(item.x) || 0)
  const y = item.centered
    ? Math.round((Number(item.cy) || 0) - (h * scale) / 2)
    : Math.round(Number(item.y) || 0)
  const g = new fab.Group([bg, t], {
    left: x, top: y, originX: 'left', originY: 'top',
    scaleX: scale, scaleY: scale,
    lockRotation: true, lockScalingFlip: true, lockUniScaling: true, objectCaching: false,
    hasControls: true, hasBorders: true, borderColor: '#6f5cf0', borderScaleFactor: 1.6,
    cornerColor: '#ffffff', cornerStrokeColor: '#6f5cf0', cornerStyle: 'circle', cornerSize: 16,
    transparentCorners: false,
    _meta: { scope: 'booth', id: item.id, baseW: w, baseH: h, baseScaleX: 1, baseScaleY: 1, baseLeft: x, baseTop: y },
    selectable: true, evented: true
  })
  // 四角等比缩放（拖大拖小），不要旋转/中边拉伸，避免文字被拉扁
  g.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false, mtr: false })
  return g
}

function buildBoothObjects(config, theme, typo) {
  const list = config.booths || []
  return list.map((b) => makeBooth(b, theme, config.machineNo, typo.fontFamily)).filter(Boolean)
}

// 图片背景（尤其 AI 生成的实景图）上压一层渐变遮罩，保证文字始终看得清
// imageLum 由 app 在应用背景时算出（0 全黑 ~ 1 全白），没有该值就不加遮罩
function photoInfo(config) {
  // 科技卡片不支持实景图（渲染层会忽略），也就不需要压暗罩
  if (config.layout === 'tech-card') return null
  const bg = bgFor(config, sceneOfLayout(config.layout, config))
  if (!bg.enabled || bg.mode !== 'image' || bg.imageLum == null) return null
  return { dark: Number(bg.imageLum) < 0.55 }
}

function photoScrim(config, fromTop) {
  const info = photoInfo(config)
  if (!info) return null
  const top = Math.max(0, Math.min(CARD_HEIGHT - 60, fromTop == null ? 0 : fromTop))
  const h = CARD_HEIGHT - top
  // 顶部留一点原图呼吸感，越往下越实，保证标题和配置行的对比度
  const c1 = info.dark ? 'rgba(4,10,20,0.30)' : 'rgba(255,255,255,0.26)'
  const c2 = info.dark ? 'rgba(4,10,20,0.62)' : 'rgba(255,255,255,0.54)'
  const c3 = info.dark ? 'rgba(4,10,20,0.76)' : 'rgba(255,255,255,0.68)'
  const r = makeRect({ left: 0, top, w: CARD_WIDTH, h, fill: gradient(0, 0, 0, h, c1, c3, c2) })
  r.set({ evented: false, selectable: false, _scrim: true })
  return r
}

/* ============ 自由编辑元素（空白布局：用户自己往里放东西） ============ */
function freeSelectProps(meta, extra) {
  return Object.assign({
    hasControls: false,
    hasBorders: true,
    borderColor: '#2b7de9',
    borderScaleFactor: 1.4,
    cornerColor: '#ffffff',
    cornerStrokeColor: '#2b7de9',
    cornerStyle: 'circle',
    cornerSize: 14,
    transparentCorners: false,
    lockRotation: true,
    lockScalingFlip: true,
    padding: 2,
    _meta: meta,
    selectable: true,
    evented: true,
    objectCaching: false
  }, extra || {})
}

function freeMeta(el, extra) {
  return Object.assign({ scope: 'free', id: el.id, type: el.type }, extra || {})
}

function freeAlpha(el) {
  const a = Number(el.opacity)
  return Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 1
}

function freeTextObject(el, family) {
  // 用 Textbox：宽度固定、可换行、可左/中/右对齐，最接近设计工具里的「文本框」
  const t = new fab.Textbox(String(el.text == null ? '' : el.text), {
    left: Number(el.x) || 0, top: Number(el.y) || 0,
    width: Math.max(40, Number(el.w) || 420),
    fontSize: Math.max(8, Number(el.size) || 32),
    fontWeight: String(el.weight || 400),
    fontFamily: family || 'SimHei',
    fill: el.color || '#1c2b45',
    textAlign: el.align || 'left',
    lineHeight: Math.max(0.8, Number(el.lineHeight) || 1.25),
    charSpacing: Number(el.charSpacing) || 0,
    originX: 'left', originY: 'top',
    ...freeSelectProps(freeMeta(el, { baseLeft: Number(el.x) || 0, baseTop: Number(el.y) || 0, baseW: Number(el.w) || 420 }))
  })
  t.set({ opacity: freeAlpha(el) })
  return t
}

async function freeIconObject(el) {
  const size = Math.round(Math.max(20, Math.min(600, Number(el.size) || 96)))
  const radius = Math.max(0, Math.min(size / 2, Number(el.radius) == null ? Math.round(size * 0.22) : Number(el.radius)))
  const tile = el.fill === 'none' ? null : (el.fill || '#2b7de9')
  const parts = []
  if (tile) {
    parts.push(new fab.Rect({
      left: 0, top: 0, width: size, height: size, rx: radius, ry: radius,
      fill: tile, originX: 'left', originY: 'top'
    }))
  }
  const inner = Math.round(size * (tile ? 0.52 : 0.9))
  let glyph = null
  try {
    // 纹样素材走自己的 SVG；硬件图标走原图标库
    const svg = ornamentSvg(el.iconId, {
      size: inner,
      color: el.iconColor || (tile ? '#ffffff' : '#2b7de9')
    }) || hardwareIconSvg(el.iconId, {
      size: inner,
      color: el.iconColor || (tile ? '#ffffff' : '#2b7de9'),
      variant: el.iconVariant || 'line',
      cutout: tile || '#ffffff'
    })
    if (svg) {
      const img = await fab.FabricImage.fromURL('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))
      img.scaleToWidth(inner)
      if (img.getScaledHeight() > inner) img.scaleToHeight(inner)
      img.set({
        left: Math.round((size - img.getScaledWidth()) / 2),
        top: Math.round((size - img.getScaledHeight()) / 2),
        originX: 'left', originY: 'top'
      })
      glyph = img
    }
  } catch (e) { glyph = null }
  if (!glyph) {
    glyph = new fab.FabricText('?', {
      left: size / 2, top: size / 2, originX: 'center', originY: 'center',
      fontSize: Math.round(size * 0.34), fill: el.iconColor || '#2b7de9', fontFamily: 'SimHei'
    })
  }
  parts.push(glyph)
  const g = new fab.Group(parts, {
    left: Number(el.x) || 0, top: Number(el.y) || 0,
    originX: 'left', originY: 'top',
    ...freeSelectProps(freeMeta(el, {
      baseLeft: Number(el.x) || 0, baseTop: Number(el.y) || 0, baseW: size, baseH: size
    }), { hasControls: true, lockUniScaling: true })
  })
  // 图标只留四角等比缩放，避免被拉成长方形
  g.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false })
  g.set({ opacity: freeAlpha(el) })
  return g
}

async function freeImageObject(el) {
  const w = Math.round(Math.max(40, Number(el.w) || 400))
  const img = await fab.FabricImage.fromURL(el.src)
  img.scaleToWidth(w)
  const h = Math.max(1, Math.round(img.getScaledHeight()))
  img.set({
    left: Number(el.x) || 0, top: Number(el.y) || 0, originX: 'left', originY: 'top',
    ...freeSelectProps(freeMeta(el, {
      baseLeft: Number(el.x) || 0, baseTop: Number(el.y) || 0, baseW: w, baseH: h
    }), { hasControls: true, lockUniScaling: true })
  })
  img.setControlsVisibility({ mt: false, mb: false, ml: false, mr: false })
  img.set({ opacity: freeAlpha(el) })
  return img
}

function freeRectObject(el) {
  const r = makeRect({
    left: Number(el.x) || 0, top: Number(el.y) || 0,
    w: Math.max(10, Number(el.w) || 320), h: Math.max(2, Number(el.h) || 120),
    rx: Number(el.radius) || 0,
    fill: el.fill || 'transparent',
    stroke: el.stroke || null,
    strokeWidth: el.strokeWidth == null ? 0 : Number(el.strokeWidth)
  })
  r.set(freeSelectProps(freeMeta(el, {
    baseLeft: Number(el.x) || 0, baseTop: Number(el.y) || 0,
    baseW: Math.max(10, Number(el.w) || 320), baseH: Math.max(2, Number(el.h) || 120)
  }), { hasControls: true }))
  r.set({ opacity: freeAlpha(el) })
  return r
}

// 空白布局的自由元素分方向存放：竖屏在 config.freeform，横屏在 config.freeformLandscape，
// 两个方向的画布尺寸不同，坐标互不干扰；整幅底图版式（餐饮/酒店/固定门牌）各自存一份（config.posterPages），互不覆盖
function freeformListOf(config) {
  if (!config) return []
  const page = bgPageOf(config)
  if (page) return page
  const list = isLandscapeLayout(config.layout) ? config.freeformLandscape : config.freeform
  return Array.isArray(list) ? list : []
}

// 空白布局里的自由元素按数组顺序叠放（后面的在上层）
async function buildFreeformObjects(config) {
  const family = (config.typography && config.typography.fontFamily) || 'SimHei'
  const objs = []
  for (const el of freeformListOf(config)) {
    if (!el || !el.id) continue
    try {
      if (el.type === 'text') objs.push(freeTextObject(el, el.family || family))
      else if (el.type === 'icon') objs.push(await freeIconObject(el))
      else if (el.type === 'image' && el.src) objs.push(await freeImageObject(el))
      else if (el.type === 'rect') objs.push(freeRectObject(el))
    } catch (err) {
      console.warn('自由元素渲染失败：' + el.type, err)
    }
  }
  return objs.filter(Boolean)
}

/* ============ 布局对象构建（模块级，编辑器与缩略图共用） ============ */
async function buildLayoutObjects(layout, config) {
  if (BLANK_LAYOUTS.includes(layout)) {
    // 空白布局：没有任何模板内容，只画用户自己放进来的自由元素；
    // 素材页拖进来的线条 / 机位牌 / 空框照样可用，背景仍由 applyBackground 负责
    const theme = resolveTheme(config.themeId, config.themeOverrides)
    const typo = resolveTypography(config)
    return (await buildFreeformObjects(config)).concat(
      buildDecoObjects(config, theme),
      buildBoothObjects(config, theme, typo),
      buildFrameObjects(config, theme)
    )
  }
  const theme = resolveTheme(config.themeId, config.themeOverrides)
  const typo = resolveTypography(config)
  let objs
  if (layout === 'tech-card') objs = await buildTechCard(config, theme, typo)
  else if (layout === 'media-card') objs = await buildMediaCard(config, theme, typo)
  else if (layout === 'landscape') objs = await buildLandscape(config, theme, typo)
  else if (layout === 'media-bg') objs = await buildMediaBg(config, theme, typo)
  else if (layout === 'compact') objs = await buildCompact(config, theme, typo)
  else objs = await buildClassicLike(config, theme, typo, layout)
  return objs.concat(
    buildDecoObjects(config, theme),
    buildBoothObjects(config, theme, typo),
    buildFrameObjects(config, theme)
  )
}

/* ============ 布局缩略图（供布局选择界面） ============ */
export async function renderLayoutThumb(layout, config, w = 220) {
  await F()
  await ensureFont(config.typography.fontFamily)
  const cfg = { ...config, layout }
  const sz = canvasSizeOf(layout)
  const cv = new fab.StaticCanvas(null, { width: sz.w, height: sz.h })
  await applyBackground(cv, cfg, layout, sz)
  const objs = await buildLayoutObjects(layout, cfg)
  objs.forEach((o) => o && cv.add(o))
  cv.renderAll()
  const url = cv.toDataURL({ format: 'png', multiplier: w / sz.w })
  cv.dispose()
  return url
}

/* ============ 预览编辑器（交互 + 导出） ============ */
export function createFabricEditor({ hostEl, stageEl, onCommit, onEditText, onMediaSelect, onIconSelect, onFreeSelect, onFreeAdd }) {
  let canvas = null
  let zoom = 1
  let previewPct = 45
  let currentConfig = null
  let keepMediaSelected = false
  // 空白布局：当前选中的自由元素 id（重绘后按它把选中态还回去，右侧属性面板才不会掉选）
  let activeFreeId = null
  let pendingFreeId = null
  // 当前画布设计尺寸：竖屏 800×1280，横屏布局切换后为 1280×800
  let size = { w: CARD_WIDTH, h: CARD_HEIGHT }

  async function ensureCanvas() {
    const { Canvas } = await F()
    if (canvas) return canvas
    const el = document.createElement('canvas')
    hostEl.innerHTML = ''
    hostEl.appendChild(el)
    canvas = new Canvas(el, {
      width: size.w, height: size.h,
      preserveObjectStacking: true, selection: false, stopContextMenu: true
    })
    bindEvents()
    if (typeof window !== 'undefined') window.__fc = canvas
    return canvas
  }

  function applyZoom() {
    if (!canvas) return
    // 预览按滑杆百分比真实缩放（默认 45%，可 20%~160%）；画布超出舞台时舞台自身滚动查看
    zoom = Math.max(0.15, Math.min(1.6, previewPct / 100))
    // 关键：画布的栅格化分辨率跟着「屏幕上的显示尺寸」走，而不是先按 800×1280 渲染再让浏览器缩图。
    // 逻辑尺寸 = 设计尺寸 × 缩放，视口变换同样乘以缩放，配合 DPR 后文字/线条是按实际像素画出来的。
    canvas.setDimensions({ width: Math.round(size.w * zoom), height: Math.round(size.h * zoom) })
    canvas.setViewportTransform([zoom, 0, 0, zoom, 0, 0])
    syncMediaControlScale()
    canvas.requestRenderAll()
  }

  // 控制点/边框随画布 css 缩放反向补偿，保证屏幕上大小稳定（约 12px）
  function syncMediaControlScale() {
    if (!canvas) return
    const z = zoom || 1
    const corner = Math.max(10, Math.round(12 / z))
    const border = Math.max(1, Number((1.5 / z).toFixed(2)))
    canvas.getObjects().forEach((o) => {
      const scope = o._meta && o._meta.scope
      if ((scope === 'media' || scope === 'deco' || scope === 'free') && o.hasControls) {
        o.set({ cornerSize: corner, borderScaleFactor: border })
        // 让中点胶囊的命中区域与视觉尺寸一致（cornerSize 已按缩放补偿）
        const v = Math.round(corner * 0.8), hz = Math.round(corner * 1.6)
        const ctr = o.controls || {}
        if (ctr.ml) { ctr.ml.sizeX = v; ctr.ml.sizeY = hz }
        if (ctr.mr) { ctr.mr.sizeX = v; ctr.mr.sizeY = hz }
        if (ctr.mt) { ctr.mt.sizeX = hz; ctr.mt.sizeY = v }
        if (ctr.mb) { ctr.mb.sizeX = hz; ctr.mb.sizeY = v }
        o.setCoords()
      }
    })
  }

  let renderSeq = 0
  // 重绘过程中会主动清空/恢复选中态，这个窗口内不要回调左侧面板，避免正在输入的控件被打断
  let rendering = false
  async function render(config) {
    try {
      await renderInner(config)
    } finally {
      rendering = false
    }
  }

  async function renderInner(config) {
    const seq = ++renderSeq
    currentConfig = config
    await ensureCanvas()
    await ensureFont(config.typography.fontFamily)
    if (seq !== renderSeq) return
    rendering = true
    const layout = config.layout || 'classic'
    // 画布尺寸随布局切换（竖屏 800×1280 / 横屏 1280×800），切换后连同视口缩放一起重设
    size = canvasSizeOf(layout)
    // 直接把画布设成「显示尺寸 + 对应视口缩放」，避免渲染过程中出现一帧 100% 大画布
    canvas.setDimensions({ width: Math.round(size.w * zoom), height: Math.round(size.h * zoom) })
    canvas.setViewportTransform([zoom, 0, 0, zoom, 0, 0])
    mediaResizable = layout === 'media-card' || layout === 'tech-card' || layout === 'landscape'
    const restoreMedia = keepMediaSelected
    // 重绘会清空画布，先把自由编辑的选中元素记下来，建完后还回去
    if (!pendingFreeId && canvas.getActiveObject) {
      const a = canvas.getActiveObject()
      if (a && a._meta && a._meta.scope === 'free') activeFreeId = a._meta.id
    }
    canvas.discardActiveObject()
    canvas.clear()
    await applyBackground(canvas, config, layout, size)
    const objs = await buildLayoutObjects(layout, config)
    if (seq !== renderSeq) return
    canvas.discardActiveObject()
    canvas.clear()
    await applyBackground(canvas, config, layout, size)
    objs.forEach((o) => o && canvas.add(o))
    applyZoom()
    if (restoreMedia) {
      const mo = canvas.getObjects().find((o) => o._meta && o._meta.scope === 'media' && o.selectable)
      if (mo) canvas.setActiveObject(mo)
    }
    // 空白布局：把选中态还给刚才那个自由元素（新加的用 pendingFreeId）
    const keepFree = pendingFreeId || activeFreeId
    pendingFreeId = null
    if (keepFree) {
      const fo = canvas.getObjects().find((o) => o._meta && o._meta.scope === 'free' && o._meta.id === keepFree)
      if (fo) canvas.setActiveObject(fo)
      else if (activeFreeId === keepFree) activeFreeId = null
    }
    canvas.renderAll()
  }

  function bindEvents() {
    // 点击媒体区：通知主程序定位「媒体区尺寸与位置」，并保持选中以便连续拖拽/缩放
    canvas.on('mouse:down', (e) => {
      const t = e.target
      const isMedia = !!(t && t._meta && t._meta.scope === 'media')
      keepMediaSelected = isMedia
      if (isMedia && onMediaSelect) onMediaSelect()
      // 点到某行图标：把它登记为「左侧图标库要替换的目标行」
      if (t && t._meta && t._meta.scope === 'icon' && onIconSelect) onIconSelect(t._meta.index)
      // 点到自由编辑元素：右侧属性面板跟着切到这个元素
      if (t && t._meta && t._meta.scope === 'free' && onFreeSelect) onFreeSelect(t._meta.id)
    })

    // 空白画布上双击空白处 → 就地加一个文本框（设计工具的共同直觉）
    canvas.on('mouse:dblclick', (e) => {
      if (!currentConfig || !BLANK_LAYOUTS.includes(currentConfig.layout)) return
      const t = e.target
      if (t && t._meta && t._meta.scope === 'free' && t.type === 'textbox') {
        // 双击文字：直接进入就地编辑（Fabric 自带的 dblclick 判定依赖浏览器 detail，这里补一条显式路径）
        if (!t.isEditing) {
          canvas.setActiveObject(t)
          t.enterEditing()
          if (t.hiddenTextarea) t.hiddenTextarea.focus()
          canvas.requestRenderAll()
        }
        return
      }
      if (t) return
      if (!onFreeAdd) return
      const p = canvas.getScenePoint ? canvas.getScenePoint(e.e) : canvas.getPointer(e.e)
      onFreeAdd({ type: 'text', x: Math.round(p.x), y: Math.round(p.y) })
    })

    // 选中态同步：自由元素被点中/取消时通知左侧面板
    const reportFreeSelection = () => {
      const objs = canvas.getActiveObjects ? canvas.getActiveObjects() : []
      const fo = objs.find((o) => o && o._meta && o._meta.scope === 'free')
      const id = fo ? fo._meta.id : null
      if (rendering) return
      if (id !== activeFreeId) {
        activeFreeId = id
        if (onFreeSelect) onFreeSelect(id)
      }
    }
    canvas.on('selection:created', reportFreeSelection)
    canvas.on('selection:updated', reportFreeSelection)
    canvas.on('selection:cleared', () => {
      if (rendering) return
      if (activeFreeId) { activeFreeId = null; if (onFreeSelect) onFreeSelect(null) }
    })

    // 键盘/程序化选中图标时同样同步目标行
    const reportIconSelection = () => {
      if (!onIconSelect) return
      const objs = canvas.getActiveObjects ? canvas.getActiveObjects() : []
      const iconObj = objs.find((o) => o && o._meta && o._meta.scope === 'icon')
      if (iconObj) onIconSelect(iconObj._meta.index)
    }
    canvas.on('selection:created', reportIconSelection)
    canvas.on('selection:updated', reportIconSelection)

    // 缩放媒体区时限制在左侧滑块的值域（宽 100–800，高 80–900）
    canvas.on('object:moving', (e) => {
      // cover 时图片在固定裁剪窗内滑动取景，裁剪窗保持不动
    })

    canvas.on('object:scaling', (e) => {
      const t = e.target
      const meta = t && t._meta
      if (meta && meta.scope === 'deco') {
        // 装饰线只允许水平拉长，竖向锁定、最短 60
        const minSx = Math.max(1, 60 / (meta.baseW || 320))
        if (Math.abs(t.scaleY - 1) > 1e-4 || t.scaleX < minSx) {
          t.set({ scaleY: 1, scaleX: Math.max(minSx, t.scaleX) })
          t.setCoords()
        }
        return
      }
      if (!meta || meta.scope !== 'media' || !meta.baseW || !meta.baseH) return
      const bsx = meta.baseScaleX || 1
      const bsy = meta.baseScaleY || 1
      const rx = Math.min(800 / meta.baseW, Math.max(100 / meta.baseW, t.scaleX / bsx))
      const ry = Math.min(900 / meta.baseH, Math.max(80 / meta.baseH, t.scaleY / bsy))
      const sx = rx * bsx
      const sy = ry * bsy
      if (Math.abs(sx - t.scaleX) > 1e-4 || Math.abs(sy - t.scaleY) > 1e-4) {
        t.set({ scaleX: sx, scaleY: sy })
        t.setCoords()
      }
      // 缩放时裁剪窗尺寸跟着框一起变（cover），避免松手前看着“图跑出框”
      if (t.clipPath && t._clipDx != null) {
        t.clipPath.set({
          left: t.left + t._clipDx,
          top: t.top + t._clipDy,
          width: meta.baseW * rx,
          height: meta.baseH * ry
        })
      }
    })

    canvas.on('object:modified', (e) => {
      const t = e.target
      const meta = t && t._meta
      if (!meta || !currentConfig) return
      const typo = currentConfig.typography
      const dx = Math.round(t.left - meta.baseLeft)
      const dy = Math.round(t.top - meta.baseTop)
      if (meta.scope === 'media') {
        if (!currentConfig.media) currentConfig.media = { type: null, src: null, cover: null }
        const m = currentConfig.media
        if (mediaResizable && meta.baseW && meta.baseH) {
          // 缩放后的实际媒体区尺寸（按初始渲染比例折算回 800×1280 设计坐标）
          const rx = t.scaleX / (meta.baseScaleX || 1)
          const ry = t.scaleY / (meta.baseScaleY || 1)
          m.width = Math.min(800, Math.max(100, Math.round(meta.baseW * rx)))
          m.height = Math.min(900, Math.max(80, Math.round(meta.baseH * ry)))
          const resized = Math.abs(rx - 1) > 0.02 || Math.abs(ry - 1) > 0.02
          if (meta.fit === 'cover' && meta.centerTop != null) {
            // 裁剪填满：拖动 = 在裁剪窗内上下取景，媒体框位置不动，
            // 所以能一路拖到图片自己的上/下边缘（不会再“拉不到顶”）
            // 越界值由重渲染时的 overflowY 统一收敛
            m.offsetY = Math.round(t.top - meta.centerTop)
            onCommit && onCommit({ rerender: true })
            return
          }
          if (!resized) {
            // 纯拖动：用位移量叠加，图片在框内居中的偏移不会再吞掉一段拖动距离
            const dl = Math.round(t.left - (meta.img0Left != null ? meta.img0Left : meta.baseLeft))
            const dtop = Math.round(t.top - (meta.img0Top != null ? meta.img0Top : meta.baseTop))
            m.x = Math.min(300, Math.max(-300, Math.round((m.x || 0) + dl)))
            m.y = Math.min(600, Math.max(-300, Math.round((m.y || 0) + dtop)))
          } else {
            // 缩放时保持水平居中，垂直位置沿用原值
            m.x = Math.min(300, Math.max(-300, Number(m.x) || 0))
            m.y = Math.min(600, Math.max(-300, Number(m.y) || 0))
          }
          onCommit && onCommit({ rerender: true })
          return
        }
        m.x = dx
        m.y = dy
      } else if (meta.scope === 'deco') {
        // 拖到画布上的装饰线：写回位置与长度，重渲染保持一致
        const d = (currentConfig.decoLines || []).find((x) => x.id === meta.id)
        if (!d) return
        const rx = t.scaleX / (meta.baseScaleX || 1)
        d.w = Math.max(60, Math.round(meta.baseW * rx))
        d.x = Math.round(t.left)
        d.y = Math.round(t.top)
        onCommit && onCommit({ rerender: true })
        return
      } else if (meta.scope === 'booth') {
        // 拖入的机位牌：写回位置与缩放后的宽度
        const b = (currentConfig.booths || []).find((x) => x.id === meta.id)
        if (!b) return
        const s = Math.max(0.4, Math.min(4, t.scaleX || 1))
        b.w = Math.round(meta.baseW * s)
        b.x = Math.round(t.left)
        b.y = Math.round(t.top)
        b.centered = false
        onCommit && onCommit({ rerender: true })
        return
      } else if (meta.scope === 'frame') {
        // 独立空框：写回位置与缩放后的宽度
        const f = (currentConfig.frames || []).find((x) => x.id === meta.id)
        if (!f) return
        const s = Math.max(0.3, Math.min(2.6, t.scaleX || 1))
        f.w = Math.round(meta.baseW * s)
        f.x = Math.round(t.left)
        f.y = Math.round(t.top)
        f.centered = false
        onCommit && onCommit({ rerender: true })
        return
      } else if (meta.scope === 'free') {
        // 自由元素：拖到哪写到哪；矩形/图片/图标还支持缩放（图标签名等比、矩形自由）
        const el = freeformListOf(currentConfig).find((x) => x.id === meta.id)
        if (!el) return
        el.x = Math.max(-2000, Math.min(4000, Math.round(t.left)))
        el.y = Math.max(-2000, Math.min(4000, Math.round(t.top)))
        if (el.type === 'rect' || el.type === 'image' || el.type === 'icon') {
          // 用「当前实际显示尺寸 / 初始显示尺寸」算比例：图片初始就带缩放（大图缩到 520 宽），
          // 不能拿 scaleX 直接比 baseScaleX，否则拖一下就被当成缩小了
          const curW = t.getScaledWidth()
          const curH = t.getScaledHeight()
          const rx = meta.baseW ? curW / meta.baseW : (t.scaleX || 1)
          const ry = meta.baseH ? curH / meta.baseH : (t.scaleY || 1)
          if (el.type === 'icon') {
            const s = Math.max(rx, ry)
            el.size = Math.max(24, Math.min(600, Math.round(meta.baseW * s)))
          } else if (el.type === 'image') {
            // 图片锁定比例：宽高一起按横向比例放大缩小
            el.w = Math.max(40, Math.round(meta.baseW * rx))
            el.h = Math.max(20, Math.round(meta.baseH * rx))
          } else {
            el.w = Math.max(10, Math.round(meta.baseW * rx))
            el.h = Math.max(2, Math.round(meta.baseH * ry))
          }
        }
        onCommit && onCommit({ rerender: true })
        return
      } else if (meta.scope === 'icon' || meta.scope === 'label' || meta.scope === 'value') {
        const item = currentConfig.items[meta.index]
        if (!item) return
        // baseLeft/baseTop 已是「偏移为 0 时的实际落点」（含全局排版量与套框内缩），位移量就是偏移本身
        if (!item.offsets) item.offsets = {}
        item.offsets[meta.scope] = { x: dx, y: dy }
      } else {
        typo[meta.scope + 'X'] = dx
        typo[meta.scope + 'Y'] = dy
      }
      onCommit && onCommit({ rerender: false })
    })

    canvas.on('text:editing:exited', (e) => {
      const t = e.target
      const meta = t && t._meta
      if (!meta || !currentConfig) return
      const str = t.text
      if (meta.scope === 'title') currentConfig.roomName = str
      else if (meta.scope === 'subtitle') currentConfig.subtitle = str
      else if (meta.scope === 'machine') {
        currentConfig.machineNo = currentConfig.layout === 'tech-card' ? str.replace(/^NO\.\s*/, '') : str
      } else if (meta.scope === 'label' || meta.scope === 'value') {
        const item = currentConfig.items[meta.index]
        if (item) item[meta.scope] = str
      } else if (meta.scope === 'free') {
        const el = freeformListOf(currentConfig).find((x) => x.id === meta.id)
        if (el) el.text = str
      }
      onEditText && onEditText(meta)
      onCommit && onCommit({ rerender: true })
    })

    // 删除拖入画布的装饰线 / 机位牌：选中后按 Delete / Backspace
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Delete' && e.key !== 'Backspace') return
        const t = canvas.getActiveObject()
        if (!t || !t._meta || !currentConfig) return
        const scope = t._meta.scope
        if (scope !== 'deco' && scope !== 'booth' && scope !== 'frame' && scope !== 'free') return
        if (scope === 'free') {
          const list = freeformListOf(currentConfig)
          const i = list.findIndex((d) => d.id === t._meta.id)
          if (i < 0) return
          e.preventDefault()
          list.splice(i, 1)
          canvas.remove(t)
          canvas.discardActiveObject()
          activeFreeId = null
          canvas.renderAll()
          onCommit && onCommit({ rerender: true })
          return
        }
        const list = scope === 'deco'
          ? (currentConfig.decoLines || [])
          : scope === 'booth'
            ? (currentConfig.booths || [])
            : (currentConfig.frames || [])
        const i = list.findIndex((d) => d.id === t._meta.id)
        if (i < 0) return
        e.preventDefault()
        list.splice(i, 1)
        canvas.remove(t)
        canvas.discardActiveObject()
        canvas.renderAll()
        onCommit && onCommit({ rerender: true })
      })
    }
  }

  /**
   * 导出当前布局原始尺寸 PNG 数据（竖屏 800×1280 / 横屏 1280×800）。
   * 用于「单独显示」的独立预览窗口实时同步，以及导出下载前的截图。
   * 临时隐藏预览占位提示（_ph）并复位视口变换，完成后原样恢复，保证所见即所得。
   * @returns {Promise<string>} PNG dataURL
   */
  async function snapshotDataURL() {
    if (!canvas) throw new Error('预览尚未初始化')
    if (currentConfig) await ensureFont(currentConfig.typography.fontFamily)
    // 预览是按显示比例栅格化的：导出前把后端缓冲临时提到设计尺寸（css 尺寸不动，界面不闪），
    // 视口复位成 1:1，导出完成后 applyZoom() 还原
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
    canvas.setDimensions({ width: size.w, height: size.h }, { backstoreOnly: true })
    // 占位提示（预览水印）导出成品时隐藏，导出后恢复
    const phs = canvas.getObjects().filter((o) => o._ph)
    phs.forEach((o) => o.set('visible', false))
    canvas.renderAll()
    const url = canvas.toDataURL({ format: 'png', multiplier: 1, left: 0, top: 0, width: size.w, height: size.h })
    phs.forEach((o) => o.set('visible', true))
    applyZoom()
    return url
  }

  /**
   * 导出当前布局原始尺寸 PNG（竖屏 800×1280 / 横屏 1280×800）。
   * @returns {Promise<Blob>} PNG 文件
   */
  async function exportBlob() {
    const url = await snapshotDataURL()
    const blob = await (await fetch(url)).blob()
    return blob
  }

  return {
    render,
    exportBlob,
    snapshotDataURL,
    setZoom(pct) { previewPct = pct; applyZoom() },
    refresh: applyZoom,
    getCanvas: () => canvas,
    getSize: () => ({ w: size.w, h: size.h }),
    /**
     * 选中某个自由编辑元素（还没被建出来就先记账，等下一次 render 完成后自动选中）
     * @param {string|null} id
     */
    selectFree(id) {
      activeFreeId = id || null
      pendingFreeId = id || null
      if (!canvas || !id) { pendingFreeId = null; if (canvas) { canvas.discardActiveObject(); canvas.requestRenderAll() } return }
      const o = canvas.getObjects().find((x) => x._meta && x._meta.scope === 'free' && x._meta.id === id)
      if (o) {
        canvas.setActiveObject(o)
        canvas.requestRenderAll()
        pendingFreeId = null
      }
    }
  }
}
