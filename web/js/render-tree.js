import { el, CARD_WIDTH, CARD_HEIGHT, bgFor, sceneOfLayout } from './el.js?v=20261220a'
import { resolveTheme } from './themes.js?v=20261127h'
import { hardwareIcon } from './hardware-icons.js?v=20261127h'
import { resolveTypography, pickColor } from './typography.js?v=20261127h'
import { hexA } from './utils.js?v=20261127h'

const translate = (x, y) => `translate(${x || 0}px, ${y || 0}px)`

// 布局模板选项：orient 区分画布方向，布局卡片只列当前方向的那几张，方向由「选择布局」旁的下拉切换
// scenes：该布局属于哪些场景。网吧电竞 3 张通用、餐饮 3 套、酒店 2 套、办公室会议门牌 1 套；空白画布额外给「自由编辑」场景用。
export const LAYOUT_OPTIONS = [
  { id: 'dining-red', name: '餐饮·国潮喜宴（红金）', orient: 'portrait', scenes: ['dining'] },
  { id: 'dining-cream', name: '餐饮·茶席雅间（米色）', orient: 'portrait', scenes: ['dining'] },
  { id: 'dining-ink', name: '餐饮·水墨雅集（青蓝）', orient: 'portrait', scenes: ['dining'] },
  { id: 'hotel-jade', name: '酒店·雅致客房（墨绿金）', orient: 'portrait', scenes: ['hotel'] },
  { id: 'hotel-slate', name: '酒店·简约客房（浅灰蓝）', orient: 'portrait', scenes: ['hotel'] },
  { id: 'fixed-office', name: '办公室会议门牌（胡桃木）', orient: 'portrait', scenes: ['fixed'] },
  { id: 'tech-card', name: '科技卡片（深色边框·渐变）', orient: 'portrait', scenes: ['esports'] },
  { id: 'media-card', name: '上媒体下配置（包间名称在下）', orient: 'portrait', scenes: ['esports'] },
  { id: 'blank', name: '空白（什么都不放）', orient: 'portrait', scenes: ['esports', 'dining', 'hotel', 'fixed', 'free'] },
  { id: 'landscape', name: '横屏（左媒体右配置）', orient: 'landscape', scenes: ['esports'] },
  { id: 'blank-landscape', name: '横屏空白（什么都不放）', orient: 'landscape', scenes: ['esports', 'free'] }
]

// 按场景 + 方向取布局卡；场景没有该方向的布局（比如餐饮只有竖屏）返回空数组
export function layoutsFor(scene, orient) {
  const wantLandscape = orient === 'landscape'
  return LAYOUT_OPTIONS.filter(
    (l) => (wantLandscape ? l.orient === 'landscape' : l.orient !== 'landscape') && (l.scenes || []).includes(scene)
  )
}

const ZERO_OFFSET = { x: 0, y: 0 }
function rowOffsets(item) {
  const o = item.offsets || {}
  return {
    icon: o.icon || ZERO_OFFSET,
    label: o.label || ZERO_OFFSET,
    value: o.value || ZERO_OFFSET
  }
}

// 标签列固定宽度，保证后面的值列从同一 x 起始（左对齐）
const LABEL_COL_WIDTH = 72
// 背景：纯色用 backgroundColor；渐变/网格用 backgroundImage（satori 不接受裸色作 backgroundImage）
function buildBackground(bg) {
  const gridLayers = bg.grid ? [
    'repeating-linear-gradient(45deg, rgba(120,170,255,0.07) 0 1px, transparent 1px 34px)',
    'repeating-linear-gradient(-45deg, rgba(120,170,255,0.07) 0 1px, transparent 1px 34px)'
  ] : []
  if (bg.mode === 'solid') {
    const out = { backgroundColor: bg.solid }
    if (gridLayers.length) out.backgroundImage = gridLayers.join(', ')
    return out
  }
  return {
    backgroundImage: [...gridLayers, `linear-gradient(${bg.angle}deg, ${bg.from}, ${bg.to})`].join(', ')
  }
}

// 根背景：tech-card 始终用自定义背景；其他布局仅在 enabled 时覆盖，否则用主题底色
function rootBackground(config, layout, theme) {
  const bg = bgFor(config, sceneOfLayout(layout, config))
  if (layout === 'tech-card' || bg.enabled) return buildBackground(bg)
  return { backgroundColor: theme.background }
}

