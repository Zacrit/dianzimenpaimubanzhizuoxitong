// 统一的排版覆盖参数：字号、文字颜色、内容水平/垂直位置
// 颜色为空字符串表示回退到各风格/主题的默认颜色
export const DEFAULT_TYPOGRAPHY = {
  titleSize: 46,
  subtitleSize: 17,
  labelSize: 16,
  valueSize: 17,
  titleColor: '',
  subtitleColor: '',
  labelColor: '',
  valueColor: '',
  hPadding: 36,
  vOffset: 0,
  lineGap: 16
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

function num(value, fallback, min, max) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return clamp(n, min, max)
}

// 仅接受 6 位十六进制颜色，其余归一为空（回退默认）
function color(value) {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) return value
  return ''
}

export function resolveTypography(config) {
  const t = (config && config.typography) || {}
  return {
    titleSize: num(t.titleSize, DEFAULT_TYPOGRAPHY.titleSize, 12, 90),
    subtitleSize: num(t.subtitleSize, DEFAULT_TYPOGRAPHY.subtitleSize, 10, 40),
    labelSize: num(t.labelSize, DEFAULT_TYPOGRAPHY.labelSize, 10, 40),
    valueSize: num(t.valueSize, DEFAULT_TYPOGRAPHY.valueSize, 10, 40),
    titleColor: color(t.titleColor),
    subtitleColor: color(t.subtitleColor),
    labelColor: color(t.labelColor),
    valueColor: color(t.valueColor),
    hPadding: num(t.hPadding, DEFAULT_TYPOGRAPHY.hPadding, 0, 120),
    vOffset: num(t.vOffset, DEFAULT_TYPOGRAPHY.vOffset, -300, 300),
    lineGap: num(t.lineGap, DEFAULT_TYPOGRAPHY.lineGap, 0, 60)
  }
}

// 自定义颜色优先，为空时回退到风格默认色
export function pickColor(custom, fallback) {
  return custom || fallback
}
