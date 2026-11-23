import satori from 'satori'
import sharp from 'sharp'
import { el, loadFonts, CARD_WIDTH, CARD_HEIGHT } from './shared.js'
import { resolveTheme } from './themes.js'
import { hardwareIcon } from './hardware-icons.js'
import { hydrateCustomIcons } from './images.js'
import { resolveTypography, pickColor } from './typography.js'

export const DEFAULT_CONFIG = {
  roomName: '包间名称',
  subtitle: '专业配置 · 畅快竞技',
  machineNo: '机号',
  themeId: 'tech-blue',
  themeOverrides: {},
  items: [
    { icon: 'cpu', label: 'CPU', value: 'AMD 7800X' },
    { icon: 'gpu', label: '显卡', value: 'RTX 5070' },
    { icon: 'ram', label: '内存', value: '32GB DDR5' },
    { icon: 'monitor', label: '显示器', value: '2K 400Hz' },
    { icon: 'keyboard', label: '键盘', value: '机械键盘' },
    { icon: 'headset', label: '耳机', value: '游戏耳机' },
    { icon: 'mouse', label: '鼠标', value: '电竞鼠标' }
  ]
}

function buildFullRow(item, theme, textColor, typo) {
  let iconNode
  if (item._iconDataUrl) {
    iconNode = el('img', {
      src: item._iconDataUrl,
      style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10 }
    })
  } else {
    iconNode = hardwareIcon(item.icon, { size: 24, color: '#ffffff' })
    if (!iconNode) {
      iconNode = el('div', { style: { color: '#fff', fontSize: 16 } }, (item.label || '?').charAt(0))
    }
  }
  return el(
    'div',
    { style: { display: 'flex', alignItems: 'center', gap: 14, marginBottom: typo.lineGap } },
    el(
      'div',
      {
        style: {
          width: 48,
          height: 48,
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
    el(
      'div',
      {
        style: {
          fontSize: typo.labelSize,
          color: pickColor(typo.labelColor, textColor),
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
          color: pickColor(typo.valueColor, textColor),
          fontWeight: 600,
          whiteSpace: 'nowrap'
        }
      },
      item.value || ''
    )
  )
}

export function buildTree(config, topDataUrl = null) {
  const theme = resolveTheme(config.themeId, config.themeOverrides)
  const typo = resolveTypography(config)
  const textColor = theme.dark ? '#f1f5f9' : '#1f2937'

  const top = el(
    'div',
    {
      style: {
        width: CARD_WIDTH,
        height: 400,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: topDataUrl
          ? undefined
          : `linear-gradient(135deg, ${theme.primaryDark}, ${theme.primary} 60%, ${theme.accent})`,
        overflow: 'hidden',
        position: 'relative'
      }
    },
    topDataUrl
      ? el('img', { src: topDataUrl, width: CARD_WIDTH, height: 400, style: { objectFit: 'cover' } })
      : null,
    el(
      'div',
      {
        style: {
          position: 'absolute',
          color: pickColor(typo.titleColor, '#ffffff'),
          fontSize: typo.titleSize,
          fontWeight: 700,
          textShadow: '0 2px 8px rgba(0,0,0,0.35)'
        }
      },
      config.roomName || ''
    )
  )

  const body = el(
    'div',
    {
      style: {
        flex: 1,
        marginTop: typo.vOffset,
        paddingLeft: typo.hPadding,
        paddingRight: typo.hPadding,
        paddingTop: 28,
        paddingBottom: 28,
        display: 'flex',
        flexDirection: 'column',
        background: theme.background
      }
    },
    el(
      'div',
      {
        style: {
          fontSize: typo.subtitleSize,
          color: pickColor(typo.subtitleColor, theme.primary),
          marginBottom: 20,
          textAlign: 'center'
        }
      },
      config.subtitle || ''
    ),
    (config.items || []).map((it) => buildFullRow(it, theme, textColor, typo)),
    el('div', { style: { flex: 1 } }),
    el(
      'div',
      {
        style: {
          alignSelf: 'center',
          background: '#e53e3e',
          color: '#fff',
          fontSize: 20,
          fontWeight: 700,
          padding: '10px 44px',
          borderRadius: 10,
          marginBottom: 8
        }
      },
      config.machineNo || ''
    )
  )

  return el(
    'div',
    {
      style: {
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        background: theme.background
      }
    },
    top,
    body
  )
}

/**
 * 渲染 800×1280 门牌成品（配置卡）：satori → SVG → PNG。
 * @param {object} config 门牌配置
 * @param {string | null} [topDataUrl=null] 顶部媒体区图片 dataURL（视频封面也走这里）
 * @returns {Promise<Buffer>} PNG 二进制
 */
export async function renderCard(config, topDataUrl = null) {
  await hydrateCustomIcons(config)
  const tree = buildTree(config, topDataUrl)
  const svg = await satori(tree, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts: await loadFonts()
  })
  return sharp(Buffer.from(svg))
    .jpeg({ quality: 92, density: 72 })
    .toBuffer()
}