function buildIconNode(item, boxSize, cutout) {
  const box = boxSize || 48
  if (item.customIcon) {
    const s = Math.round(box * 0.62)
    return el('img', {
      src: item.customIcon,
      width: s,
      height: s,
      style: { objectFit: 'contain' }
    })
  }
  const builtin = hardwareIcon(item.icon, {
    size: Math.round(box * 0.5),
    color: '#ffffff',
    variant: item.iconVariant || 'line',
    cutout: cutout || '#2b7de9'
  })
  if (builtin) return builtin
  return el(
    'div',
    { style: { color: '#fff', fontSize: Math.round(box * 0.34) } },
    (item.label || '?').charAt(0)
  )
}

/* ============ 经典/媒体/紧凑 布局的行与头部 ============ */
function buildFullRow(item, theme, textColor, typo) {
  const off = rowOffsets(item)
  return el(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        marginBottom: typo.lineGap
      }
    },
    el(
      'div',
      {
        style: {
          width: typo.iconSize,
          height: typo.iconSize,
          borderRadius: Math.round(typo.iconSize * 0.22),
          background: theme.primary,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          transform: translate(typo.iconX + off.icon.x, typo.iconY + off.icon.y)
        }
      },
      buildIconNode(item, typo.iconSize, theme.primary)
    ),
    el(
      'div',
      {
        style: {
          width: LABEL_COL_WIDTH,
          fontSize: typo.labelSize,
          fontWeight: typo.labelWeight,
          color: pickColor(typo.labelColor, textColor),
          flexShrink: 0,
          whiteSpace: 'nowrap',
          transform: translate(typo.labelX + off.label.x, typo.labelY + off.label.y)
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
          fontWeight: typo.valueWeight,
          whiteSpace: 'nowrap',
          textAlign: 'left',
          transform: translate(typo.valueX + off.value.x, typo.valueY + off.value.y)
        }
      },
      item.value || ''
    )
  )
}

function buildGradientHeader(theme, typo, config) {
  return el(
    'div',
    {
      style: {
        width: CARD_WIDTH,
        height: 400,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: `linear-gradient(135deg, ${theme.primaryDark}, ${theme.primary} 60%, ${theme.accent})`,
        overflow: 'hidden',
        position: 'relative'
      }
    },
    el(
      'div',
      {
        style: {
          position: 'absolute',
          color: pickColor(typo.titleColor, '#ffffff'),
          fontSize: typo.titleSize,
          fontWeight: typo.titleWeight,
          textShadow: '0 2px 8px rgba(0,0,0,0.35)',
          transform: translate(typo.titleX, typo.titleY)
        }
      },
      config.roomName || ''
    )
  )
}

function buildMediaHeader(theme, typo, config) {
  const cover = config.media && config.media.cover
  return el(
    'div',
    {
      style: {
        width: CARD_WIDTH,
        height: 400,
        position: 'relative',
        overflow: 'hidden',
        background: theme.primaryDark,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }
    },
    cover
      ? el('img', {
          src: cover,
          width: CARD_WIDTH,
          height: 400,
          style: { position: 'absolute', objectFit: 'cover' }
        })
      : el('div', { style: { color: 'rgba(255,255,255,0.85)', fontSize: 18 } }, '请上传顶部图片或视频'),
    el('div', {
      style: {
        position: 'absolute',
        left: 0, right: 0, bottom: 0,
        height: 170,
        background: 'linear-gradient(to top, rgba(0,0,0,0.68), rgba(0,0,0,0))'
      }
    }),
    el(
      'div',
      {
        style: {
          position: 'absolute',
          left: 0, right: 0, bottom: 34,
          textAlign: 'center',
          color: pickColor(typo.titleColor, '#ffffff'),
          fontSize: typo.titleSize,
          fontWeight: typo.titleWeight,
          textShadow: '0 2px 8px rgba(0,0,0,0.45)',
          transform: translate(typo.titleX, typo.titleY)
        }
      },
      config.roomName || ''
    )
  )
}

