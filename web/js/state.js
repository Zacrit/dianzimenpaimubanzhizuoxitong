// 默认配置（网吧电竞场景）
// 背景设置的默认值：四个场景各存一份，互不影响（网吧/餐饮/酒店/固定）
export const DEFAULT_BG = () => ({
    enabled: false,
    mode: 'gradient', // gradient 渐变 | solid 纯色 | image 背景图
    from: '#0a1428',
    to: '#173056',
    angle: 160,
    solid: '#0c1830',
    image: '', // 背景图路径（素材库或上传），mode 为 image 时使用
    imageLum: null, // 背景图明暗采样，渲染时决定压暗还是提亮文字
    grid: 'none' // 纹理底纹：none | fine | coarse | dots | lines
})

export const DEFAULT_CONFIG = {
    // 当前场景：esports 网吧电竞 | dining 餐饮包厢 | hotel 酒店客房 | fixed 办公室会议门牌 | free 自由编辑
    // 背景与素材都按场景分开保存，切场景时自动跟着换
    scene: 'esports',
    roomName: '电竞豪华包间',
    subtitle: '专业配置 · 畅快竞技',
    machineNo: 'A-01',
    themeId: 'tech-blue',
    themeOverrides: {},
    // 布局模板：classic 经典上下 | media-top 顶部媒体 | media-bg 全屏背景 | compact 紧凑信息 | tech-card 科技卡片 | media-card 上媒体下配置
    layout: 'media-card',
    // 顶部/背景媒体：type image|video，src 原始数据，cover 用于渲染的封面图；width/height/x/y 用于 media-card 布局的媒体区
    media: { type: null, src: null, cover: null, width: 800, height: 438, x: 0, y: 0, fit: 'contain' },
    // 背景：按场景各存一份（见 DEFAULT_BG），只作用于本场景的普通布局；
    // 餐饮/酒店/办公室会议门牌的整幅版式另有自己的「版式底图」（config.posterBg）
    backgrounds: { esports: DEFAULT_BG(), dining: DEFAULT_BG(), hotel: DEFAULT_BG(), fixed: DEFAULT_BG(), free: DEFAULT_BG() },
    // 从素材页拖动到画布上的装饰线：{ id, style: accent|solid|thick|dashed, x, y, w }
    decoLines: [],
    // 从素材页「机位素材」拖到画布上的机位牌：{ id, style: pill|round|square|tag|neon, text, color, x, y, w }
    booths: [],
    // 配置行框（素材页「框框素材」选择）：none 不套框 | tab 斜切标签框 | tabRound 圆角标签框 | outline 细描边框
    rowFrame: 'none',
    // 框颜色是否跟随主题主色；关闭时用参考图的固定红
    frameFollowTheme: false,
    // 从素材页拖到画布上的独立空框（装饰底板）：{ id, style, color, cx, cy, centered, x, y, w }
    frames: [],
    // 空白布局上的自由编辑元素（画布坐标单位是设计像素）：
    // text  { id, type:'text', text, x, y, w, size, weight, color, align, lineHeight, charSpacing, opacity }
    // icon  { id, type:'icon', iconId, iconVariant, x, y, size, fill, iconColor, radius, opacity }
    // image { id, type:'image', src, x, y, w, h, opacity }
    // rect  { id, type:'rect', x, y, w, h, fill, stroke, strokeWidth, radius, opacity }
    freeform: [],
    // 横屏空白画布上的自由元素（结构同上，坐标是 1280×800 的横屏坐标）
    freeformLandscape: [],
    typography: {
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
        // 各元素类型的整体偏移（批量微调，默认 0）
        titleX: 0, titleY: 0,
        subtitleX: 0, subtitleY: 0,
        iconX: 0, iconY: 25,
        labelX: 0, labelY: 0,
        valueX: 0, valueY: 0,
        machineX: 0, machineY: 0,
        // 机号标识样式与颜色：solid 实心色块 | outline 描边 | pill 浅色胶囊 | underline 下划线标签
        machineStyle: 'solid',
        machineColor: '#e53e3e',
        // 各元素字重（300 细 / 400 常规 / 500 中等 / 600 半粗 / 700 加粗 / 800 特粗 / 900 极粗）
        titleWeight: 700,
        subtitleWeight: 400,
        labelWeight: 400,
        valueWeight: 600,
        titleBold: true,
        subtitleBold: false,
        labelBold: false,
        valueBold: false
    },
    items: [
        { icon: 'cpu', label: 'CPU', value: 'AMD 7800X', customIcon: null, offsets: defaultOffsets() },
        { icon: 'gpu', label: '显卡', value: 'RTX 5070', customIcon: null, offsets: defaultOffsets() },
        { icon: 'ram', label: '内存', value: '32GB DDR5', customIcon: null, offsets: defaultOffsets() },
        { icon: 'monitor', label: '显示器', value: '2K 400Hz', customIcon: null, offsets: defaultOffsets() },
        { icon: 'keyboard', label: '键盘', value: '机械键盘', customIcon: null, offsets: defaultOffsets() },
        { icon: 'headset', label: '耳机', value: '游戏耳机', customIcon: null, offsets: defaultOffsets() },
        { icon: 'mouse', label: '鼠标', value: '电竞鼠标', customIcon: null, offsets: defaultOffsets() }
    ]
}

// 单个元素（图标/标签/值）的独立偏移，拖拽时只移动该元素
export function defaultOffsets() {
    return {
        icon: { x: 0, y: 0 },
        label: { x: 0, y: 0 },
        value: { x: 0, y: 0 }
    }
}

// 场景（网吧电竞为首位、默认）
export const SCENES = [
    { id: 'esports', name: '网吧电竞' },
    { id: 'dining', name: '餐饮包厢' },
    { id: 'hotel', name: '酒店客房' },
    { id: 'fixed', name: '办公室会议门牌' },
    { id: 'free', name: '自由编辑' }
]

// 制作模式
export const MODES = [
    { id: 'local', name: '本地制作' },
    { id: 'ai', name: 'AI智能生成' },
    { id: 'compose', name: '图片合成' }
]

// 状态语义
export const STATUS_SEMANTICS = [
    { id: 'idle', name: '空闲', color: '#22c55e' },
    { id: 'using', name: '使用中', color: '#2b7de9' },
    { id: 'booked', name: '已预约', color: '#f59e0b' }
]
