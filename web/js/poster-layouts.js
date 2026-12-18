// 整幅底图版式（poster layouts）：背景是一张完整 800×1280 底图，文字/胶囊/分隔线都是自由元素。
// 餐饮包厢 3 套 + 酒店客房 2 套 + 固定门牌 1 套，结构与空白画布同构，
// 因此拖动、双击改字、Delete 删除、左侧「自由编辑」面板、导出全部复用，不需要额外交互代码。
// 元素 id 约定：<前缀>-name 为主名称（导出文件名取它）。

export const BG_LAYOUTS = [
  // 餐饮包厢
  { id: 'dining-red', key: 'red', name: '餐饮·国潮喜宴（红金）', scene: 'dining' },
  { id: 'dining-cream', key: 'cream', name: '餐饮·茶席雅间（米色）', scene: 'dining' },
  { id: 'dining-ink', key: 'ink', name: '餐饮·水墨雅集（青蓝）', scene: 'dining' },
  // 酒店客房
  { id: 'hotel-jade', key: 'jade', name: '酒店·雅致客房（墨绿金）', scene: 'hotel' },
  { id: 'hotel-slate', key: 'slate', name: '酒店·简约客房（浅灰蓝）', scene: 'hotel' },
  // 办公室会议门牌
  { id: 'fixed-office', key: 'office', name: '办公室会议门牌（胡桃木）', scene: 'fixed' }
]

const BY_ID = {}
BG_LAYOUTS.forEach((l) => { BY_ID[l.id] = l })

export const BG_IDS = BG_LAYOUTS.map((l) => l.id)

export function isBgLayout(id) { return !!BY_ID[id] }

export function bgKeyOf(id) { return BY_ID[id] ? BY_ID[id].key : null }

// 版式自带背景：整幅 800×1280 背景图，不跟「背景设置」走（避免切布局时底色串味）
// 六套底图都是「留空版」：装饰只在四角/边角，中间大片干净区域留给文字，因此统一 zoom 1、不位移
const BACKGROUNDS = {
  red: { src: 'assets/dining/bg-red.jpg', shiftY: 0, zoom: 1, color: '#5c0a12' },
  cream: { src: 'assets/dining/bg-cream.jpg', shiftY: 0, zoom: 1, color: '#efe6d2' },
  ink: { src: 'assets/dining/bg-ink.jpg', shiftY: 0, zoom: 1, color: '#eef2f2' },
  jade: { src: 'assets/hotel/bg-jade.jpg', shiftY: 0, zoom: 1, color: '#0d2a22' },
  slate: { src: 'assets/hotel/bg-slate.jpg', shiftY: 0, zoom: 1, color: '#dfe6ee' },
  office: { src: 'assets/fixed/bg-wood.jpg', shiftY: 0, zoom: 1, color: '#2a1b12' }
}

// 取版式底图：config.posterBg[key] 可以覆盖默认底图（换图 / 缩放 / 位移 / 透明度），
// 没覆盖时就是 BACKGROUNDS 里的默认留空底图
export function bgBackgroundOf(id, config) {
  const key = bgKeyOf(id)
  if (!key) return null
  const base = BACKGROUNDS[key]
  const ov = config && config.posterBg && config.posterBg[key]
  return ov ? Object.assign({}, base, ov) : base
}

// 写入当前版式的底图覆盖（patch 里只放要改的字段）
export function setBgOverride(config, layoutId, patch) {
  const key = bgKeyOf(layoutId)
  if (!key) return null
  if (!config.posterBg || typeof config.posterBg !== 'object') config.posterBg = {}
  const cur = config.posterBg[key] || {}
  config.posterBg[key] = Object.assign({}, cur, patch)
  return config.posterBg[key]
}

// 恢复版式默认底图
export function clearBgOverride(config, layoutId) {
  const key = bgKeyOf(layoutId)
  if (!key || !config.posterBg) return
  delete config.posterBg[key]
}

// 每个版式各存一份元素，切换布局互不覆盖。
// 存储：config.posterPages = { red:[], cream:[], ..., jade:[], slate:[], office:[] }
// 旧数据存在 config.diningPages（餐饮三套），首次访问时自动迁移过来，用户改过的内容不会丢。
function pageStore(config) {
  if (!config.posterPages || typeof config.posterPages !== 'object' || Array.isArray(config.posterPages)) {
    config.posterPages = Object.assign({}, config.diningPages || {})
    delete config.diningPages
  }
  return config.posterPages
}

export function bgPageOf(config) {
  const key = bgKeyOf(config && config.layout)
  if (!key) return null
  const store = pageStore(config)
  if (!Array.isArray(store[key])) store[key] = []
  return store[key]
}