// 机号标识：solid 实心色块 / outline 描边 / pill 浅色胶囊 / underline 下划线标签
function buildMachineBadge(typo, text) {
  const color = typo.machineColor || '#e53e3e'
  const base = {
    alignSelf: 'center',
    fontSize: 20,
    fontWeight: typo.machineBold ? 700 : 400,
    whiteSpace: 'nowrap',
    marginBottom: 8,
    transform: translate(typo.machineX, typo.machineY)
  }
  if (typo.machineStyle === 'outline') {
    return el('div', {
      style: { ...base, color, background: 'transparent', border: `2px solid ${color}`, padding: '8px 42px', borderRadius: 10 }
    }, text)
  }
  if (typo.machineStyle === 'pill') {
    return el('div', {
      style: { ...base, color, background: hexA(color, 0.12), border: `1.5px solid ${hexA(color, 0.55)}`, padding: '8px 42px', borderRadius: 999 }
    }, text)
  }
  if (typo.machineStyle === 'underline') {
    return el('div', {
      style: { ...base, color, background: 'transparent', padding: '4px 14px', borderRadius: 0, borderBottom: `4px solid ${color}` }
    }, text)
  }
  return el('div', {
    style: { ...base, color: '#ffffff', background: color, padding: '10px 44px', borderRadius: 10 }
  }, text)
}

/**
 * 配置区主体：标题、副标题、若干「图标 + 标签 + 值」行与分隔线。
 * @param {object} theme 解析后的配色
 * @param {object} typo 解析后的排版参数
 * @param {object} config 运行时配置
 * @param {string} textColor 正文颜色（由背景深浅决定）
 * @param {{compact?: boolean}} [opts] compact=紧凑模式（媒体卡片用）
 * @returns {object[]} 节点数组
 */
function buildConfigBody(theme, typo, config, textColor, opts = {}) {
  const onMedia = !!opts.onMedia
  return el(
    'div',
    {
      style: {
        flex: 1,
        marginTop: typo.vOffset,
        paddingLeft: typo.hPadding,
        paddingRight: typo.hPadding,
        paddingTop: opts.paddingTop ?? 28,
        paddingBottom: 28,
        display: 'flex',
        flexDirection: 'column',
        background: onMedia ? 'transparent' : theme.background
      }
    },
    el(
      'div',
      {
        style: {
          fontSize: typo.subtitleSize,
          fontWeight: typo.subtitleWeight,
          color: pickColor(typo.subtitleColor, onMedia ? '#e8eef7' : theme.primary),
          marginBottom: 20,
          textAlign: 'center',
          transform: translate(typo.subtitleX, typo.subtitleY)
        }
      },
      config.subtitle || ''
    ),
    (config.items || []).map((it) => buildFullRow(it, theme, textColor, typo)),
    el('div', { style: { flex: 1 } }),
    buildMachineBadge(typo, config.machineNo || '')
  )
}

/* ============ 科技卡片布局（tech-card） ============ */
function buildTechCardRow(item, idx, total, theme, typo) {
  const off = rowOffsets(item)
  return el(
    'div',
    {
      style: {
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        gap: 18,
        borderBottom: idx < total - 1 ? `1px solid ${hexA(theme.accent, 0.16)}` : 'none'
      }
    },
    el(
      'div',
      {
        style: {
          width: typo.iconSize,
          height: typo.iconSize,
          borderRadius: Math.round(typo.iconSize * 0.22),
          background: `linear-gradient(135deg, ${theme.primary}, ${theme.primaryDark})`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          transform: translate(typo.iconX + off.icon.x, typo.iconY + off.icon.y)
        }
      },
      buildIconNode(item, typo.iconSize, theme.primary)
    ),
    el(
      'div',
      {
        style: {
          width: 76,
          fontSize: typo.labelSize,
          color: pickColor(typo.labelColor, '#9fb2cc'),
          flexShrink: 0,
          whiteSpace: 'nowrap',
          transform: translate(typo.labelX + off.label.x, typo.labelY + off.label.y)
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
          color: pickColor(typo.valueColor, '#f4f8ff'),
          fontWeight: typo.valueWeight,
          whiteSpace: 'nowrap',
          transform: translate(typo.valueX + off.value.x, typo.valueY + off.value.y)
        }
      },
      item.value || ''
    )
  )
}

