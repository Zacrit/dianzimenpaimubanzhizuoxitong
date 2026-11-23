import satori from 'satori'
import sharp from 'sharp'
import { el, loadFonts } from './shared.js'
import { resolveTheme } from './themes.js'
import { hardwareIcon } from './hardware-icons.js'
import { hydrateCustomIcons } from './images.js'
import { resolveTypography, pickColor } from './typography.js'

export const POSTER_WIDTH = 800
export const POSTER_HEIGHT = 1280

const ROW_ICON_SIZE = 46
const TITLE_HEIGHT = 56

// 海报风格：每个风格自包含完整配色与材质，差异一眼可辨
export const POSTER_STYLES = [
  { id: 'grid', name: '网格科技（蓝）' },
  { id: 'neon', name: '霓虹赛博（品红青）' },
  { id: 'gold', name: '黑金奢华（金）' },
  { id: 'light', name: '极简亮白（亮色）' },
  { id: 'ember', name: '赤焰电竞（红橙）' },
  { id: 'space', name: '深空星空（青）' }
]

function hexToRgba(hex, alpha) {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

// 各风格的完整视觉参数（颜色、材质、形状均自包含，不依赖外部主题）
function styleParams(styleId) {
  switch (styleId) {
    case 'neon':
      return {
        background: [
          'radial-gradient(circle at 85% 0%, rgba(255,45,149,0.30) 0%, transparent 50%)',
          'radial-gradient(circle at 10% 100%, rgba(0,229,255,0.22) 0%, transparent 50%)',
          'repeating-linear-gradient(45deg, rgba(255,255,255,0.02) 0 2px, transparent 2px 24px)',
          'linear-gradient(160deg, #0a0014 0%, #000005 100%)'
        ].join(','),
        cardRadius: 6,
        cardBg: 'rgba(255,45,149,0.07)',
        cardBorder: 'rgba(255,45,149,0.70)',
        iconRadius: 8,
        iconBg: 'linear-gradient(135deg, #1a0010, #3d0020)',
        iconBorder: '#ff2d95',
        iconColor: '#00e5ff',
        titleColor: '#ffffff',
        labelColor: '#ff8fc7',
        valueColor: '#ffffff',
        accentColor: '#00e5ff',
        rowBorder: 'rgba(255,45,149,0.15)',
        divider: '#ff2d95',
        badgeBg: 'rgba(0,229,255,0.10)',
        badgeBorder: 'rgba(0,229,255,0.60)',
        footerText: 'rgba(0,229,255,0.70)'
      }
    case 'gold':
      return {
        background: [
          'radial-gradient(circle at 50% 0%, rgba(212,175,55,0.18) 0%, transparent 52%)',
          'radial-gradient(circle at 0% 100%, rgba(212,175,55,0.10) 0%, transparent 45%)',
          'repeating-linear-gradient(45deg, rgba(212,175,55,0.03) 0 1px, transparent 1px 22px)',
          'linear-gradient(160deg, #161208 0%, #0a0805 100%)'
        ].join(','),
        cardRadius: 4,
        cardBg: 'rgba(0,0,0,0.25)',
        cardBorder: 'rgba(212,175,55,0.45)',
        iconRadius: 4,
        iconBg: 'linear-gradient(135deg, #8a6d1f, #d4af37)',
        iconBorder: 'rgba(232,201,106,0.70)',
        iconColor: '#ffffff',
        titleColor: '#ffffff',
        labelColor: '#b8a878',
        valueColor: '#f5e9c8',
        accentColor: '#e8c96a',
        rowBorder: 'rgba(212,175,55,0.12)',
        divider: '#d4af37',
        badgeBg: 'rgba(212,175,55,0.12)',
        badgeBorder: 'rgba(212,175,55,0.50)',
        footerText: 'rgba(212,175,55,0.60)'
      }
    case 'light':
      return {
        background: [
          'radial-gradient(circle at 100% 0%, rgba(43,125,233,0.08) 0%, transparent 55%)',
          'linear-gradient(180deg, #f8fafc 0%, #eef2f7 100%)'
        ].join(','),
        cardRadius: 16,
        cardBg: '#ffffff',
        cardBorder: '#e2e8f0',
        iconRadius: 23,
        iconBg: '#eef2ff',
        iconBorder: '#e0e7ff',
        iconColor: '#1e6fd9',
        titleColor: '#0f172a',
        labelColor: '#64748b',
        valueColor: '#0f172a',
        accentColor: '#1e6fd9',
        rowBorder: '#eef2f7',
        divider: '#cbd5e1',
        badgeBg: '#eff6ff',
        badgeBorder: '#bfdbfe',
        footerText: 'rgba(100,116,139,0.80)'
      }
    case 'ember':
      return {
        background: [
          'radial-gradient(circle at 85% 0%, rgba(239,68,68,0.30) 0%, transparent 50%)',
          'radial-gradient(circle at 10% 100%, rgba(249,115,22,0.22) 0%, transparent 50%)',
          'repeating-linear-gradient(-45deg, rgba(255,255,255,0.02) 0 2px, transparent 2px 22px)',
          'linear-gradient(160deg, #1a0805 0%, #0d0403 100%)'
        ].join(','),
        cardRadius: 8,
        cardBg: 'rgba(239,68,68,0.08)',
        cardBorder: 'rgba(239,68,68,0.60)',
        iconRadius: 8,
        iconBg: 'linear-gradient(135deg, #b91c1c, #f97316)',
        iconBorder: 'rgba(251,146,60,0.60)',
        iconColor: '#ffffff',
        titleColor: '#ffffff',
        labelColor: '#d69b93',
        valueColor: '#ffffff',
        accentColor: '#fb923c',
        rowBorder: 'rgba(239,68,68,0.15)',
        divider: '#ef4444',
        badgeBg: 'rgba(239,68,68,0.12)',
        badgeBorder: 'rgba(239,68,68,0.50)',
        footerText: 'rgba(251,146,60,0.70)'
      }
    case 'space':
      return {
        background: [
          'radial-gradient(circle at 12% 18%, rgba(255,255,255,0.9) 0 1px, transparent 1.6px)',
          'radial-gradient(circle at 28% 62%, rgba(255,255,255,0.7) 0 1px, transparent 1.6px)',
          'radial-gradient(circle at 45% 12%, rgba(255,255,255,0.8) 0 1px, transparent 1.6px)',
          'radial-gradient(circle at 63% 40%, rgba(255,255,255,0.6) 0 1px, transparent 1.6px)',
          'radial-gradient(circle at 78% 72%, rgba(255,255,255,0.85) 0 1px, transparent 1.6px)',
          'radial-gradient(circle at 90% 22%, rgba(255,255,255,0.7) 0 1px, transparent 1.6px)',
          'radial-gradient(circle at 38% 85%, rgba(255,255,255,0.6) 0 1px, transparent 1.6px)',
          'radial-gradient(circle at 70% 88%, rgba(255,255,255,0.75) 0 1px, transparent 1.6px)',
          'radial-gradient(circle at 75% 18%, rgba(56,189,248,0.28) 0%, transparent 42%)',
          'radial-gradient(circle at 15% 80%, rgba(125,211,252,0.20) 0%, transparent 45%)',
          'linear-gradient(180deg, #050810 0%, #0a0f1e 100%)'
        ].join(','),
        cardRadius: 14,
        cardBg: 'rgba(255,255,255,0.04)',
        cardBorder: 'rgba(56,189,248,0.35)',
        iconRadius: 23,
        iconBg: 'linear-gradient(135deg, #0ea5e9, #38bdf8)',
        iconBorder: 'rgba(125,211,252,0.60)',
        iconColor: '#ffffff',
        titleColor: '#ffffff',
        labelColor: '#94a3b8',
        valueColor: '#f1f5f9',
        accentColor: '#7dd3fc',
        rowBorder: 'rgba(255,255,255,0.07)',
        divider: '#38bdf8',
        badgeBg: 'rgba(56,189,248,0.12)',
        badgeBorder: 'rgba(56,189,248,0.50)',
        footerText: 'rgba(255,255,255,0.40)'
      }
    case 'grid':
    default:
      return {
        background: [
          'radial-gradient(circle at 18% 6%, rgba(43,125,233,0.28) 0%, transparent 42%)',
          'radial-gradient(circle at 88% 92%, rgba(43,125,233,0.20) 0%, transparent 42%)',
          'repeating-linear-gradient(0deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 42px)',
          'repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 42px)',
          'linear-gradient(160deg, #0d1628 0%, #070b15 100%)'
        ].join(','),
        cardRadius: 16,
        cardBg: 'rgba(255,255,255,0.04)',
        cardBorder: 'rgba(43,125,233,0.30)',
        iconRadius: 10,
        iconBg: 'linear-gradient(135deg, #1e6fd9, #2b7de9)',
        iconBorder: 'rgba(90,166,255,0.50)',
        iconColor: '#ffffff',
        titleColor: '#ffffff',
        labelColor: '#94a3b8',
        valueColor: '#f1f5f9',
        accentColor: '#5aa6ff',
        rowBorder: 'rgba(255,255,255,0.06)',
        divider: '#2b7de9',
        badgeBg: 'rgba(43,125,233,0.12)',
        badgeBorder: 'rgba(43,125,233,0.50)',
        footerText: 'rgba(255,255,255,0.40)'
      }
  }
}

export function resolvePosterStyle(styleId) {
  const known = POSTER_STYLES.some((s) => s.id === styleId)
  return styleParams(known ? styleId : 'grid')
}

// 顶部标题区：标签 + 机号徽章、包间名（固定高度，空也占位）、副标题、分隔线
function buildHeader(config, sp, typo) {
  return el(
    'div',
    { style: { marginBottom: 24 } },
    el(
      'div',
      {
        style: {
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 20
        }
      },
      el(
        'div',
        { style: { fontSize: 13, color: sp.accentColor, letterSpacing: 2, fontWeight: 700 } },
        'TECH CONFIG'
      ),
      el(
        'div',
        {
          style: {
            fontSize: 14,
            color: sp.accentColor,
            border: `1px solid ${sp.badgeBorder}`,
            borderRadius: 8,
            padding: '6px 14px',
            background: sp.badgeBg
          }
        },
        `NO. ${config.machineNo || ''}`
      )
    ),
    el(
      'div',
      {
        style: {
          minHeight: TITLE_HEIGHT,
          fontSize: typo.titleSize,
          lineHeight: 1.2,
          color: pickColor(typo.titleColor, sp.titleColor),
          fontWeight: 700,
          marginBottom: 10,
          display: 'flex',
          alignItems: 'center'
        }
      },
      config.roomName || ''
    ),
    el(
      'div',
      {
        style: {
          fontSize: typo.subtitleSize,
          color: pickColor(typo.subtitleColor, sp.accentColor),
          marginBottom: 20
        }
      },
      config.subtitle || ''
    ),
    el('div', {
      style: {
        height: 2,
        borderRadius: 1,
        background: `linear-gradient(90deg, ${sp.divider}, ${hexToRgba(sp.divider, 0)})`
      }
    })
  )
}

// 单个配置行：图标方块 + 标签 + 值（颜色与形状随风格，字号/颜色可覆盖）
function buildPosterRow(item, sp, typo) {
  let iconNode
  if (item._iconDataUrl) {
    iconNode = el('img', {
      src: item._iconDataUrl,
      style: {
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        borderRadius: sp.iconRadius
      }
    })
  } else {
    iconNode = hardwareIcon(item.icon, { size: 22, color: sp.iconColor })
    if (!iconNode) {
      const fallback = (item.label || '?').trim().charAt(0) || '?'
      iconNode = el(
        'div',
        { style: { color: sp.iconColor, fontSize: 16, fontFamily: 'SimHei' } },
        fallback
      )
    }
  }

  return el(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '4px 0',
        marginBottom: typo.lineGap,
        borderBottom: `1px solid ${sp.rowBorder}`
      }
    },
    el(
      'div',
      {
        style: {
          width: ROW_ICON_SIZE,
          height: ROW_ICON_SIZE,
          borderRadius: sp.iconRadius,
          background: sp.iconBg,
          border: `1px solid ${sp.iconBorder}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          overflow: 'hidden'
        }
      },
      iconNode
    ),
    el(
      'div',
      {
        style: {
          fontSize: typo.labelSize,
          color: pickColor(typo.labelColor, sp.labelColor),
          flexShrink: 0,
          whiteSpace: 'nowrap'
        }
      },
      item.label || ''
    ),
    el(
      'div',
      {
        style: {
          flex: 1,
          minWidth: 0,
          fontSize: typo.valueSize,
          color: pickColor(typo.valueColor, sp.valueColor),
          fontWeight: 700,
          whiteSpace: 'nowrap'
        }
      },
      item.value || ''
    )
  )
}

// 可复用的内容层：标题区 + 配置卡片 + 底部装饰（不含背景，便于叠加到 AI 底图）
export function buildPosterContent(config, _theme, sp, typo) {
  const params = sp || resolvePosterStyle(config.posterStyle)
  const ty = typo || resolveTypography(config)
  return [
    buildHeader(config, params, ty),
    el(
      'div',
      {
        style: {
          flex: 1,
          borderRadius: params.cardRadius,
          padding: '10px 20px',
          background: params.cardBg,
          border: `1px solid ${params.cardBorder}`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center'
        }
      },
      (config.items || []).map((item) => buildPosterRow(item, params, ty))
    ),
    el(
      'div',
      {
        style: {
          marginTop: 22,
          display: 'flex',
          alignItems: 'center'
        }
      },
      el('div', {
        style: {
          height: 2,
          flex: 1,
          borderRadius: 1,
          background: `linear-gradient(90deg, ${hexToRgba(params.divider, 0)}, ${params.divider})`
        }
      }),
      el(
        'div',
        {
          style: {
            fontSize: 12,
            color: params.footerText,
            marginLeft: 14,
            letterSpacing: 2
          }
        },
        'ESPORTS · TECHNOLOGY'
      )
    )
  ]
}

export function buildPosterTree(config) {
  const sp = resolvePosterStyle(config.posterStyle)
  const typo = resolveTypography(config)

  return el(
    'div',
    {
      style: {
        width: POSTER_WIDTH,
        height: POSTER_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        paddingLeft: typo.hPadding,
        paddingRight: typo.hPadding,
        paddingTop: 36,
        paddingBottom: 36,
        boxSizing: 'border-box',
        background: sp.background,
        overflow: 'hidden'
      }
    },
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
      ...buildPosterContent(config, null, sp, typo)
    )
  )
}

/**
 * 渲染整屏科技风海报：satori 生成 SVG → sharp 转 PNG。
 * 与 web 端共用同一份配置结构，只是输出通道不同（Node 侧用 satori，浏览器侧用 Fabric）。
 * @param {object} config 门牌配置
 * @returns {Promise<Buffer>} PNG 二进制
 */
export async function renderPoster(config) {
  await hydrateCustomIcons(config)
  const svg = await satori(buildPosterTree(config), {
    width: POSTER_WIDTH,
    height: POSTER_HEIGHT,
    fonts: await loadFonts()
  })
  return sharp(Buffer.from(svg))
    .jpeg({ quality: 92, density: 72 })
    .toBuffer()
}