// 指定布局的元素数组（用于铺模板 / 缩略图，不需要切换当前布局）
export function bgPageFor(config, layoutId) {
  const key = bgKeyOf(layoutId)
  if (!key) return null
  const store = pageStore(config)
  if (!Array.isArray(store[key])) store[key] = []
  return store[key]
}

/* ---------- 元素构造 ---------- */
function T(id, text, x, y, w, size, color, extra) {
  return Object.assign({
    id, type: 'text', text, x, y, w, size,
    weight: 400, color, align: 'left',
    family: 'SimSun', lineHeight: 1.25, charSpacing: 0, opacity: 1
  }, extra || {})
}

function R(id, x, y, w, h, fill, extra) {
  return Object.assign({
    id, type: 'rect', x, y, w, h, fill, radius: 0, opacity: 1
  }, extra || {})
}

/* ---------- 餐饮包厢 ---------- */
function redPage() {
  return [
    T('dr-kicker', '喜宴迎宾', 0, 106, 470, 38, '#e8c37a', { name: '顶部迎宾小字', align: 'center', charSpacing: 8, weight: 500 }),
    T('dr-name', '锦绣厅', 0, 163, 470, 104, '#f6e0ab', { name: '包厢名', align: 'center', charSpacing: 4, weight: 600 }),
    R('dr-line1', 110, 330, 250, 2, '#c9a44f', { name: '标题下分隔线', opacity: 0.9 }),
    T('dr-topic', '新婚答谢宴', 0, 380, 540, 66, '#fff6e8', { name: '宴席主题', align: 'center', charSpacing: 3, weight: 600 }),
    T('dr-lbl-time', '预约时间', 70, 512, 280, 30, '#dcb76c', { name: '预约时间标签', align: 'center', charSpacing: 2 }),
    T('dr-lbl-ppl', '预约人数', 450, 512, 280, 30, '#dcb76c', { name: '预约人数标签', align: 'center', charSpacing: 2 }),
    T('dr-val-time', '18:30 - 21:00', 70, 558, 280, 42, '#fff6e8', { name: '预约时间', align: 'center', weight: 600, family: 'SimHei' }),
    T('dr-val-ppl', '20 人', 450, 558, 280, 42, '#fff6e8', { name: '预约人数', align: 'center', weight: 600 }),
    R('dr-line2', 110, 696, 580, 1, 'rgba(201,163,88,0.55)', { name: '信息下分隔线' }),
    R('dr-pill', 545, 833, 210, 78, 'rgba(255,235,200,0.06)', { name: '状态胶囊', radius: 39, stroke: '#c9a44f', strokeWidth: 2 }),
    T('dr-status', '已预约', 545, 852, 210, 32, '#f2d79b', { name: '预约状态', align: 'center', weight: 600 })
  ]
}

function creamPage() {
  return [
    T('dc-kicker', '包厢预约', 0, 115, 800, 32, '#6f5947', { name: '顶部小字', align: 'center', charSpacing: 10, weight: 500 }),
    T('dc-name', '和悦厅', 0, 155, 800, 104, '#3c2c20', { name: '包厢名', align: 'center', charSpacing: 8, weight: 600 }),
    R('dc-pill', 305, 301, 190, 62, 'rgba(255,252,244,0.9)', { name: '状态胶囊', radius: 31, stroke: '#cbb693', strokeWidth: 1 }),
    T('dc-status', '已预约', 305, 316, 190, 26, '#8a7154', { name: '预约状态', align: 'center' }),
    R('dc-card', 64, 380, 672, 280, '#fffdf7', { name: '信息卡片', radius: 26, stroke: 'rgba(200,182,152,0.55)', strokeWidth: 1 }),
    T('dc-topic', '周末团圆饭', 64, 415, 672, 60, '#33251a', { name: '宴席主题', align: 'center', charSpacing: 4, weight: 600 }),
    R('dc-line', 104, 536, 592, 1, '#e6dbc4', { name: '卡片分隔线' }),
    R('dc-vline', 400, 554, 1, 92, '#e6dbc4', { name: '卡片竖分隔线' }),
    T('dc-lbl-time', '预约时间', 104, 568, 250, 26, '#806a53', { name: '预约时间标签', align: 'center' }),
    T('dc-lbl-ppl', '预约人数', 446, 568, 250, 26, '#806a53', { name: '预约人数标签', align: 'center' }),
    T('dc-val-time', '12:00 - 14:00', 104, 606, 250, 38, '#3c2c20', { name: '预约时间', align: 'center', weight: 600, family: 'SimHei' }),
    T('dc-val-ppl', '10 人', 446, 606, 250, 38, '#3c2c20', { name: '预约人数', align: 'center', weight: 600 })
  ]
}