function buildTechCard(theme, typo, config) {
  const items = config.items || []
  return el(
    'div',
    {
      style: {
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        color: '#ffffff',
        fontFamily: typo.fontFamily,
        ...buildBackground(bgFor(config, sceneOfLayout(config.layout, config)))
      }
    },
    el(
      'div',
      {
        style: {
          position: 'relative',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          padding: '44px 40px 34px'
        }
      },
      el(
        'div',
        {
          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }
        },
        el(
          'div',
          { style: { color: theme.accent, fontSize: 14, letterSpacing: 3, fontWeight: 600 } },
          'TECH CONFIG'
        ),
        el(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'center',
              border: `1px solid ${hexA(theme.accent, 0.7)}`,
              borderRadius: 20,
              padding: '7px 16px',
              color: '#d6e2f5',
              fontSize: 14,
              fontWeight: typo.machineBold ? 700 : 400
            }
          },
          el('span', {}, 'NO. '),
          el(
            'span',
            { style: { transform: translate(typo.machineX, typo.machineY) } },
            config.machineNo || ''
          )
        )
      ),
      el(
        'div',
        {
          style: {
            marginTop: 22,
            color: pickColor(typo.titleColor, '#ffffff'),
            fontSize: typo.titleSize,
            fontWeight: typo.titleWeight,
            whiteSpace: 'nowrap',
            transform: translate(typo.titleX, typo.titleY)
          }
        },
        config.roomName || ''
      ),
      el(
        'div',
        {
          style: {
            marginTop: 12,
            color: pickColor(typo.subtitleColor, theme.accent),
            fontSize: typo.subtitleSize,
            fontWeight: typo.subtitleWeight,
            whiteSpace: 'nowrap',
            transform: translate(typo.subtitleX, typo.subtitleY)
          }
        },
        config.subtitle || ''
      ),
      el('div', {
        style: {
          marginTop: 24,
          height: 2,
          background: `linear-gradient(to right, ${theme.primary}, ${hexA(theme.primary, 0)})`
        }
      }),
      el(
        'div',
        {
          style: {
            marginTop: 24,
            flex: 1,
            border: `1px solid ${hexA(theme.accent, 0.4)}`,
            borderRadius: 14,
            background: 'rgba(8,18,38,0.42)',
            display: 'flex',
            flexDirection: 'column',
            padding: '6px 24px'
          }
        },
        items.map((it, i) => buildTechCardRow(it, i, items.length, theme, typo))
      ),
      el(
        'div',
        {
          style: {
            marginTop: 20,
            display: 'flex',
            alignItems: 'center',
            gap: 14
          }
        },
        el('div', {
          style: {
            flex: 1,
            height: 2,
            background: `linear-gradient(to right, ${hexA(theme.primary, 0)}, ${theme.primary})`
          }
        }),
        el(
          'div',
          { style: { color: '#7d93b5', fontSize: 13, letterSpacing: 2, whiteSpace: 'nowrap' } },
          'ESPORTS · TECHNOLOGY'
        )
      )
    )
  )
}

