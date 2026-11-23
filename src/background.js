import satori from 'satori'
import sharp from 'sharp'
import { el, loadFonts } from './shared.js'
import { resolveTheme } from './themes.js'
import { hardwareIcon } from './hardware-icons.js'
import { hydrateCustomIcons } from './images.js'
import { resolveTypography } from './typography.js'

export const PANEL_WIDTH = 800
export const PANEL_HEIGHT = 880
export const FULL_WIDTH = 800
export const FULL_HEIGHT = 1280

const TOP_AREA_HEIGHT = 400
const LABEL_SLOT_WIDTH = 90

// 顶部蓝色斜纹装饰条 + 色块
function buildTopBar(theme) {
  return el(
    'div',
    {
      style: {
        height: 18,
        marginBottom: 26,
        borderRadius: 4,
        background: `repeating-linear-gradient(135deg, ${theme.primary} 0 12px, ${theme.primaryDark} 12px 24px)`,
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'center',
        overflow: 'hidden'
      }
    },
    el('div', {
      style: { width: 120, height: '100%', background: theme.accent, opacity: 0.85 }
    })
  )
}

// 单个配置行：图标方块 + 空标签位 + 空值框
function buildRow(item, theme, typo) {
  let iconNode
  if (item._iconDataUrl) {
    iconNode = el('img', {
      src: item._iconDataUrl,
      style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10 }
    })
  } else {
    iconNode = hardwareIcon(item.icon, { size: 26, color: '#ffffff' })
    if (!iconNode) {
      const fallback = (item.label || '?').trim().charAt(0) || '?'
      iconNode = el('div', {
        style: { color: '#fff', fontSize: 18, fontFamily: 'SimHei' }
      }, fallback)
    }
  }

  return el(
    'div',
    {
      style: { display: 'flex', alignItems: 'center', gap: 14, marginBottom: typo.lineGap }
    },
    el(
      'div',
      {
        style: {
          width: 52,
          height: 52,
          borderRadius: 10,
          background: theme.primary,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          overflow: 'hidden'
        }
      },
      iconNode
    ),
    // 标签占位（固定宽度，留给平台变量图层）
    el('div', { style: { width: LABEL_SLOT_WIDTH, flexShrink: 0 } }),
    // 值框：仅边框，内容留空
    el('div', {
      style: {
        flex: 1,
        height: 50,
        borderRadius: 8,
        border: `2px solid ${theme.border}`,
        background: theme.dark ? theme.panel : '#ffffff'
      }
    })
  )
}

// 底部蓝色装饰横线
function buildBottomLine(theme) {
  return el('div', {
    style: {
      height: 5,
      borderRadius: 3,
      background: `linear-gradient(90deg, ${theme.primary}, ${theme.accent})`,
      marginTop: 8
    }
  })
}

// 配置区（800×880）
function buildConfigArea(theme, items, typo) {
  return el(
    'div',
    {
      style: {
        width: PANEL_WIDTH,
        height: PANEL_HEIGHT,
        background: theme.background,
        display: 'flex',
        flexDirection: 'column',
        paddingLeft: typo.hPadding,
        paddingRight: typo.hPadding,
        paddingTop: 0,
        boxSizing: 'border-box'
      }
    },
    buildTopBar(theme),
    el(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          marginTop: typo.vOffset
        }
      },
      (items || []).map((item) => buildRow(item, theme, typo))
    ),
    el(
      'div',
      { style: { paddingLeft: 0, paddingRight: 0, marginBottom: 24 } },
      buildBottomLine(theme)
    )
  )
}

// full 尺寸顶部 400 区域：顶部图或渐变占位
function buildTopArea(theme, topDataUrl) {
  if (topDataUrl) {
    return el('img', {
      src: topDataUrl,
      width: FULL_WIDTH,
      height: TOP_AREA_HEIGHT,
      style: { objectFit: 'cover', width: FULL_WIDTH, height: TOP_AREA_HEIGHT }
    })
  }
  return el('div', {
    style: {
      width: FULL_WIDTH,
      height: TOP_AREA_HEIGHT,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: `linear-gradient(135deg, ${theme.primaryDark}, ${theme.primary} 55%, ${theme.accent})`
    }
  })
}

export function buildBackgroundTree(cfg, topDataUrl = null) {
  const theme = resolveTheme(cfg.themeId, cfg.themeOverrides)
  const typo = resolveTypography(cfg)
  const items = cfg.items || []

  if (cfg.size === 'full') {
    return el(
      'div',
      {
        style: {
          width: FULL_WIDTH,
          height: FULL_HEIGHT,
          display: 'flex',
          flexDirection: 'column',
          background: theme.background
        }
      },
      buildTopArea(theme, topDataUrl),
      buildConfigArea(theme, items, typo)
    )
  }

  return el(
    'div',
    {
      style: { width: PANEL_WIDTH, height: PANEL_HEIGHT, background: theme.background }
    },
    buildConfigArea(theme, items, typo)
  )
}

/**
 * 渲染纯背景图（不带文字），供素材库/预览使用。
 * @param {object} cfg 背景相关配置
 * @param {string | null} [topDataUrl=null] 顶部媒体区图片
 * @returns {Promise<Buffer>} PNG 二进制
 */
export async function renderBackground(cfg, topDataUrl = null) {
  await hydrateCustomIcons(cfg)
  const tree = buildBackgroundTree(cfg, topDataUrl)
  const isFull = cfg.size === 'full'
  const width = isFull ? FULL_WIDTH : PANEL_WIDTH
  const height = isFull ? FULL_HEIGHT : PANEL_HEIGHT

  const svg = await satori(tree, { width, height, fonts: await loadFonts() })
  return sharp(Buffer.from(svg))
    .jpeg({ quality: 92, density: 72 })
    .toBuffer()
}
