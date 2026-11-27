// 统一的排版覆盖参数：字号、文字颜色、内容水平/垂直位置
// 颜色为空字符串表示回退到各风格/主题的默认颜色
export const DEFAULT_TYPOGRAPHY = {
    fontFamily: 'SimHei',
    titleSize: 46,
    subtitleSize: 17,
    labelSize: 16,
    valueSize: 17,
    iconSize: 48,
    titleColor: '',
    subtitleColor: '',
    labelColor: '',
    valueColor: '',
    hPadding: 60,
    vOffset: 0,
    lineGap: 16,
    // 各元素独立水平/垂直偏移
    titleX: 0, titleY: 0,
    subtitleX: 0, subtitleY: 0,
    iconX: 0, iconY: 0,
    labelX: 0, labelY: 0,
    valueX: 0, valueY: 0,
    machineX: 0, machineY: 0,
    // 机号标识样式与颜色
    machineStyle: 'solid',
    machineColor: '#e53e3e',
    // 各元素文字加粗（保留旧字段，兼容此前的配置与平台模板导出）
    titleBold: true,
    subtitleBold: false,
    labelBold: false,
    valueBold: false,
    machineBold: true,
    // 各元素字重（100–900，400 常规 / 700 加粗）；未填时按上面的加粗布尔值推导
    titleWeight: 700,
    subtitleWeight: 400,
    labelWeight: 400,
    valueWeight: 600
}

// 独立偏移的允许范围
const OFFSET_X_RANGE = [-300, 300]
const OFFSET_Y_RANGE = [-200, 200]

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
        fontFamily: typeof t.fontFamily === 'string' && t.fontFamily ? t.fontFamily : DEFAULT_TYPOGRAPHY.fontFamily,
        titleSize: num(t.titleSize, DEFAULT_TYPOGRAPHY.titleSize, 12, 90),
        subtitleSize: num(t.subtitleSize, DEFAULT_TYPOGRAPHY.subtitleSize, 10, 40),
        labelSize: num(t.labelSize, DEFAULT_TYPOGRAPHY.labelSize, 10, 40),
        valueSize: num(t.valueSize, DEFAULT_TYPOGRAPHY.valueSize, 10, 40),
        iconSize: num(t.iconSize, DEFAULT_TYPOGRAPHY.iconSize, 28, 96),
        titleColor: color(t.titleColor),
        subtitleColor: color(t.subtitleColor),
        labelColor: color(t.labelColor),
        valueColor: color(t.valueColor),
        hPadding: num(t.hPadding, DEFAULT_TYPOGRAPHY.hPadding, 0, 120),
        vOffset: num(t.vOffset, DEFAULT_TYPOGRAPHY.vOffset, -300, 300),
        lineGap: num(t.lineGap, DEFAULT_TYPOGRAPHY.lineGap, 0, 60),
        titleX: num(t.titleX, 0, OFFSET_X_RANGE[0], OFFSET_X_RANGE[1]),
        titleY: num(t.titleY, 0, OFFSET_Y_RANGE[0], OFFSET_Y_RANGE[1]),
        subtitleX: num(t.subtitleX, 0, OFFSET_X_RANGE[0], OFFSET_X_RANGE[1]),
        subtitleY: num(t.subtitleY, 0, OFFSET_Y_RANGE[0], OFFSET_Y_RANGE[1]),
        iconX: num(t.iconX, 0, OFFSET_X_RANGE[0], OFFSET_X_RANGE[1]),
        iconY: num(t.iconY, DEFAULT_TYPOGRAPHY.iconY, OFFSET_Y_RANGE[0], OFFSET_Y_RANGE[1]),
        labelX: num(t.labelX, 0, OFFSET_X_RANGE[0], OFFSET_X_RANGE[1]),
        labelY: num(t.labelY, 0, OFFSET_Y_RANGE[0], OFFSET_Y_RANGE[1]),
        valueX: num(t.valueX, 0, OFFSET_X_RANGE[0], OFFSET_X_RANGE[1]),
        valueY: num(t.valueY, 0, OFFSET_Y_RANGE[0], OFFSET_Y_RANGE[1]),
        machineX: num(t.machineX, 0, OFFSET_X_RANGE[0], OFFSET_X_RANGE[1]),
        machineY: num(t.machineY, 0, OFFSET_Y_RANGE[0], OFFSET_Y_RANGE[1]),
        machineStyle: ['solid', 'outline', 'pill', 'underline'].includes(t.machineStyle) ? t.machineStyle : 'solid',
        machineColor: color(t.machineColor) || '#e53e3e',
        titleBold: bool(t.titleBold, true),
        subtitleBold: bool(t.subtitleBold, false),
        labelBold: bool(t.labelBold, false),
        valueBold: bool(t.valueBold, false),
        machineBold: bool(t.machineBold, true),
        // 字重：显式填了就用，没填按旧版「加粗」布尔推导，保证老配置看起来不变
        titleWeight: weight(t.titleWeight, bool(t.titleBold, true), DEFAULT_TYPOGRAPHY.titleWeight),
        subtitleWeight: weight(t.subtitleWeight, bool(t.subtitleBold, false), DEFAULT_TYPOGRAPHY.subtitleWeight),
        labelWeight: weight(t.labelWeight, bool(t.labelBold, false), DEFAULT_TYPOGRAPHY.labelWeight),
        valueWeight: weight(t.valueWeight, bool(t.valueBold, false), DEFAULT_TYPOGRAPHY.valueWeight)
    }
}

function weight(value, bold, boldFallback) {
    const n = num(value, null, 100, 900)
    if (n !== null) return Math.round(n / 100) * 100
    return bold ? 700 : boldFallback
}

function bool(value, fallback) {
    return typeof value === 'boolean' ? value : fallback
}

// 自定义颜色优先，为空时回退到风格默认色
export function pickColor(custom, fallback) {
    return custom || fallback
}