function inkPage() {
  return [
    R('di-dash', 60, 120, 36, 2, '#3c5866', { name: '顶部短横线' }),
    T('di-kicker', '包厢预约', 108, 100, 380, 28, '#3c5866', { name: '顶部小字', charSpacing: 10 }),
    T('di-name', '云水轩', 60, 142, 500, 104, '#17333f', { name: '包厢名', charSpacing: 6, weight: 600 }),
    R('di-pill', 60, 286, 190, 62, 'rgba(226,240,231,0.92)', { name: '状态胶囊', radius: 31, stroke: '#8fb3a4', strokeWidth: 1.5 }),
    T('di-status', '已预约', 60, 301, 190, 26, '#4a6b5c', { name: '预约状态', align: 'center' }),
    R('di-line', 60, 374, 680, 1, '#9fb6bd', { name: '标题分隔线' }),
    T('di-topic', '茶叙雅聚', 60, 409, 500, 62, '#17333f', { name: '宴席主题', charSpacing: 6, weight: 600 }),
    T('di-lbl-time', '预约时间', 60, 545, 200, 27, '#3c5866', { name: '预约时间标签' }),
    T('di-val-time', '15:00 - 17:00', 340, 542, 400, 36, '#17333f', { name: '预约时间', align: 'right', weight: 600, family: 'SimHei' }),
    R('di-line2', 60, 588, 680, 1, 'rgba(159,182,189,0.7)', { name: '信息上分隔线' }),
    T('di-lbl-ppl', '预约人数', 60, 610, 200, 27, '#3c5866', { name: '预约人数标签' }),
    T('di-val-ppl', '8 人', 340, 605, 400, 36, '#17333f', { name: '预约人数', align: 'right', weight: 600 }),
    R('di-line3', 60, 662, 680, 1, 'rgba(159,182,189,0.7)', { name: '底部分隔线' })
  ]
}

/* ---------- 酒店客房 ---------- */
// 墨绿金：背景右下有金兰花、四角细金框，文字集中在上半与左侧，避开 mid-lower 的花
function jadePage() {
  // 底图左上角有一枝金兰花（约占到 y 200），文字整体从花枝下方开始
  return [
    T('hj-kicker', '客 房', 64, 222, 320, 30, '#d6b577', { name: '顶部小字', charSpacing: 14 }),
    T('hj-name', '8808', 60, 260, 520, 116, '#f7ecd0', { name: '房号', weight: 600, family: 'SimHei', charSpacing: 6 }),
    R('hj-pill', 60, 410, 200, 64, 'rgba(255,240,215,0.10)', { name: '状态胶囊', radius: 32, stroke: '#d0ab6a', strokeWidth: 1.5 }),
    T('hj-status', '入住中', 60, 425, 200, 28, '#f9eed2', { name: '房间状态', align: 'center', weight: 500 }),
    R('hj-line', 60, 506, 300, 2, '#c8a464', { name: '标题分隔线', opacity: 0.9 }),
    T('hj-topic', '行政大床房', 60, 538, 560, 46, '#f7ecd0', { name: '房型', weight: 500, charSpacing: 4 }),
    T('hj-lbl-wifi', 'WiFi', 60, 660, 150, 26, '#b6c4ae', { name: 'WiFi 标签', charSpacing: 2 }),
    T('hj-val-wifi', 'Room-8808', 200, 650, 240, 32, '#f6e9cc', { name: 'WiFi 名称', align: 'right', weight: 500, family: 'SimHei' }),
    R('hj-line2', 60, 706, 380, 1, 'rgba(208,171,106,0.35)', { name: '分隔线一' }),
    T('hj-lbl-out', '退房时间', 60, 730, 150, 26, '#b6c4ae', { name: '退房时间标签', charSpacing: 2 }),
    T('hj-val-out', '12:00 前', 200, 720, 240, 32, '#f6e9cc', { name: '退房时间', align: 'right', weight: 500, family: 'SimHei' }),
    R('hj-line3', 60, 776, 380, 1, 'rgba(208,171,106,0.35)', { name: '分隔线二' }),
    T('hj-lbl-tel', '前台分机', 60, 800, 150, 26, '#b6c4ae', { name: '前台分机标签', charSpacing: 2 }),
    T('hj-val-tel', '8888', 200, 790, 240, 32, '#f6e9cc', { name: '前台分机', align: 'right', weight: 500, family: 'SimHei' }),
    R('hj-line4', 60, 846, 380, 1, 'rgba(208,171,106,0.35)', { name: '分隔线三' })
  ]
}