/* ============ 上媒体下配置布局（media-card） ============ */
function buildMediaCard(theme, typo, config) {
  const m = config.media || {}
  const cover = m.cover
  const mw = Math.max(100, m.width || 800)
  const mh = Math.max(80, m.height || 438)
  const mx = m.x || 0
  const my = m.y || 0
  const textColor = theme.dark ? '#f1f5f9' : '#1f2937'

  const mediaBox = el(
    'div',
    {
      style: {
        width: mw,
        height: mh,
        marginLeft: mx,
        marginTop: my,
        position: 'relative',
        overflow: 'hidden',
        flexShrink: 0,
        background: cover ? theme.primaryDark : 'linear-gradient(135deg, #eef2f8, #dfe7f2)'
      }
    },
    cover
      ? el('img', {
          src: cover,
          width: mw,
          height: mh,
          style: { position: 'absolute', objectFit: m.fit || 'cover' }
        })
      : el('div', {
          style: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center', color: '#8a97a8' }
        },
        el('div', { style: { width: 54, height: 54, borderRadius: 12, border: '2px dashed #b3c0d0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, color: '#a6b3c4' } }, '+'),
        el('div', { style: { fontSize: 18 } }, '请上传图片或视频'),
        el('div', { style: { fontSize: 13, color: '#a6b3c4' } }, '在左侧「顶部 / 背景媒体」上传')),
    cover
      ? el('div', {
          style: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 60, background: 'linear-gradient(to top, rgba(0,0,0,0.4), rgba(0,0,0,0))' }
        })
      : null
  )

  const body = el(
    'div',
    {
      style: {
        flex: 1,
        minHeight: 0,
        paddingTop: 26,
        paddingBottom: 28,
        paddingLeft: typo.hPadding,
        paddingRight: typo.hPadding,
        display: 'flex',
        flexDirection: 'column',
        background: theme.background
      }
    },
    el(
      'div',
      {
        style: {
          textAlign: 'center',
          fontSize: typo.titleSize,
          fontWeight: typo.titleWeight,
          color: pickColor(typo.titleColor, theme.primary),
          whiteSpace: 'nowrap',
          transform: translate(typo.titleX, typo.titleY)
        }
      },
      config.roomName || ''
    ),
    el(
      'div',
      {
        style: {
          textAlign: 'center',
          fontSize: typo.subtitleSize,
          fontWeight: typo.subtitleWeight,
          color: pickColor(typo.subtitleColor, theme.primary),
          marginTop: 6,
          marginBottom: 22,
          whiteSpace: 'nowrap',
          transform: translate(typo.subtitleX, typo.subtitleY)
        }
      },
      config.subtitle || ''
    ),
    (config.items || []).map((it) => buildFullRow(it, theme, textColor, typo)),
    el('div', { style: { flex: 1 } }),
    buildMachineBadge(typo, config.machineNo || '')
  )

  return el(
    'div',
    {
      style: {
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        ...rootBackground(config, 'media-card', theme),
        fontFamily: typo.fontFamily
      }
    },
    mediaBox,
    body
  )
}

/* ============ 入口：按布局分支 ============ */
export function buildTree(config) {
  const theme = resolveTheme(config.themeId, config.themeOverrides)
  const typo = resolveTypography(config)
  const layout = config.layout || 'classic'

  // 空白布局：只留一块空画布，文字、图标、装饰一律不放
  if (layout === 'blank' || layout === 'blank-landscape') {
    const w = layout === 'blank-landscape' ? 1280 : CARD_WIDTH
    const h = layout === 'blank-landscape' ? 800 : CARD_HEIGHT
    return el('div', {
      style: {
        width: w,
        height: h,
        display: 'flex',
        backgroundColor: '#ffffff',
        fontFamily: typo.fontFamily
      }
    })
  }

  // 科技卡片布局：独立结构
  if (layout === 'tech-card') {
    return buildTechCard(theme, typo, config)
  }

  // 上媒体下配置布局
  if (layout === 'media-card') {
    return buildMediaCard(theme, typo, config)
  }

  // 全屏媒体背景布局
  if (layout === 'media-bg') {
    const cover = config.media && config.media.cover
    const lightText = '#f1f5f9'
    return el(
      'div',
      {
        style: {
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          background: theme.primaryDark,
          fontFamily: typo.fontFamily
        }
      },
      cover
        ? el('img', {
            src: cover,
            width: CARD_WIDTH,
            height: CARD_HEIGHT,
            style: { position: 'absolute', objectFit: 'cover' }
          })
        : el('div', {
            style: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.85)', fontSize: 18 }
          }, '请上传背景图片或视频'),
      el('div', {
        style: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, background: 'rgba(0,0,0,0.48)' }
      }),
      el(
        'div',
        {
          style: {
            position: 'relative',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            paddingTop: 46
          }
        },
        el(
          'div',
          {
            style: {
              textAlign: 'center',
              color: pickColor(typo.titleColor, '#ffffff'),
              fontSize: typo.titleSize,
              fontWeight: typo.titleWeight,
              textShadow: '0 2px 8px rgba(0,0,0,0.5)',
              marginBottom: 22,
              transform: translate(typo.titleX, typo.titleY)
            }
          },
          config.roomName || ''
        ),
        buildConfigBody(theme, typo, config, lightText, { onMedia: true, paddingTop: 0 })
      )
    )
  }

  // 紧凑信息布局
  if (layout === 'compact') {
    const textColor = theme.dark ? '#f1f5f9' : '#1f2937'
    return el(
      'div',
      {
        style: {
          width: CARD_WIDTH,
          height: CARD_HEIGHT,
          display: 'flex',
          flexDirection: 'column',
          ...rootBackground(config, layout, theme),
          fontFamily: typo.fontFamily
        }
      },
      el(
        'div',
        {
          style: {
            paddingTop: 52,
            paddingLeft: typo.hPadding,
            paddingRight: typo.hPadding,
            textAlign: 'center',
            color: pickColor(typo.titleColor, theme.primary),
            fontSize: typo.titleSize,
            fontWeight: typo.titleWeight,
            transform: translate(typo.titleX, typo.titleY)
          }
        },
        config.roomName || ''
      ),
      buildConfigBody(theme, typo, config, textColor, { paddingTop: 24 })
    )
  }

  // classic / media-top：上下结构
  const textColor = theme.dark ? '#f1f5f9' : '#1f2937'
  const header = layout === 'media-top'
    ? buildMediaHeader(theme, typo, config)
    : buildGradientHeader(theme, typo, config)

  return el(
    'div',
    {
      style: {
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        ...rootBackground(config, layout, theme),
        fontFamily: typo.fontFamily
      }
    },
    header,
    buildConfigBody(theme, typo, config, textColor)
  )
}