// 浅灰蓝极简：背景中下部有日轮与水面，文字全部放在上半，底部留白给画面
function slatePage() {
  return [
    T('hs-kicker', '客 房', 0, 128, 800, 28, '#7f8fa3', { name: '顶部小字', align: 'center', charSpacing: 14 }),
    T('hs-name', '1206', 0, 166, 800, 120, '#33465c', { name: '房号', align: 'center', weight: 600, family: 'SimHei', charSpacing: 8 }),
    R('hs-pill', 305, 330, 190, 60, 'rgba(255,255,255,0.62)', { name: '状态胶囊', radius: 30, stroke: '#b9c6d6', strokeWidth: 1 }),
    T('hs-status', '入住中', 305, 344, 190, 25, '#6b7c90', { name: '房间状态', align: 'center' }),
    R('hs-line', 250, 420, 300, 1, '#c2cedb', { name: '标题分隔线' }),
    T('hs-topic', '标准双床房', 0, 448, 800, 44, '#3f5266', { name: '房型', align: 'center', weight: 500, charSpacing: 4 }),
    T('hs-lbl-wifi', 'WiFi', 180, 528, 150, 24, '#64798f', { name: 'WiFi 标签', charSpacing: 2 }),
    T('hs-val-wifi', 'Free-Room1206', 350, 518, 270, 30, '#1f3549', { name: 'WiFi 名称', align: 'right', weight: 600, family: 'SimHei' }),
    R('hs-line2', 180, 580, 440, 1, 'rgba(120,140,164,0.45)', { name: '分隔线一' }),
    T('hs-lbl-out', '退房时间', 180, 598, 150, 24, '#64798f', { name: '退房时间标签', charSpacing: 2 }),
    T('hs-val-out', '12:00 前', 350, 588, 270, 30, '#1f3549', { name: '退房时间', align: 'right', weight: 600, family: 'SimHei' }),
    R('hs-line3', 180, 650, 440, 1, 'rgba(120,140,164,0.45)', { name: '分隔线二' }),
    T('hs-lbl-tel', '前台分机', 180, 668, 150, 24, '#64798f', { name: '前台分机标签', charSpacing: 2 }),
    T('hs-val-tel', '8000', 350, 658, 270, 30, '#1f3549', { name: '前台分机', align: 'right', weight: 600, family: 'SimHei' }),
    R('hs-line4', 180, 720, 440, 1, 'rgba(120,140,164,0.45)', { name: '分隔线三' })
  ]
}

/* ---------- 固定门牌（部门科室） ---------- */
// 胡桃木：背景底部有金色曲线与空铭牌，文字压在上半与左中部
function officePage() {
  return [
    T('fo-kicker', '办 公 室', 64, 110, 420, 30, '#f2d9ab', { name: '顶部小字', charSpacing: 14 }),
    T('fo-name', '行政部', 60, 152, 600, 112, '#fff7ea', { name: '部门名称', weight: 600, charSpacing: 6 }),
    R('fo-line', 64, 312, 320, 2, '#dfb873', { name: '标题分隔线', opacity: 0.9 }),
    T('fo-topic', '综合行政 · 人事档案', 64, 344, 620, 32, '#ecd6b0', { name: '职能说明', charSpacing: 2 }),
    T('fo-lbl-room', '房间号', 64, 468, 180, 26, '#e2cba4', { name: '房间号标签', charSpacing: 2 }),
    T('fo-val-room', 'A-305', 360, 458, 380, 36, '#fff7ea', { name: '房间号', align: 'right', weight: 600, family: 'SimHei', charSpacing: 4 }),
    R('fo-line2', 64, 516, 680, 1, 'rgba(255,225,180,0.45)', { name: '分隔线一' }),
    T('fo-lbl-owner', '负责人', 64, 540, 180, 26, '#e2cba4', { name: '负责人标签', charSpacing: 2 }),
    T('fo-val-owner', '李明', 360, 530, 380, 36, '#fff7ea', { name: '负责人', align: 'right', weight: 500 }),
    R('fo-line3', 64, 588, 680, 1, 'rgba(255,225,180,0.45)', { name: '分隔线二' }),
    T('fo-lbl-tel', '分 机', 64, 612, 180, 26, '#e2cba4', { name: '分机标签', charSpacing: 2 }),
    T('fo-val-tel', '8305', 360, 602, 380, 36, '#fff7ea', { name: '分机', align: 'right', weight: 600, family: 'SimHei', charSpacing: 4 }),
    R('fo-line4', 64, 660, 680, 1, 'rgba(255,225,180,0.45)', { name: '分隔线三' }),
    R('fo-pill', 64, 726, 190, 64, 'rgba(255,240,215,0.10)', { name: '状态胶囊', radius: 32, stroke: '#dfb873', strokeWidth: 1.5 }),
    T('fo-status', '在岗', 64, 741, 190, 28, '#f5e3bd', { name: '在岗状态', align: 'center' })
  ]
}

const BUILDERS = { red: redPage, cream: creamPage, ink: inkPage, jade: jadePage, slate: slatePage, office: officePage }

// 版式初始元素（深拷贝，避免多次进入时共用同一批对象）
export function bgTemplate(id) {
  const key = bgKeyOf(id)
  const fn = key ? BUILDERS[key] : null
  return fn ? fn().map((e) => Object.assign({}, e)) : []
}
