import { FONT_OPTIONS } from './fonts.js?v=20261127h'
import { LAYOUT_OPTIONS, layoutsFor } from './render-tree.js?v=20261220a'
import { THEMES, resolveTheme } from './themes.js?v=20261127h'
import { HARDWARE_ICONS, hardwareIconSvg } from './hardware-icons.js?v=20261127h'
import { openIconLibrary } from './icon-library.js?v=20261127h'
import { DEFAULT_CONFIG, SCENES, MODES, STATUS_SEMANTICS, defaultOffsets } from './state.js?v=20261220a'
import { createFabricEditor, renderLayoutThumb, texturePreviewDataUrl } from './fabric-editor.js?v=20261218b'
import { getBackgrounds, getBackgroundsFor, findBackgroundByFile, addCustomBackground, removeBackground, processBackgroundImage } from './backgrounds.js?v=20261220a'
import { setupImageTool } from './image-tool.js?v=20261221b'
import { setupWatermarkTool } from './watermark-tool.js?v=20261127h'
import { setupVideoTool } from './video-tool.js?v=20261221g'
import { setupComputerCleaner } from './computer-cleaner.js?v=20261127h'
import { buildChildList, buildTemplatePayload, pushOfficialTemplate, exportTemplateImages, uploadImage } from './esl-template.js?v=20261127h'
import { generateImage, waitMs } from './pollinations.js?v=20261127h'
import { escapeHtml as escHtml, normalizeHex as toHex, readFileAsDataURL as readAsDataURL, downloadDataUrl } from './utils.js?v=20261127h'
import { canvasSizeOf, isLandscapeLayout, BLANK_LAYOUTS, bgFor, sceneOfLayout, LAYOUT_SCENE } from './el.js?v=20261220a'
import { isBgLayout, bgKeyOf, bgTemplate, bgPageOf, bgPageFor, bgBackgroundOf, setBgOverride, clearBgOverride } from './poster-layouts.js?v=20261220a'
import { ORNAMENTS, ornamentSvg, ornamentName } from './ornaments.js?v=20261127h'
import { DEFAULT_TYPOGRAPHY } from './typography.js?v=20261127h'

// 深拷贝默认配置作为运行时状态
const config = structuredClone(DEFAULT_CONFIG)
if (typeof window !== 'undefined') window.__cfg = config // 便于在控制台核对当前配置
let currentMode = 'local'
let currentScene = 'esports'
// 背景设置按场景分开存：这里永远返回「当前场景」那一份，换图/改色只影响本场景
function curBg() {
  return bgFor(config, currentScene)
}
let renderTimer = null
let previewZoom = 45

// 图标素材库的目标行：先在右侧画布点选某行的图标，再点左侧图标就替换该行
let activeRowIndex = 0
function setActiveRowIndex(idx) {
  const n = (config.items || []).length
  activeRowIndex = Math.max(0, Math.min(Number(idx) || 0, Math.max(0, n - 1)))
  const el = document.getElementById('iconTargetRow')
  if (el) el.textContent = '第 ' + (activeRowIndex + 1) + ' 行'
}

const $ = (sel) => document.querySelector(sel)
const previewHost = $('#previewHost')
const stageEl = $('#stage')
const logEl = $('#log')

// Fabric 预览编辑器：渲染 + 画布内编辑 + 导出
const fabricEditor = createFabricEditor({
  hostEl: previewHost,
  stageEl,
  onCommit: ({ rerender }) => {
    syncAllControls()
    if (rerender) scheduleRender()
  },
  onEditText: (meta) => {
    // 画布里就地改完文字：左侧列表名称与属性面板标题同步刷新
    if (blankLayoutNow() && meta && meta.scope === 'free') renderFreeformPanel()
  },
  onMediaSelect: () => focusMediaPanel(),
  onIconSelect: (idx) => setActiveRowIndex(idx),
  // 空白布局：画布选中/取消选中自由元素，同步左侧「自由编辑」面板
  onFreeSelect: (id) => {
    const changed = (id || null) !== freeSelId
    freeSelId = id || null
    if (!blankLayoutNow()) return
    if (changed) { renderFreeList(); renderFreeInspector() }
  },
  // 空白画布上双击空白处：就地加一个文本框
  onFreeAdd: (at) => { if (blankLayoutNow()) addFreeTextAt(at) }
})

// 画布上点到媒体区时：切到「布局模板」面板并高亮「媒体区尺寸与位置」
function focusMediaPanel() {
  const panel = document.getElementById('panel-local')
  const ws = document.querySelector('.workspace')
  if (ws && ws.classList.contains('tool-view')) switchView('template')
  if (panel && typeof panel._activateTab === 'function' && panel._cards) {
    const idx = panel._cards.findIndex((c) => c.querySelector('#mediaCardControls'))
    if (idx >= 0) panel._activateTab(idx)
  }
  const target = document.getElementById('mediaCardControls')
  if (!target || target.hidden) return
  target.classList.remove('flash-focus')
  void target.offsetWidth
  target.classList.add('flash-focus')
  const scroller = target.closest('.panel-scroll')
  if (scroller) scroller.scrollTo({ top: Math.max(0, target.offsetTop - 12), behavior: 'smooth' })
}

function log(msg) {
  const time = new Date().toLocaleTimeString('zh-CN', { hour12: false })
  logEl.textContent = `[${time}] ${msg}`
  // 同步写一条操作日志：模块按当前页面归类，便于「操作日志」页筛选
  try {
    if (window.DP && typeof window.DP.OpLog === 'object') {
      window.DP.OpLog.add({ module: PAGE_TITLE[currentPage] || '模板制作', action: String(msg).slice(0, 60), result: '成功' })
    }
  } catch (e) { /* 日志失败不影响主流程 */ }
}

/* ============ 顶部：场景 / 模式 ============ */
/* 场景说明：布局区与素材页各一行，说明当前场景只显示本场景的版式与素材 */
const SCENE_LAYOUT_NOTE = {
  esports: '网吧 / 电竞专用版式',
  dining: '餐饮包厢专用版式',
  hotel: '酒店客房专用版式',
  fixed: '办公室会议门牌专用版式',
  free: '空白画布 · 自由添加文字 / 图标 / 图片 / 矩形'
}

function ensureSceneHint(anchor, id) {
  let h = document.getElementById(id)
  if (!h && anchor && anchor.parentNode) {
    h = document.createElement('p')
    h.id = id
    h.className = 'hint scene-hint'
    anchor.parentNode.insertBefore(h, anchor.nextSibling)
  }
  return h
}

// 当前是不是「整幅底图版式」：底图随版式固定，背景设置不起作用。
// 注意按布局判断而不是按场景——餐饮/酒店/固定门牌场景里也能选「空白」画布，那时背景设置要正常可用
function isBgScene() {
  return isBgLayout(config.layout)
}

function syncSceneHints() {
  const scene = SCENES.find((s) => s.id === currentScene)
  const name = scene ? scene.name : currentScene
  const n = layoutsFor(currentScene, 'portrait').length
  const lh = ensureSceneHint(document.querySelector('.layout-head'), 'layoutSceneHint')
  if (lh) lh.textContent = `当前场景「${name}」：${n} 套版式 · ${SCENE_LAYOUT_NOTE[currentScene] || ''}`
  const sh = ensureSceneHint(document.getElementById('libTabs'), 'libSceneHint')
  if (sh) {
    const panes = LIB_PANES.filter((p) => p.scenes.includes(currentScene)).map((p) => p.name)
    sh.textContent = `素材按场景分类：当前「${name}」只显示「${panes.join('」「')}」`
  }
  // 背景图片 pane 的说明随场景走：整幅底图版式（餐饮/酒店/固定门牌）底图固定，选图不会改画布
  const bgHint = document.querySelector('#libPaneBg .hint')
  if (bgHint) {
    bgHint.textContent = isBgScene()
      ? `「${name}」的整幅版式底图（无文字），800×1280。版式底图随版式固定、不从这里替换，这里用于查看和管理；上传的图只进本场景素材库。`
      : '纯背景图（无文字），800×1280。可上传本地图片或删除素材；点击「用作门牌背景」应用到门牌。'
  }
}

function renderTabs(containerId, list, current, onPick) {
  const el = document.getElementById(containerId)
  if (!el) return
  el.innerHTML = ''
  list.forEach((item) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = item.name
    if (item.id === current) btn.classList.add('on')
    btn.addEventListener('click', () => onPick(item.id))
    el.appendChild(btn)
  })
}

// 各场景的默认布局：进入场景时若当前布局不属于该场景，就切到这里
const SCENE_DEFAULT_LAYOUT = { esports: 'media-card', dining: 'dining-red', hotel: 'hotel-jade', fixed: 'fixed-office', free: 'blank' }
// 每个场景各自记住最近用过的布局，来回切场景时回到自己那张
const sceneLastLayout = Object.assign({}, SCENE_DEFAULT_LAYOUT)

function pickScene(id) {
  currentScene = id
  config.scene = id
  renderTabs('sceneTabs', SCENES, currentScene, pickScene)
  const scene = SCENES.find((s) => s.id === id)
  // 布局按场景隔离：当前布局不属于新场景（含四场景共用的空白画布）就切回本场景自己的版式
  const portraitList = layoutsFor(id, 'portrait')
  // 自由编辑场景横竖屏都是空白画布，上次用的方向也一起记住
  const wantList = id === 'free' ? portraitList.concat(layoutsFor(id, 'landscape')) : portraitList
  if (LAYOUT_SCENE[config.layout] !== id) {
    const want = sceneLastLayout[id]
    const target = wantList.some((l) => l.id === want) ? want : (portraitList[0] ? portraitList[0].id : null)
    if (target && target !== config.layout) applyLayout(target)
  }
  // 布局卡、素材页、场景说明都跟着场景重建
  renderLayoutInline()
  setupLibTabs()
  renderDecoButtons()
  renderBgLibrary()
  syncSceneHints()
  renderFreeformPanel()
  // 背景设置是本场景独立的：面板控件、纹理高亮都要跟着换
  applyBgEnabledUI()
  renderTextureLib()
  enterEditor(false)
  // 布局没变时 enterEditor 不会重画，这里补一次，保证画布换成新场景的背景
  scheduleRender()
  log(`已切换场景：${scene ? scene.name : id}`)
}

/* 场景入口页：点击场景只显示「布局 / 直接制作」，选了才进编辑器 */
function showSceneEntry(name) {
  const entry = $('#sceneEntry')
  if (!entry) return
  entry.hidden = false
  $('#sceneEntryTitle').textContent = name || ''
  document.querySelector('.workspace').hidden = true
  const modeTabs = $('#modeTabs')
  if (modeTabs) modeTabs.style.display = 'none'
}

function enterEditor(openLayout) {
  const entry = $('#sceneEntry')
  if (entry) entry.hidden = true
  document.querySelector('.workspace').hidden = false
  const modeTabs = $('#modeTabs')
  if (modeTabs) modeTabs.style.display = ''
  switchView('template')
  if (openLayout) openLayoutModal()
}

document.querySelectorAll('#sceneEntry .entry-card').forEach((card) => {
  card.addEventListener('click', () => {
    const kind = card.dataset.entry
    enterEditor(kind === 'layout')
    log(kind === 'layout' ? '进入编辑器：先选择布局' : '进入编辑器：直接制作')
  })
})

function pickMode(id) {
  currentMode = id
  const panel = document.getElementById('panel-' + id)
  if (panel) {
    document.querySelectorAll('.config-panel').forEach((p) => p.classList.add('hidden'))
    panel.classList.remove('hidden')
  }
  const mode = MODES.find((m) => m.id === id)
  if (mode) {
    const tag = document.getElementById('modeTag')
    if (tag) tag.textContent = `当前模式：${mode.name}`
    const sm = document.getElementById('statusMode')
    if (sm) sm.textContent = mode.name
  }
  if (id === 'local') scheduleRender()
}

/* ============ 主题 ============ */
function renderThemeSelect() {
  const sel = $('#themeSelect')
  sel.innerHTML = ''
  THEMES.forEach((t) => {
    const opt = document.createElement('option')
    opt.value = t.id
    opt.textContent = t.name
    sel.appendChild(opt)
  })
  sel.value = config.themeId
  sel.addEventListener('change', () => {
    config.themeId = sel.value
    scheduleRender()
    refreshLayoutThumbs()
    updateThemeItems()
  })
  updateThemeItems()
}

// 主题/背景变化后，布局缩略图需要跟着重绘（避免缩略图停留在旧配色）
let thumbRefreshTimer = null
function refreshLayoutThumbs() {
  if (thumbRefreshTimer) clearTimeout(thumbRefreshTimer)
  thumbRefreshTimer = setTimeout(() => { renderLayoutInline() }, 220)
}

/* ============ 布局模板与媒体 ============ */
// 三种布局的媒体区默认尺寸不同：切换时把超出范围的尺寸收回到该布局画得上限
function normalizeMediaSize(layout, prevLayout) {
  if (!config.media) config.media = { type: null, src: null, cover: null }
  const m = config.media
  if (layout === 'tech-card') {
    const defW = 800 - 40 * 2 - 14 * 2 // 卡片内可用宽度 692
    if (isLandscapeLayout(prevLayout)) { m.width = defW; m.height = 432 }
    if (!m.width || m.width > defW) m.width = defW
    if (!m.height || m.height > 560) m.height = 432
    m.x = 0
    m.y = 0
  } else if (layout === 'landscape') {
    // 横屏布局：左侧媒体区默认 596×696，贴左边距；从竖屏带过来的满宽值收回到画布内
    if (!isLandscapeLayout(prevLayout)) {
      m.width = 596
      m.height = 696
      m.x = 0
      m.y = 0
    } else {
      if (!m.width || m.width < 100 || m.width > 1040) m.width = 596
      if (!m.height || m.height < 80 || m.height > 696) m.height = 696
      m.x = Math.min(300, Math.max(-300, Number(m.x) || 0))
      m.y = Math.min(300, Math.max(0, Number(m.y) || 0))
    }
  } else if (layout === 'media-card') {
    // 切到「上媒体下配置」时媒体区默认满宽 800×438；从横屏（596×696）回来必须把高度也收回默认值，
    // 否则竖屏画布里会留一块按横屏尺寸拉高的媒体，看起来像还没切回来
    if (isLandscapeLayout(prevLayout)) {
      m.width = 800
      m.height = 438
    } else if (prevLayout !== 'media-card') {
      m.width = 800
      if (!m.height || m.height < 80) m.height = 438
    } else {
      if (!m.width || m.width < 100) m.width = 800
      if (!m.height || m.height < 80) m.height = 438
    }
    m.x = 0
    m.y = 0
  } else if (layout === 'blank') {
    // 空白布局不画媒体，但把媒体参数收回竖屏常规值，避免把横屏尺寸带回普通布局
    m.width = 800
    m.height = 438
    m.x = 0
    m.y = 0
  } else if (layout === 'blank-landscape') {
    m.width = 596
    m.height = 696
    m.x = 0
    m.y = 0
  }
  // 滑杆量程随布局切换：横屏允许更宽/更矮的媒体区
  const wInput = document.querySelector('input[data-media="width"]')
  if (wInput) wInput.max = layout === 'tech-card' ? 692 : isLandscapeLayout(layout) ? 1040 : 800
  const hInput = document.querySelector('input[data-media="height"]')
  if (hInput) hInput.max = isLandscapeLayout(layout) ? 696 : 900
}

// 最近一次竖屏 / 横屏布局：方向下拉来回切时各自恢复到上次用的那张（含空白布局）
let lastPortraitLayout = isLandscapeLayout(config.layout) ? 'media-card' : config.layout
let lastLandscapeLayout = isLandscapeLayout(config.layout) ? config.layout : 'landscape'

// 画布方向下拉与当前布局保持一致（画布尺寸、下拉、布局卡预览三者始终同源）
function syncOrientSelect() {
  const sel = document.getElementById('orientSelect')
  const isLandscape = isLandscapeLayout(config.layout)
  if (sel) {
    // 场景没有横屏版式（餐饮包厢）时，横屏选项直接禁用，避免切出一个空画布方向
    const landOpt = sel.querySelector('option[value="landscape"]')
    const hasLandscape = layoutsFor(currentScene, 'landscape').length > 0
    if (landOpt) landOpt.disabled = !hasLandscape
    sel.title = hasLandscape ? '画布方向' : '当前场景只有竖屏版式'
    sel.value = isLandscape ? 'landscape' : 'portrait'
  }
  const grid = document.getElementById('layoutInlineGrid')
  if (grid) grid.classList.toggle('is-landscape', isLandscape)
  const freeOrient = document.getElementById('freeOrientSelect')
  if (freeOrient) freeOrient.value = isLandscape ? 'landscape' : 'portrait'
}

// 「选择布局」右侧的方向下拉：默认竖屏，选横屏即切到 1280×800，选竖屏回到上次竖屏布局。
// 用 document 级事件委托，避免面板重绘/初始化顺序问题让下拉「看起来能选、其实没人接」。
function setupOrientSelect() {
  if (document.body.dataset.orientBound === '1') return
  document.body.dataset.orientBound = '1'
  document.addEventListener('change', (e) => {
    const sel = e.target
    if (!sel) return
    if (sel.id === 'freeOrientSelect') {
      // 自由编辑场景的画布方向：竖屏空白 / 横屏空白互相切
      const target = sel.value === 'landscape' ? 'blank-landscape' : 'blank'
      if (target !== config.layout) {
        applyLayout(target)
        log('已切换画布方向：' + (sel.value === 'landscape' ? '横屏 1280×800' : '竖屏 800×1280'))
      }
      syncOrientSelect()
      return
    }
    if (sel.id !== 'orientSelect') return
    const v = sel.value
    if (v === 'landscape') {
      if (isLandscapeLayout(config.layout)) { syncOrientSelect(); return }
      const target = lastLandscapeLayout || 'landscape'
      applyLayout(target)
      const opt = LAYOUT_OPTIONS.find((l) => l.id === target)
      log('已切换到横屏布局：' + (opt ? opt.name : target))
    } else {
      if (!isLandscapeLayout(config.layout)) { syncOrientSelect(); return }
      const back = lastPortraitLayout || 'media-card'
      applyLayout(back)
      const opt = LAYOUT_OPTIONS.find((l) => l.id === back)
      log('已切换回竖屏布局：' + (opt ? opt.name : back))
    }
  })
  // 刷新/回退时浏览器可能恢复表单控件状态，加载后重新对齐一次，杜绝「下拉横屏、画布竖屏」
  const resync = () => syncOrientSelect()
  window.addEventListener('pageshow', () => setTimeout(resync, 0))
  window.addEventListener('load', () => setTimeout(resync, 0))
}

function applyLayout(id) {
  const prevLayout = config.layout
  config.layout = id
  sceneLastLayout[currentScene] = id
  // 整幅底图版式：第一次进入时铺好版式元素；之后保留用户改过的内容
  if (isBgLayout(id)) {
    const page = bgPageFor(config, id)
    if (page && !page.length) page.push(...bgTemplate(id))
  }
  // 按方向分别记住最近一次布局：从横屏切回时回到竖屏上次那张，横屏同理
  if (isLandscapeLayout(id)) lastLandscapeLayout = id
  else lastPortraitLayout = id
  $('#layoutSelect').value = id
  const opt = LAYOUT_OPTIONS.find((l) => l.id === id)
  $('#layoutCurrentName').textContent = opt ? opt.name : id
  const sl = document.getElementById('statusLayout')
  if (sl) sl.textContent = '布局：' + (opt ? opt.name : id)
  // 状态栏画布尺寸跟随布局（竖屏 800×1280 / 横屏 1280×800）
  const sz = canvasSizeOf(id)
  const sp = document.getElementById('statusPage')
  if (sp) sp.textContent = sz.w + ' × ' + sz.h
  normalizeMediaSize(id, prevLayout)
  syncMediaControls()
  syncOrientSelect()
  // 方向变了（竖屏↔横屏）：布局卡区要换成对应方向的预览卡
  if (isLandscapeLayout(prevLayout) !== isLandscapeLayout(id)) renderLayoutInline()
  // 卡片只列竖屏布局：横屏时全部取消高亮，竖屏时高亮当前那张
  document.querySelectorAll('.layout-inline-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.layout === id)
  })
  applyBgEnabledUI()
  applyMediaCardUI()
  renderBgLibrary()   // 素材页背景卡按钮文案随布局变：整幅版式「用作本版式底图」，其他「用作门牌背景」
  syncSceneHints()   // 提示文案跟布局走：整幅版式说「底图固定」，空白画布说「可从这里换底图」
  renderFreeformPanel()
  scheduleRender()
}

function renderLayoutSelect() {
  const sel = $('#layoutSelect')
  sel.innerHTML = ''
  LAYOUT_OPTIONS.forEach((l) => {
    const opt = document.createElement('option')
    opt.value = l.id
    opt.textContent = l.name
    sel.appendChild(opt)
  })
  sel.value = config.layout
  const cur = LAYOUT_OPTIONS.find((l) => l.id === config.layout)
  $('#layoutCurrentName').textContent = cur ? cur.name : config.layout
  sel.addEventListener('change', () => applyLayout(sel.value))
}

/* 布局模板卡片：内嵌缩略图，直接点选（不用弹窗） */
let layoutInlineSeq = 0

// 整幅底图版式还没进入过时，缩略图也要能看到版式：临时补一份模板数据，不写回 config
function thumbConfigFor(id) {
  if (!isBgLayout(id)) return config
  const key = bgKeyOf(id)
  const pages = config.posterPages || config.diningPages || {}
  const cur = pages[key]
  const list = Array.isArray(cur) && cur.length ? cur : bgTemplate(id)
  return Object.assign({}, config, {
    layout: id,
    posterPages: Object.assign({}, config.posterPages || {}, { [key]: list })
  })
}

function renderLayoutInline() {
  const grid = document.getElementById('layoutInlineGrid')
  if (!grid) return
  grid.innerHTML = ''
  const seq = ++layoutInlineSeq
  // 只出当前场景、当前方向的布局卡：网吧电竞看网吧布局，餐饮包厢只看三套餐饮版式
  const isLandscape = isLandscapeLayout(config.layout)
  const list = layoutsFor(currentScene, isLandscape ? 'landscape' : 'portrait')
  if (!list.length) {
    const empty = document.createElement('p')
    empty.className = 'hint layout-inline-empty'
    empty.textContent = isLandscape
      ? '当前场景没有横屏版式，把上方方向下拉切回「竖屏」即可。'
      : '当前场景还没有专属版式。'
    grid.appendChild(empty)
    return
  }
  // 自由编辑场景直接从空白画布开始：左侧只显示「自由编辑」卡片，不再画布局缩略图
  if (currentScene === 'free') return
  list.forEach((l) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.dataset.layout = l.id
    // 空白布局：里面已经有元素时，缩略图上的「空白画布」虚线提示就不再盖住内容
    // 餐饮版式自带元素，永远按「有内容」处理，也不显示空白虚线
    const isPlainBlank = l.id === 'blank' || l.id === 'blank-landscape'
    // 空白布局套了背景图时也算「有内容」，缩略图不能再盖「空白画布」虚线，否则和画布不一致
    const blankHasBg = isPlainBlank && !!bgFor(config, currentScene).enabled
    const hasFree = isBgLayout(l.id) || (isPlainBlank && (freeCountFor(l.id) > 0 || blankHasBg))
    btn.className = 'layout-inline-item' + (l.id === config.layout ? ' active' : '') +
      (isPlainBlank ? ' is-blank' : '') + (hasFree ? ' has-free' : '')
    btn.innerHTML =
      '<div class="layout-inline-thumb"><div class="layout-thumb-loading">渲染中…</div></div>' +
      '<span class="layout-inline-name">' + l.name + '</span>'
    btn.addEventListener('click', () => {
      if (l.id === config.layout) return
      applyLayout(l.id)
      grid.querySelectorAll('.layout-inline-item').forEach((b) => b.classList.toggle('active', b === btn))
      log('已切换布局：' + l.name)
    })
    grid.appendChild(btn)
  })
  // 缩略图逐张排队渲染：先让主画布渲染出来，再一张张补缩略图，不和首屏抢主线程/带宽
  const targets = list.map((l) => ({ l, btn: grid.querySelector('.layout-inline-item[data-layout="' + l.id + '"]') }))
  ;(async () => {
    await new Promise((r) => setTimeout(r, 90))
    for (const { l, btn } of targets) {
      if (seq !== layoutInlineSeq) return
      try {
        const url = await renderLayoutThumb(l.id, thumbConfigFor(l.id), l.orient === 'landscape' ? 560 : 200)
        if (seq !== layoutInlineSeq) return
        const wrap = btn && btn.querySelector('.layout-inline-thumb')
        if (wrap) wrap.innerHTML = '<img src="' + url + '" alt="' + l.name + '">'
      } catch (e) { /* 单张失败不影响其它 */ }
      await new Promise((r) => setTimeout(r, 24))
    }
  })()
}

/* ============ 空白布局：自由编辑（文字 / 图标 / 图片 / 矩形） ============ */
const FREE_TYPE_NAMES = { text: '文字', icon: '图标', image: '图片', rect: '矩形' }
let freeSelId = null
let freeThumbTimer = null

function blankLayoutNow() { return BLANK_LAYOUTS.includes(config.layout) }
function freeList() {
  // 整幅底图版式各存一份；竖屏空白与横屏空白各存一份，坐标互不串
  const page = bgPageOf(config)
  if (page) return page
  const key = isLandscapeLayout(config.layout) ? 'freeformLandscape' : 'freeform'
  if (!Array.isArray(config[key])) config[key] = []
  return config[key]
}
function freeCountFor(layoutId) {
  if (isBgLayout(layoutId)) {
    const p = bgPageFor(config, layoutId)
    return Array.isArray(p) ? p.length : 0
  }
  const key = isLandscapeLayout(layoutId) ? 'freeformLandscape' : 'freeform'
  return (config[key] || []).length
}
function freeById(id) { return freeList().find((e) => e.id === id) || null }
function newFreeId() { return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }

function freeLabel(el) {
  if (!el) return ''
  if (el.name) return el.name
  if (el.type === 'text') {
    const t = String(el.text == null ? '' : el.text).replace(/\s+/g, ' ').trim()
    return t ? (t.length > 14 ? t.slice(0, 14) + '…' : t) : '空文字'
  }
  if (el.type === 'icon') {
    const orn = ornamentName(el.iconId)
    if (orn) return orn + '纹样'
    const ic = HARDWARE_ICONS.find((h) => h.id === el.iconId)
    return ic ? ic.name : '图标'
  }
  if (el.type === 'image') return el.src ? '图片' : '未选图片'
  return '矩形'
}

// 新元素默认样式：白底上直接能看清楚，位置跟着当前画布方向走
function freeDefault(kind, at) {
  const sz = canvasSizeOf(config.layout)
  const id = newFreeId()
  const px = at && Number.isFinite(at.x) ? at.x : Math.round(sz.w / 2)
  const py = at && Number.isFinite(at.y) ? at.y : Math.round(sz.h / 2)
  if (kind === 'text') {
    const w = Math.min(560, sz.w - 80)
    // 就地新增时以点击点为中心放文本框（文本框有固定宽度，直接当左边缘会顶出画布）
    const x = at
      ? Math.max(24, Math.min(sz.w - w - 24, Math.round(px - w / 2)))
      : Math.round((sz.w - w) / 2)
    const y = at ? Math.max(24, Math.min(sz.h - 70, py)) : Math.round(sz.h * 0.26)
    return {
      id, type: 'text', text: '双击编辑文字', x, y, w,
      size: sz.w > 1000 ? 44 : 40, weight: 700, color: '#1c2b45',
      align: 'left', lineHeight: 1.3, charSpacing: 0, opacity: 1
    }
  }
  if (kind === 'icon') {
    const size = 96
    return {
      id, type: 'icon', iconId: 'cpu', iconVariant: 'line',
      x: Math.round(sz.w / 2 - size / 2), y: Math.round(sz.h * 0.3),
      size, fill: '#2b7de9', iconColor: '#ffffff', radius: 22, opacity: 1
    }
  }
  if (kind === 'rect') {
    const w = Math.min(480, Math.round(sz.w * 0.6))
    return {
      id, type: 'rect', x: Math.round((sz.w - w) / 2), y: Math.round(sz.h * 0.64),
      w, h: 160, fill: '#eef3fb', stroke: '#cfdcf0', strokeWidth: 1, radius: 16, opacity: 1
    }
  }
  return { id, type: 'image', src: null, x: 100, y: 100, w: 400, h: 300, opacity: 1 }
}

// 上传的图片压到最长边 1400，既不糊也不至于把内存撑爆（纯前端、不上传服务器）
function readFreeImage(file, maxSide = 1400, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onerror = () => reject(new Error('读取图片失败'))
    fr.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('图片解析失败'))
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
        const w = Math.round(img.width * scale)
        const h = Math.round(img.height * scale)
        const cv = document.createElement('canvas')
        cv.width = w
        cv.height = h
        cv.getContext('2d').drawImage(img, 0, 0, w, h)
        // 小 PNG 保留原格式（图标/Logo 不要变糊），其余转 JPEG 控制体积
        const keepPng = /image\/png/i.test(file.type) && scale === 1 && file.size < 1600 * 1024
        resolve({ url: cv.toDataURL(keepPng ? 'image/png' : 'image/jpeg', quality), w, h })
      }
      img.src = String(fr.result)
    }
    fr.readAsDataURL(file)
  })
}

function pushFreeElement(el) {
  freeList().push(el)
  freeSelId = el.id
  renderFreeformPanel()
  refreshFreeThumbs()
  scheduleRender()
  renderNow().then(() => fabricEditor.selectFree(el.id))
  log('已添加' + FREE_TYPE_NAMES[el.type] + '：' + freeLabel(el))
}

// 改一个字段就写回 config 并重绘；缩略图用防抖，不跟着每一次输入重画
function commitFree(el, patch) {
  if (!el) return
  Object.assign(el, patch)
  scheduleRender()
  refreshFreeThumbs()
}

function refreshFreeThumbs() {
  if (freeThumbTimer) clearTimeout(freeThumbTimer)
  freeThumbTimer = setTimeout(() => {
    freeThumbTimer = null
    if (blankLayoutNow()) renderLayoutInline()
  }, 450)
}

function renderFreeformPanel() {
  const panel = document.getElementById('freeformPanel')
  if (!panel) return
  const show = blankLayoutNow()
  const card = document.getElementById('freeformCard')
  if (card) card.hidden = !show
  panel.hidden = !show
  // 自由编辑场景：隐藏「布局模板」卡片，只留独立的自由编辑卡片和画布方向下拉
  const layoutCard = document.getElementById('layoutCard')
  if (layoutCard) layoutCard.hidden = currentScene === 'free'
  const orientWrap = document.getElementById('freeformOrientWrap')
  if (orientWrap) orientWrap.hidden = currentScene !== 'free'
  const freeOrient = document.getElementById('freeOrientSelect')
  if (freeOrient) freeOrient.value = isLandscapeLayout(config.layout) ? 'landscape' : 'portrait'
  document.body.classList.toggle('blank-layout', show)
  if (!show) { freeSelId = null; return }
  // 文案区分：自由编辑场景 / 整幅底图版式 / 普通空白画布
  const hint = document.getElementById('freeformHint')
  if (hint) {
    hint.textContent = currentScene === 'free'
      ? '当前是自由画布：点下面按钮加文字、图标、图片或矩形，画布上直接拖动位置、双击改字'
      : isBgLayout(config.layout)
        ? '版式里的文字和形状都能拖动、双击改字，也能继续加新元素'
        : '画布是空白的，文字、图标、图片、形状都能随手加'
  }
  if (freeSelId && !freeById(freeSelId)) freeSelId = null
  renderFreeList()
  renderFreeInspector()
}

function renderFreeList() {
  const list = document.getElementById('freeformList')
  const empty = document.getElementById('freeformEmpty')
  if (!list) return
  const items = freeList()
  if (empty) empty.hidden = items.length > 0
  list.innerHTML = ''
  items.forEach((el, i) => {
    const row = document.createElement('div')
    row.className = 'free-row' + (el.id === freeSelId ? ' active' : '')
    row.dataset.id = el.id
    row.innerHTML =
      '<button type="button" class="free-row-pick"><span class="free-badge ' + el.type + '">' +
      FREE_TYPE_NAMES[el.type] + '</span><span class="free-row-name"></span></button>' +
      '<button type="button" class="free-row-act" data-free-act="up" title="上移一层（盖住下面的）"' + (i === items.length - 1 ? ' disabled' : '') + '>↑</button>' +
      '<button type="button" class="free-row-act" data-free-act="down" title="下移一层"' + (i === 0 ? ' disabled' : '') + '>↓</button>' +
      '<button type="button" class="free-row-act del" data-free-act="del" title="删除这个元素">×</button>'
    row.querySelector('.free-row-name').textContent = freeLabel(el)
    row.querySelector('.free-row-pick').addEventListener('click', () => {
      freeSelId = el.id
      fabricEditor.selectFree(el.id)
      renderFreeList()
      renderFreeInspector()
    })
    row.querySelectorAll('[data-free-act]').forEach((btn) => {
      btn.addEventListener('click', () => freeRowAction(el.id, btn.dataset.freeAct))
    })
    list.appendChild(row)
  })
}

function freeRowAction(id, act) {
  const items = freeList()
  const i = items.findIndex((e) => e.id === id)
  if (i < 0) return
  if (act === 'del') {
    items.splice(i, 1)
    if (freeSelId === id) { freeSelId = null; fabricEditor.selectFree(null) }
    log('已删除元素：' + id)
  } else if (act === 'up' && i < items.length - 1) {
    ;[items[i], items[i + 1]] = [items[i + 1], items[i]]
  } else if (act === 'down' && i > 0) {
    ;[items[i], items[i - 1]] = [items[i - 1], items[i]]
  }
  renderFreeformPanel()
  refreshFreeThumbs()
  scheduleRender()
}

function freeInspRow(label, key, val, min, max, step) {
  return '<div class="range-row"><span>' + label + '</span>' +
    '<input type="range" data-fr-range="' + key + '" min="' + min + '" max="' + max + '" step="' + (step || 1) + '" value="' + val + '" />' +
    '<input type="number" class="num-input" data-fr-num="' + key + '" min="' + min + '" max="' + max + '" step="' + (step || 1) + '" value="' + val + '" />' +
    '</div>'
}

function freeInspColor(label, key, val) {
  return '<div class="free-color-row"><span>' + label + '</span>' +
    '<input type="color" data-fr-color="' + key + '" value="' + toHex(val || '#ffffff') + '" />' +
    '<span class="free-color-hex" data-fr-hex="' + key + '">' + (val || '#ffffff') + '</span></div>'
}

function freeWeightSelect(val) {
  const opts = [[300, '300 细'], [400, '400 常规'], [500, '500 中等'], [600, '600 半粗'], [700, '700 加粗'], [800, '800 特粗'], [900, '900 极粗']]
  const w = Number(val) || 400
  const nearest = opts.reduce((a, b) => (Math.abs(b[0] - w) < Math.abs(a[0] - w) ? b : a), opts[0])[0]
  return '<div class="range-row"><span>字重</span><select class="pick-select" data-fr-weight>' +
    opts.map(([v, n]) => '<option value="' + v + '"' + (v === nearest ? ' selected' : '') + '>' + n + '</option>').join('') +
    '</select></div>'
}

function renderFreeInspector() {
  const box = document.getElementById('freeformInspector')
  if (!box) return
  const el = freeById(freeSelId)
  if (!el) {
    // 完全没有元素时不显示空属性卡，避免首屏堆两个空状态
    if (freeList().length === 0) { box.innerHTML = ''; return }
    box.innerHTML = '<div class="free-insp"><div class="free-insp-head"><span class="free-insp-title">还没有选中元素</span></div>' +
      '<p class="hint" style="margin:0">点画布上的元素，或点上面列表里的一行，就能在这里调它的样式。</p></div>'
    return
  }
  const op = Math.round((Number.isFinite(Number(el.opacity)) ? Number(el.opacity) : 1) * 100)
  let body = ''
  if (el.type === 'text') {
    body += '<div class="free-insp-sec">内容</div>' +
      '<textarea class="free-textarea" data-fr-text placeholder="在这里输入文字…">' + escHtml(el.text || '') + '</textarea>' +
      freeInspRow('字号', 'size', el.size || 40, 8, 200) +
      freeWeightSelect(el.weight) +
      '<div class="range-row"><span>对齐</span><div class="free-seg" data-fr-align>' +
        ['left:左', 'center:中', 'right:右'].map((s) => {
          const [v, n] = s.split(':')
          return '<button type="button" class="free-seg-btn' + ((el.align || 'left') === v ? ' active' : '') + '" data-align="' + v + '">' + n + '</button>'
        }).join('') +
      '</div></div>' +
      '<div class="range-row"><span>字体</span><select class="pick-select" data-fr-family>' +
        FONT_OPTIONS.map((f) => '<option value="' + f.family + '"' + ((el.family || config.typography.fontFamily) === f.family ? ' selected' : '') + '>' + f.label + '</option>').join('') +
      '</select></div>' +
      freeInspRow('行距%', 'lineHeightPct', Math.round((el.lineHeight || 1.3) * 100), 80, 260) +
      freeInspRow('字距', 'charSpacing', el.charSpacing || 0, -50, 200) +
      freeInspColor('颜色', 'color', el.color || '#1c2b45')
  } else if (el.type === 'icon') {
    body += '<div class="free-insp-sec">图标</div>' +
      '<div class="range-row"><span>图形</span><button type="button" class="btn-ghost" data-fr-pick style="flex:1;height:28px;border-radius:7px;border:1px solid #dbe3ee;background:#fff;font-size:12px;cursor:pointer">' + freeLabel(el) + ' · 更换</button></div>' +
      freeInspRow('大小', 'size', el.size || 96, 24, 400) +
      freeInspRow('圆角', 'radius', el.radius == null ? 22 : el.radius, 0, 200) +
      '<div class="range-row"><span>底色</span><label class="color-item"><input type="checkbox" data-fr-tile' + (el.fill === 'none' ? '' : ' checked') + ' /> <span>显示方块底</span></label></div>' +
      freeInspColor('方块色', 'fill', el.fill === 'none' ? '#2b7de9' : (el.fill || '#2b7de9')) +
      freeInspColor('图形色', 'iconColor', el.iconColor || '#ffffff')
  } else if (el.type === 'image') {
    body += '<div class="free-insp-sec">图片</div>' +
      '<div class="range-row"><span>宽度</span><button type="button" class="btn-ghost" data-fr-repick style="flex:1;height:28px;border-radius:7px;border:1px solid #dbe3ee;background:#fff;font-size:12px;cursor:pointer">换一张图</button></div>' +
      freeInspRow('宽度', 'w', Math.round(el.w || 400), 40, 2000) +
      '<p class="hint" style="margin:4px 0 0">高度按图片比例自动：' + Math.round(el.h || 0) + ' px</p>'
  } else if (el.type === 'rect') {
    body += '<div class="free-insp-sec">形状</div>' +
      freeInspRow('宽度', 'w', Math.round(el.w || 320), 10, 2000) +
      freeInspRow('高度', 'h', Math.round(el.h || 120), 2, 2000) +
      freeInspRow('圆角', 'radius', el.radius || 0, 0, 400) +
      freeInspColor('填充', 'fill', el.fill || '#eef3fb') +
      freeInspColor('描边', 'stroke', el.stroke || '#cfdcf0') +
      freeInspRow('描边宽', 'strokeWidth', el.strokeWidth == null ? 1 : el.strokeWidth, 0, 20)
  }
  body += '<div class="free-insp-sec">位置与不透明度</div>' +
    freeInspRow('水平 X', 'x', Math.round(el.x || 0), -400, 1600) +
    freeInspRow('垂直 Y', 'y', Math.round(el.y || 0), -400, 1600) +
    freeInspRow('不透明%', 'opacityPct', op, 0, 100) +
    '<div class="free-insp-btns">' +
      '<button type="button" class="btn-ghost" data-fr-copy>复制一个</button>' +
      '<button type="button" class="btn-danger" data-fr-del>删除</button>' +
    '</div>'
  box.innerHTML = '<div class="free-insp">' +
    '<div class="free-insp-head"><span class="free-insp-title">选中：' + FREE_TYPE_NAMES[el.type] + '</span>' +
    '<span class="free-insp-sub">' + freeLabel(el) + '</span></div>' + body + '</div>'
  bindFreeInspector(box, el)
}

// 值域与写回：key 统一在这里映射到元素字段
function applyFreeValue(el, key, n) {
  if (!el) return
  if (key === 'x' || key === 'y' || key === 'w' || key === 'h' || key === 'size' || key === 'radius' || key === 'strokeWidth') {
    el[key] = Math.round(n)
    return
  }
  if (key === 'opacityPct') { el.opacity = Math.max(0, Math.min(100, n)) / 100; return }
  if (key === 'lineHeightPct') { el.lineHeight = Math.max(0.8, n / 100); return }
  if (key === 'charSpacing') { el.charSpacing = Math.round(n); return }
}

function bindFreeInspector(root, el) {
  root.querySelectorAll('[data-fr-range],[data-fr-num]').forEach((input) => {
    const key = input.dataset.frRange || input.dataset.frNum
    const sync = (val, origin) => {
      root.querySelectorAll('[data-fr-range="' + key + '"], [data-fr-num="' + key + '"]').forEach((o) => {
        if (o !== origin) o.value = val
      })
    }
    input.addEventListener('input', () => {
      const n = Number(input.value)
      if (!Number.isFinite(n)) return
      applyFreeValue(el, key, n)
      sync(n, input)
      // 图片改宽：高度按原始比例跟着走
      if (key === 'w' && el.type === 'image' && el.src) {
        const img = root.querySelector('.hint')
        if (img) img.textContent = '高度按图片比例自动：' + Math.round(el.h || 0) + ' px'
      }
      scheduleRender()
      refreshFreeThumbs()
    })
    if (input.classList.contains('num-input')) {
      input.addEventListener('change', () => {
        const n = Number(input.value)
        const min = Number(input.min), max = Number(input.max)
        if (!Number.isFinite(n)) return
        const v = Math.min(max, Math.max(min, Math.round(n)))
        input.value = v
        applyFreeValue(el, key, v)
        sync(v, input)
        scheduleRender()
      })
    }
  })
  const textarea = root.querySelector('[data-fr-text]')
  if (textarea) {
    textarea.addEventListener('input', () => {
      el.text = textarea.value
      scheduleRender()
      refreshFreeThumbs()
      const nameNode = document.querySelector('.free-row.active .free-row-name')
      if (nameNode) nameNode.textContent = freeLabel(el)
      const sub = root.querySelector('.free-insp-sub')
      if (sub) sub.textContent = freeLabel(el)
    })
  }
  root.querySelectorAll('[data-align]').forEach((btn) => {
    btn.addEventListener('click', () => {
      el.align = btn.dataset.align
      root.querySelectorAll('[data-align]').forEach((b) => b.classList.toggle('active', b === btn))
      scheduleRender()
    })
  })
  const weight = root.querySelector('[data-fr-weight]')
  if (weight) weight.addEventListener('change', () => { el.weight = Number(weight.value); scheduleRender() })
  const family = root.querySelector('[data-fr-family]')
  if (family) family.addEventListener('change', () => { el.family = family.value; scheduleRender() })
  root.querySelectorAll('[data-fr-color]').forEach((input) => {
    const key = input.dataset.frColor
    input.addEventListener('input', () => {
      el[key] = input.value
      const hex = root.querySelector('[data-fr-hex="' + key + '"]')
      if (hex) hex.textContent = input.value
      scheduleRender()
    })
  })
  const tile = root.querySelector('[data-fr-tile]')
  if (tile) {
    tile.addEventListener('change', () => {
      if (tile.checked) { if (el.fill === 'none') el.fill = '#2b7de9' }
      else el.fill = 'none'
      renderFreeInspector()
      scheduleRender()
    })
  }
  const pick = root.querySelector('[data-fr-pick]')
  if (pick) {
    pick.addEventListener('click', () => {
      openIconLibrary({
        currentId: el.iconId,
        currentVariant: el.iconVariant,
        onPick: ({ id, variant }) => {
          el.iconId = id
          el.iconVariant = variant || 'line'
          renderFreeformPanel()
          scheduleRender()
        }
      })
    })
  }
  const repick = root.querySelector('[data-fr-repick]')
  if (repick) repick.addEventListener('click', () => {
    const file = document.getElementById('freeImageFile')
    if (file) {
      file.dataset.targetId = el.id
      file.click()
    }
  })
  const copy = root.querySelector('[data-fr-copy]')
  if (copy) copy.addEventListener('click', () => {
    const dup = Object.assign({}, el, { id: newFreeId(), x: Math.round((el.x || 0) + 24), y: Math.round((el.y || 0) + 24) })
    pushFreeElement(dup)
  })
  const del = root.querySelector('[data-fr-del]')
  if (del) del.addEventListener('click', () => freeRowAction(el.id, 'del'))
}

function addFreeTextAt(at) {
  const el = freeDefault('text', at)
  pushFreeElement(el)
}

function addFreeIcon() {
  openIconLibrary({
    onPick: ({ id, variant }) => {
      const el = freeDefault('icon')
      el.iconId = id
      el.iconVariant = variant || 'line'
      pushFreeElement(el)
    }
  })
}

function setupFreeform() {
  document.querySelectorAll('[data-free-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.freeAdd
      if (!blankLayoutNow()) return
      if (kind === 'icon') { addFreeIcon(); return }
      if (kind === 'image') {
        const file = document.getElementById('freeImageFile')
        if (file) { delete file.dataset.targetId; file.click() }
        return
      }
      const el = freeDefault(kind)
      if (kind === 'text') {
        // 连加多个文字时往下错开一点，别全叠在一起
        const n = freeList().filter((e) => e.type === 'text').length
        el.y = Math.min(el.y + n * 64, canvasSizeOf(config.layout).h - 90)
      }
      pushFreeElement(el)
    })
  })
  const file = document.getElementById('freeImageFile')
  if (file) {
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0]
      const targetId = file.dataset.targetId
      delete file.dataset.targetId
      file.value = ''
      if (!f) return
      try {
        const { url, w, h } = await readFreeImage(f)
        if (targetId) {
          const el = freeById(targetId)
          if (el && el.type === 'image') {
            el.src = url
            el.h = Math.max(20, Math.round(el.w * h / w))
            renderFreeformPanel()
            scheduleRender()
            refreshFreeThumbs()
            return
          }
        }
        const sz = canvasSizeOf(config.layout)
        const targetW = Math.min(520, Math.round(sz.w * 0.7))
        const el = freeDefault('image')
        el.src = url
        el.w = targetW
        el.h = Math.max(20, Math.round(h * targetW / w))
        el.x = Math.round((sz.w - el.w) / 2)
        el.y = Math.round((sz.h - el.h) / 2)
        pushFreeElement(el)
      } catch (err) {
        log('图片读取失败：' + (err.message || err))
      }
    })
  }
}

/* ============ 布局选择弹窗（缩略图画廊） ============ */
let layoutThumbSeq = 0
function closeLayoutModal() {
  $('#layoutModal').hidden = true
  layoutThumbSeq++ // 使进行中的缩略图渲染失效
}

function openLayoutModal() {
  const modal = $('#layoutModal')
  modal.hidden = false
  const grid = $('#layoutGrid')
  grid.innerHTML = ''
  const seq = ++layoutThumbSeq
  // 弹窗只列当前场景的竖屏版式（与左侧布局卡同一口径）
  const list = layoutsFor(currentScene, 'portrait')
  if (!list.length) {
    grid.innerHTML = '<p class="hint">当前场景还没有专属版式。</p>'
    return
  }
  list.forEach((l) => {
    const card = document.createElement('button')
    card.type = 'button'
    card.className = 'layout-card' + (l.id === config.layout ? ' active' : '')
    card.innerHTML =
      '<div class="layout-thumb-wrap">' +
      (l.id === config.layout ? '<span class="layout-badge">当前</span>' : '') +
      '<div class="layout-thumb-loading">渲染中…</div></div>' +
      '<div class="layout-name">' + l.name + '</div>'
    card.addEventListener('click', () => {
      applyLayout(l.id)
      closeLayoutModal()
      log('已切换布局：' + l.name)
    })
    grid.appendChild(card)
    renderLayoutThumb(l.id, thumbConfigFor(l.id), 260).then((url) => {
      if (seq !== layoutThumbSeq) return
      const wrap = card.querySelector('.layout-thumb-wrap')
      const loading = wrap.querySelector('.layout-thumb-loading')
      if (loading) loading.remove()
      const img = document.createElement('img')
      img.className = 'layout-thumb'
      img.src = url
      img.alt = l.name
      wrap.appendChild(img)
    }).catch(() => {
      const loading = card.querySelector('.layout-thumb-loading')
      if (loading) loading.textContent = '预览失败'
    })
  })
}

$('#openLayoutBtn').addEventListener('click', openLayoutModal)
$('#layoutClose').addEventListener('click', closeLayoutModal)
$('#layoutModal').addEventListener('click', (e) => { if (e.target.id === 'layoutModal') closeLayoutModal() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#layoutModal').hidden) closeLayoutModal() })
// 从视频抽取一帧作为封面
function captureVideoCover(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    const url = URL.createObjectURL(file)
    video.src = url
    const cleanup = () => URL.revokeObjectURL(url)
    video.onloadeddata = () => {
      video.currentTime = Math.min(0.1, video.duration || 0.1)
    }
    video.onseeked = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
        cleanup()
        resolve(canvas.toDataURL('image/jpeg', 0.9))
      } catch (err) {
        cleanup()
        reject(err)
      }
    }
    video.onerror = () => {
      cleanup()
      reject(new Error('视频加载失败'))
    }
  })
}

function updateMediaName(name) {
  $('#mediaName').textContent = name || '未选择'
  $('#mediaClearBtn').hidden = !name
}

function setupMediaPicker() {
  const fileInput = $('#mediaFile')
  $('#mediaUploadBtn').addEventListener('click', () => fileInput.click())
  $('#mediaClearBtn').addEventListener('click', () => {
    const dim = config.media || {}
    config.media = { type: null, src: null, cover: null, width: dim.width ?? 800, height: dim.height ?? 438, x: dim.x ?? 0, y: dim.y ?? 0 }
    fileInput.value = ''
    updateMediaName(null)
    scheduleRender()
  })
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0]
    if (!file) return
    try {
      const isVideo = file.type.startsWith('video/')
      config.media.type = isVideo ? 'video' : 'image'
      if (isVideo) {
        config.media.src = file.name
        config.media.cover = await captureVideoCover(file)
      } else {
        const dataUrl = await readAsDataURL(file)
        config.media.src = dataUrl
        config.media.cover = dataUrl
      }
      updateMediaName(file.name)
      scheduleRender()
    } catch (err) {
      log('媒体处理失败：' + (err.message || String(err)))
    }
  })
}

/* ============ 背景设置（启用 / 渐变 / 纯色 / 网格） ============ */
// tech-card / landscape 布局下背景始终生效，禁用启用开关并展开内容
// 餐饮版式的背景随版式固定，同样禁用开关并给出说明
// 科技卡片布局下背景实际生效的模式：科技卡片忽略实景图（渲染层同样忽略）
function bgEffectiveMode(bg, layout) {
  const mode = (bg && bg.mode) || 'gradient'
  return (layout === 'tech-card' && mode === 'image') ? 'gradient' : mode
}

function applyBgEnabledUI() {
  const isBg = isBgLayout(config.layout)
  const isCard = config.layout === 'tech-card' || config.layout === 'landscape'
  const isTech = config.layout === 'tech-card'
  const techHint = $('#bgTechCardHint')
  if (techHint) techHint.hidden = !isTech
  const noteEl = $('#bgSceneNote')
  if (noteEl) {
    const sceneName = (SCENES.find((s) => s.id === currentScene) || {}).name || currentScene
    noteEl.textContent = isBg
      ? `背景按场景分开存：当前「${sceneName}」用的是本版式的「版式底图」，只作用于这一套版式；换到别的场景 / 版式不会跟着变。`
      : `背景按场景分开存：当前「${sceneName}」，这里换的背景只作用于本场景的普通布局，切到别的场景不会跟着变。`
  }
  const enabledCb = $('#bgEnabled')
  if (isBg || isCard) {
    enabledCb.checked = true
    enabledCb.disabled = true
  } else {
    enabledCb.disabled = false
    enabledCb.checked = !!curBg().enabled
  }
  const bgHintEl = $('#bgDiningHint')
  if (bgHintEl) bgHintEl.hidden = !isBg
  // 整幅底图版式：常规背景选项收起，换成「版式底图」编辑块（换图 / 缩放 / 位移 / 透明度）
  const posterPanel = $('#bgPosterPanel')
  if (posterPanel) posterPanel.hidden = !isBg
  const bgBodyEl = $('#bgBody')
  if (bgBodyEl) bgBodyEl.hidden = !!isBg
  const enableRow = $('#bgEnableRow')
  if (enableRow) enableRow.hidden = !!isBg
  ;['bgGradientControls', 'bgSolidControls', 'bgImageControls'].forEach((id) => {
    const el = $(`#${id}`)
    if (el && isBg) el.hidden = true
  })
  // 餐饮版式下常规背景禁用；但版式底图编辑块里的控件要能用
  const bgCard = enabledCb.closest('.card')
  if (bgCard) {
    bgCard.querySelectorAll('input, button, select').forEach((c) => {
      if (c === enabledCb) return
      c.disabled = isBg && !c.closest('#bgPosterPanel')
    })
  }
  if (isBg) syncBgPosterControls()
  // 科技卡片不支持实景背景图：这张 radio 和换图按钮禁用（要放在上面的批量禁用之后，避免被覆盖）
  const imageRadio = document.querySelector('input[name="bgMode"][value="image"]')
  if (imageRadio) imageRadio.disabled = isTech
  const pickBtn = $('#pickBgImageBtn')
  if (pickBtn) pickBtn.disabled = isTech
  $('#bgBody').style.opacity = enabledCb.checked ? '1' : '.45'
  $('#bgBody').style.pointerEvents = enabledCb.checked && !isBg ? 'auto' : 'none'
  syncBgForm()
}

// 把当前场景的这份背景设置回填到面板控件（切场景时必须重填，否则显示的是上一个场景的值）
function syncBgForm() {
  const bg = curBg()
  // 科技卡片忽略实景图：面板按「渐变」显示，但存储里的 mode 不动，切回别的布局还是那张图
  const mode = bgEffectiveMode(bg, config.layout)
  document.querySelectorAll('input[name="bgMode"]').forEach((r) => { r.checked = r.value === mode })
  const gradC = $('#bgGradientControls')
  if (gradC) gradC.hidden = mode !== 'gradient'
  const solidC = $('#bgSolidControls')
  if (solidC) solidC.hidden = mode !== 'solid'
  const imageC = $('#bgImageControls')
  if (imageC) imageC.hidden = mode !== 'image'
  if ($('#bgFrom')) $('#bgFrom').value = bg.from || '#0a1428'
  if ($('#bgTo')) $('#bgTo').value = bg.to || '#173056'
  if ($('#bgAngle')) $('#bgAngle').value = String(bg.angle == null ? 160 : bg.angle)
  if ($('#bgSolid')) $('#bgSolid').value = bg.solid || '#0c1830'
  updateBgImagePreview()
}

// 把当前版式的底图参数回填到滑块
function syncBgPosterControls() {
  const bg = bgBackgroundOf(config.layout, config)
  if (!bg) return
  const zoom = Math.round((bg.zoom || 1) * 100)
  const sx = Math.round(bg.shiftX || 0)
  const sy = Math.round(bg.shiftY || 0)
  const op = Math.round((bg.opacity == null ? 1 : bg.opacity) * 100)
  const setRange = (id, val, text, suffix) => {
    const r = document.getElementById(id)
    if (r) r.value = String(val)
    const t = document.getElementById(text)
    if (t) t.textContent = val + (suffix || '')
  }
  // 滑块的量程要能包住已存的值（换过图后可能超出默认范围）
  setRange('bgPosterZoom', zoom, 'bgPosterZoomVal', '%')
  setRange('bgPosterShiftX', sx, 'bgPosterShiftXVal', '')
  setRange('bgPosterShiftY', sy, 'bgPosterShiftYVal', '')
  setRange('bgPosterOpacity', op, 'bgPosterOpacityVal', '%')
  const srcEl = document.getElementById('bgPosterSrc')
  if (srcEl) {
    const ov = (config.posterBg || {})[bgKeyOf(config.layout)]
    srcEl.textContent = ov && ov.src ? '自定义：' + String(ov.src).split('/').pop() : '版式默认底图'
  }
}

// 三种布局的媒体区都可缩放，尺寸/位置控件常显
function applyMediaCardUI() {
  const editable = config.layout === 'media-card' || config.layout === 'tech-card' || config.layout === 'landscape'
  $('#mediaCardControls').hidden = !editable
}

function setupBackground() {
  const gradControls = $('#bgGradientControls')
  const solidControls = $('#bgSolidControls')

  // 启用开关
  $('#bgEnabled').addEventListener('change', (e) => {
    curBg().enabled = e.target.checked
    curBg().autoByTexture = false
    applyBgEnabledUI()
    scheduleRender()
    refreshLayoutThumbs()
  })

  // 渐变/纯色/背景图模式
  document.querySelectorAll('input[name="bgMode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      curBg().mode = radio.value
      gradControls.hidden = radio.value !== 'gradient'
      solidControls.hidden = radio.value !== 'solid'
      $('#bgImageControls').hidden = radio.value !== 'image'
      scheduleRender()
      refreshLayoutThumbs()
    })
  })

  $('#pickBgImageBtn').addEventListener('click', openBgImageModal)

  $('#bgFrom').addEventListener('input', (e) => {
    curBg().from = e.target.value
    scheduleRender()
    refreshLayoutThumbs()
  })
  $('#bgTo').addEventListener('input', (e) => {
    curBg().to = e.target.value
    scheduleRender()
    refreshLayoutThumbs()
  })
  $('#bgAngle').addEventListener('change', (e) => {
    curBg().angle = Number(e.target.value)
    scheduleRender()
    refreshLayoutThumbs()
  })
  $('#bgSolid').addEventListener('input', (e) => {
    curBg().solid = e.target.value
    scheduleRender()
    refreshLayoutThumbs()
  })

  applyBgEnabledUI()
}

/* ============ 背景图（插入素材库背景） ============ */
function updateBgImagePreview() {
  const box = $('#bgImagePreview')
  const file = curBg().image
  if (curBg().mode === 'image' && file) {
    const info = findBackgroundByFile(file)
    box.innerHTML = '<img src="' + file + '" alt="背景图"><div class="bg-prev-name">当前背景：' + (info ? info.name : '自定义图片') + '</div>'
  } else {
    box.innerHTML = '<span class="hint">未选择背景图，点击上方按钮从素材库选择</span>'
  }
}

/**
 * 把素材库里的图片设为门牌背景。
 * 会同时同步背景面板的选中态（单选框、开关、控件显隐），保证界面与 config 一致。
 * @param {string} file 背景图相对路径（assets/backgrounds/xxx.jpg）
 */
function applyBackgroundImage(file) {
  // 科技卡片只吃渐变 / 纯色：实景图会被忽略，直接拒绝并提示，避免「点了没反应」
  if (config.layout === 'tech-card') {
    log('科技卡片布局不支持实景背景图，切到「上媒体下配置」等布局再套')
    return
  }
  curBg().enabled = true
  curBg().mode = 'image'
  curBg().image = file
  curBg().imageLum = null // 素材库背景自带深浅标记，不用采样
  const radio = document.querySelector('input[name="bgMode"][value="image"]')
  if (radio) radio.checked = true
  $('#bgEnabled').checked = true
  $('#bgGradientControls').hidden = true
  $('#bgSolidControls').hidden = true
  $('#bgImageControls').hidden = false
  updateBgImagePreview()
  applyBgEnabledUI()
  scheduleRender()
  // 空白布局的缩略图靠「有没有内容」决定是否盖虚线，背景变了用 refreshLayoutThumbs 同步重画
  refreshLayoutThumbs()
}

/* ============ 素材抽屉：背景图 + 装饰素材统一在这里挑（大网格 / 分类 / 搜索） ============ */
let assetMode = 'bg'
const ASSET_ITEM_SEL = '.bg-lib-card, .line-lib-item, .texture-lib-item, .booth-lib-item, .frame-lib-item, .icon-lib-item'

function openAssets(mode, paneId) {
  const mask = document.getElementById('assetModal')
  if (!mask) return
  assetMode = mode === 'deco' ? 'deco' : 'bg'
  const title = document.getElementById('assetTitle')
  const sub = document.getElementById('assetSub')
  const tabs = document.getElementById('assetTabs')
  const bgPane = document.getElementById('libPaneBg')
  const search = document.getElementById('assetSearch')
  const body = document.getElementById('assetBody')
  if (search) search.value = ''
  if (assetMode === 'bg') {
    if (title) title.textContent = '背景图片库'
    if (sub) sub.textContent = '纯背景图（无文字，800×1280）。点一张立即套到门牌；也能上传自己拍的图，不要了点右上角 ×。'
    if (tabs) tabs.hidden = true
    document.querySelectorAll('#assetBody > .lib-pane').forEach((p) => {
      p.style.display = p.id === 'libPaneBg' ? '' : 'none'
    })
  } else {
    if (title) title.textContent = '装饰素材'
    if (sub) sub.textContent = '点一下应用（线条类是替换标题下的分隔线），也能把素材拖到右侧预览的指定位置；加进去后可缩放、改颜色，选中按 Delete 删除。'
    if (tabs) tabs.hidden = false
    if (bgPane) bgPane.style.display = 'none'
    const btn = Array.from(document.querySelectorAll('#libTabs button')).find((b) => b.dataset.pane === paneId) ||
      document.querySelector('#libTabs button')
    if (btn) btn.click()
  }
  filterAssets('')
  if (body) body.scrollTop = 0
  mask.hidden = false
  if (search) setTimeout(() => search.focus(), 60)
}

function closeAssets() {
  const mask = document.getElementById('assetModal')
  if (mask) mask.hidden = true
}

function filterAssets(kw) {
  const q = String(kw || '').trim().toLowerCase()
  const body = document.getElementById('assetBody')
  if (!body) return
  const activePane = Array.from(body.querySelectorAll(':scope > .lib-pane')).find((p) => p.style.display !== 'none')
  let total = 0
  let shown = 0
  body.querySelectorAll(ASSET_ITEM_SEL).forEach((item) => {
    if (activePane && !activePane.contains(item)) return
    total++
    const hit = !q || item.textContent.toLowerCase().indexOf(q) >= 0
    item.style.display = hit ? '' : 'none'
    if (hit) shown++
  })
  const cnt = document.getElementById('assetCount')
  if (cnt) cnt.textContent = q ? '找到 ' + shown + ' / ' + total : (total ? total + ' 个素材' : '')
}

function openBgImageModal() { openAssets('bg') }
function closeBgImageModal() { closeAssets() }

const assetSearchEl = document.getElementById('assetSearch')
if (assetSearchEl) {
  assetSearchEl.addEventListener('input', () => filterAssets(assetSearchEl.value))
  assetSearchEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAssets() })
}
const assetModalEl = document.getElementById('assetModal')
if (assetModalEl) {
  assetModalEl.addEventListener('click', (e) => { if (e.target.id === 'assetModal') closeAssets() })
}
const assetCloseBtn = document.getElementById('assetClose')
if (assetCloseBtn) assetCloseBtn.addEventListener('click', closeAssets)
const assetDoneBtn = document.getElementById('assetDone')
if (assetDoneBtn) assetDoneBtn.addEventListener('click', closeAssets)
document.addEventListener('keydown', (e) => {
  const mask = document.getElementById('assetModal')
  if (e.key === 'Escape' && mask && !mask.hidden) closeAssets()
})

/* ============ 素材管理：背景图库（上传 / 删除 / 应用） ============ */
function renderBgLibrary() {
  const grid = $('#bgLibGrid')
  if (!grid) return
  grid.innerHTML = ''
  const list = getBackgroundsFor(currentScene)
  if (!list.length) {
    grid.innerHTML = '<p class="hint">当前场景还没有背景图素材，点上方「上传背景图」加一张。</p>'
  }
  list.forEach((b) => {
    const card = document.createElement('div')
    card.className = 'bg-lib-card' + (curBg().image === b.file ? ' using' : '')
    card.innerHTML = '<img src="' + b.file + '" alt="' + b.name + '"><div class="bg-lib-name">' + b.name + '</div>'
    // 删除按钮
    const del = document.createElement('button')
    del.type = 'button'
    del.className = 'bg-lib-del'
    del.title = '删除该背景图'
    del.innerHTML = '×'
    del.addEventListener('click', (e) => {
      e.stopPropagation()
      removeBackground(b.id)
      if (curBg().image === b.file) {
        curBg().image = ''
        curBg().mode = 'gradient'
        const radio = document.querySelector('input[name="bgMode"][value="gradient"]')
        if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change')) }
        updateBgImagePreview()
      }
      renderBgLibrary()
      log('已删除背景图：' + b.name)
    })
    card.appendChild(del)
    // 用作门牌背景 / 用作本版式底图
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'btn-secondary'
    const asPoster = isBgLayout(config.layout)
    const isTechLayout = config.layout === 'tech-card'
    btn.textContent = isTechLayout
      ? '科技卡片不支持实景底图'
      : (asPoster ? '用作本版式底图' : '用作门牌背景')
    // 科技卡片自带深色底，套实景图会盖住上半部分：按钮禁用，切到「上媒体下配置」等布局再套
    btn.disabled = isTechLayout
    btn.title = isTechLayout ? '科技卡片布局只支持渐变 / 纯色背景' : ''
    btn.addEventListener('click', () => {
      if (isBgLayout(config.layout)) {
        // 整幅底图版式：直接换掉当前版式的底图，参数（缩放/位移）保留
        setBgOverride(config, config.layout, { src: b.file })
        applyBgEnabledUI()
        scheduleRender()
        refreshLayoutThumbs()
        log('已把「' + b.name + '」设为本版式底图')
      } else {
        applyBackgroundImage(b.file)
        log('已将背景图「' + b.name + '」应用到门牌背景')
      }
      switchView('template')
      renderBgLibrary()
    })
    card.appendChild(btn)
    grid.appendChild(card)
  })
}

/* ============ 整幅底图版式：底图换图 / 缩放 / 位移 / 透明度 ============ */
function setupBgPosterPanel() {
  const bindRange = (id, textId, suffix, toPatch) => {
    const r = document.getElementById(id)
    if (!r) return
    r.addEventListener('input', () => {
      if (!isBgLayout(config.layout)) return
      const v = Number(r.value)
      const t = document.getElementById(textId)
      if (t) t.textContent = v + suffix
      setBgOverride(config, config.layout, toPatch(v))
      scheduleRender()
    })
    r.addEventListener('change', () => { if (isBgLayout(config.layout)) refreshLayoutThumbs() })
  }
  bindRange('bgPosterZoom', 'bgPosterZoomVal', '%', (v) => ({ zoom: Math.max(0.5, v / 100) }))
  bindRange('bgPosterShiftX', 'bgPosterShiftXVal', '', (v) => ({ shiftX: v }))
  bindRange('bgPosterShiftY', 'bgPosterShiftYVal', '', (v) => ({ shiftY: v }))
  bindRange('bgPosterOpacity', 'bgPosterOpacityVal', '%', (v) => ({ opacity: Math.max(0.2, Math.min(1, v / 100)) }))

  const reset = document.getElementById('bgPosterReset')
  if (reset) reset.addEventListener('click', () => {
    if (!isBgLayout(config.layout)) return
    clearBgOverride(config, config.layout)
    applyBgEnabledUI()
    scheduleRender()
    refreshLayoutThumbs()
    log('已恢复版式默认底图')
  })

  const pick = document.getElementById('bgPosterPick')
  if (pick) pick.addEventListener('click', () => {
    if (!isBgLayout(config.layout)) return
    openAssets('bg')
    log('在素材抽屉里选一张，点「用作本版式底图」即可换图')
  })

  const up = document.getElementById('bgPosterUpload')
  if (up) up.addEventListener('click', () => {
    const file = document.getElementById('bgUploadFile')
    if (file) file.click()
  })
}

async function handleBgUpload(file) {
  if (!file) return
  try {
    log('正在处理背景图…')
    const { dataUrl, dark } = await processBackgroundImage(file)
    const id = 'custom-' + Date.now()
    const name = (file.name || '自定义背景').replace(/\.[^.]+$/, '')
    addCustomBackground({ id, name, file: dataUrl, dark, scene: currentScene })
    // 整幅底图版式：上传完直接换成本版式底图，不用再去点按钮
    if (isBgLayout(config.layout)) {
      setBgOverride(config, config.layout, { src: dataUrl })
      applyBgEnabledUI()
      scheduleRender()
    }
    renderBgLibrary()
    log('已上传背景图：' + name + '（已存入素材库' + (isBgLayout(config.layout) ? '，并设为本版式底图' : '') + '）')
  } catch (e) {
    log('背景图上传失败：' + e.message)
  }
}

$('#bgUploadBtn').addEventListener('click', () => $('#bgUploadFile').click())
$('#bgUploadFile').addEventListener('change', (e) => {
  handleBgUpload(e.target.files[0])
  e.target.value = ''
})

/* ============ 字体选择 ============ */
function renderFontSelect() {
  const sel = $('#fontSelect')
  sel.innerHTML = ''
  FONT_OPTIONS.forEach((f) => {
    const opt = document.createElement('option')
    opt.value = f.family
    opt.textContent = f.label
    sel.appendChild(opt)
  })
  sel.value = config.typography.fontFamily
  sel.addEventListener('change', async () => {
    config.typography.fontFamily = sel.value
    scheduleRender()
  })
}

$('#customPrimaryOn').addEventListener('change', (e) => {
  $('#customPrimary').disabled = !e.target.checked
  applyCustomPrimary()
})
$('#customPrimary').addEventListener('input', applyCustomPrimary)
function applyCustomPrimary() {
  if ($('#customPrimaryOn').checked) {
    const key = pendingSwatchKey || 'primary'
    config.themeOverrides = { ...config.themeOverrides, [key]: $('#customPrimary').value }
    const name = (SWATCH_ITEMS.find((s) => s.key === key) || { label: '主色' }).label
    log('已更新' + name.split('（')[0] + '：' + $('#customPrimary').value)
  } else {
    const next = { ...config.themeOverrides }
    delete next.primary
    delete next.primaryDark
    delete next.accent
    delete next.panel
    delete next.border
    config.themeOverrides = next
  }
  scheduleRender()
  refreshLayoutThumbs()
  updateThemeItems()
}

// 主题面板下方：当前生效色板。只列画布真正会渲染的三档，点哪块就改哪档
const SWATCH_ITEMS = [
  { key: 'primary', label: '主色（图标/标题/机号线）' },
  { key: 'primaryDark', label: '深色（图标渐变/深底标题）' },
  { key: 'accent', label: '亮色（副标题/分隔线/描边）' }
]
let pendingSwatchKey = null
function updateThemeItems() {
  const bar = document.getElementById('themeSwatches')
  if (!bar) return
  const theme = resolveTheme(config.themeId, config.themeOverrides)
  const overrides = config.themeOverrides || {}
  bar.innerHTML = ''
  SWATCH_ITEMS.forEach((it) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'theme-swatch' + (overrides[it.key] ? ' active' : '')
    b.style.background = theme[it.key]
    b.dataset.key = it.key
    b.title = it.label + ' ' + theme[it.key] + '（点击修改）'
    b.addEventListener('click', () => openSwatchPalette(it.key))
    bar.appendChild(b)
  })
}

// 点色块直接在下面展开一排预设色，点一下立刻生效（不依赖系统取色器弹窗）
const PRESET_COLORS = [
  '#2b7de9', '#5aa6ff', '#1e6fd9', '#e53935', '#ff6f60', '#e2452b',
  '#7c3aed', '#a78bfa', '#10b981', '#00c853', '#f97316', '#d4af37',
  '#0f172a', '#475569', '#94a3b8', '#ffffff'
]

function applySwatchColor(hex) {
  const key = pendingSwatchKey || 'primary'
  config.themeOverrides = { ...config.themeOverrides, [key]: hex }
  scheduleRender()
  refreshLayoutThumbs()
  updateThemeItems()
  const name = (SWATCH_ITEMS.find((s) => s.key === key) || { label: '主色' }).label.split('（')[0]
  log('已更新' + name + '：' + hex)
}

function openSwatchPalette(key) {
  pendingSwatchKey = key
  const on = document.getElementById('customPrimaryOn')
  if (on) on.checked = true
  const bar = document.getElementById('swatchPalette')
  if (!bar) return
  const cur = toHex(resolveTheme(config.themeId, config.themeOverrides)[key])
  bar.hidden = false
  bar.innerHTML = PRESET_COLORS.map((c) =>
    '<button type="button" class="palette-dot' +
    (c.toLowerCase() === cur.toLowerCase() ? ' active' : '') +
    '" data-color="' + c + '" style="background:' + c + '" title="' + c + '"></button>'
  ).join('') +
    '<label class="palette-custom">自定义<input type="color" id="palettePicker" value="' + cur + '"></label>'
  bar.querySelectorAll('.palette-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      applySwatchColor(dot.dataset.color)
      bar.hidden = true
    })
  })
  const picker = document.getElementById('palettePicker')
  if (picker) picker.addEventListener('input', () => applySwatchColor(picker.value))
}

// 直接点右侧的颜色小方块时只改主色，清掉色板遗留的档位
$('#customPrimary').addEventListener('click', () => { pendingSwatchKey = null })

// 取色器改动：色板点开时写对应那一档，否则写主色
$('#customPrimary').addEventListener('change', () => { pendingSwatchKey = null })

/* ============ 排版（滑杆 + 数字输入 + 下拉） ============ */
// 数字输入框和滑杆是同一份数据的两个入口：任何一个改动都写回 config，并把另一个同步过去
function typoBounds(el) {
  const min = el && el.min !== '' && el.min !== undefined ? Number(el.min) : -Infinity
  const max = el && el.max !== '' && el.max !== undefined ? Number(el.max) : Infinity
  return [min, max]
}

// origin 传当前正在输入的那个控件，避免打断光标；传 null 表示全部重写
function commitTypo(key, raw, origin) {
  const boundNode = document.querySelector(`[data-num="${key}"]`)
  const [min, max] = typoBounds(boundNode)
  const n = Math.round(Number(raw))
  if (!Number.isFinite(n)) return false
  const v = Math.min(max, Math.max(min, n))
  config.typography[key] = v
  document.querySelectorAll(`[data-typo="${key}"], [data-num="${key}"]`).forEach((el) => {
    if (el !== origin) el.value = v
  })
  const valNode = document.querySelector(`[data-val="${key}"]`)
  if (valNode) valNode.textContent = v
  scheduleRender()
  return true
}

function syncTypoField(key) {
  const v = config.typography[key]
  if (v === undefined) return
  document.querySelectorAll(`[data-typo="${key}"], [data-num="${key}"]`).forEach((el) => { el.value = v })
  const valNode = document.querySelector(`[data-val="${key}"]`)
  if (valNode) valNode.textContent = v
}

document.querySelectorAll('[data-typo], [data-num]').forEach((el) => {
  // 元素位置的 X/Y 两行会随下拉切换字段，所以 key 必须在事件发生时读取
  el.addEventListener('input', () => {
    const key = el.dataset.typo || el.dataset.num
    if (!key) return
    commitTypo(key, el.value, el)
  })
  // 输入框失焦/回车时把越界或空值拉回真实值，避免留下「500」这种越界显示
  if (el.classList.contains('num-input')) {
    el.addEventListener('change', () => {
      const key = el.dataset.num
      if (!key) return
      if (!commitTypo(key, el.value, null)) syncTypoField(key)
    })
  }
})

// 媒体区尺寸与位置（上媒体下配置布局）
document.querySelectorAll('input[data-media]').forEach((input) => {
  const key = input.dataset.key || input.dataset.media
  input.addEventListener('input', () => {
    if (!config.media) config.media = { type: null, src: null, cover: null }
    // cover 模式下「垂直位置 Y」调的是图片在裁剪窗里的取景偏移，不是媒体框位置
    if (key === 'y' && (config.media.fit || 'contain') === 'cover') {
      config.media.offsetY = Number(input.value)
    } else {
      config.media[key] = Number(input.value)
    }
    const label = document.querySelector(`[data-val="media${key[0].toUpperCase()}${key.slice(1)}"]`)
    if (label) label.textContent = input.value
    scheduleRender()
  })
})
// 媒体区填充方式
$('#mediaFit').addEventListener('change', (e) => {
  if (!config.media) config.media = { type: null, src: null, cover: null }
  config.media.fit = e.target.value
  scheduleRender()
})

// 机号标识样式与颜色（内置机号已移除，控件不存在；保留守卫以免脚本中断）
if ($('#machineStyle')) {
  $('#machineStyle').addEventListener('change', (e) => {
    config.typography.machineStyle = e.target.value
    scheduleRender()
  })
}
if ($('#machineColor')) {
  $('#machineColor').addEventListener('input', (e) => {
    config.typography.machineColor = e.target.value
    scheduleRender()
  })
}

// 字重下拉：同时回写旧版「加粗」布尔，保证导出与老模板读取一致
const WEIGHT_TO_BOLD = { titleWeight: 'titleBold', subtitleWeight: 'subtitleBold', labelWeight: 'labelBold', valueWeight: 'valueBold' }
document.querySelectorAll('select[data-weight]').forEach((sel) => {
  sel.addEventListener('change', () => {
    const key = sel.dataset.weight
    const w = Math.round(Number(sel.value) / 100) * 100
    config.typography[key] = w
    const boldKey = WEIGHT_TO_BOLD[key]
    if (boldKey) config.typography[boldKey] = w >= 600
    scheduleRender()
  })
})

// 元素位置：先在下拉里选要调的元素，X/Y 两行随之切换到该元素的偏移字段
const OFFSET_PICKER_KEYS = {
  icon: ['iconX', 'iconY'],
  label: ['labelX', 'labelY'],
  value: ['valueX', 'valueY'],
  title: ['titleX', 'titleY'],
  subtitle: ['subtitleX', 'subtitleY']
}
function applyOffsetTarget(target) {
  const keys = OFFSET_PICKER_KEYS[target] || OFFSET_PICKER_KEYS.icon
  const rows = [['offsetXRange', 'offsetXNum'], ['offsetYRange', 'offsetYNum']]
  rows.forEach((ids, i) => {
    const key = keys[i]
    ids.forEach((id) => {
      const el = document.getElementById(id)
      if (!el) return
      if (el.classList.contains('num-input')) el.dataset.num = key
      else el.dataset.typo = key
    })
    syncTypoField(key)
  })
}
const offsetPicker = document.getElementById('offsetPicker')
if (offsetPicker) {
  offsetPicker.addEventListener('change', () => applyOffsetTarget(offsetPicker.value))
  applyOffsetTarget(offsetPicker.value)
}

document.querySelectorAll('input[data-coloron]').forEach((cb) => {
  const key = cb.dataset.coloron
  const colorInput = document.querySelector(`input[data-color="${key}"]`)
  cb.addEventListener('change', () => {
    colorInput.disabled = !cb.checked
    config.typography[key] = cb.checked ? colorInput.value : ''
    scheduleRender()
  })
  colorInput.addEventListener('input', () => {
    if (cb.checked) {
      config.typography[key] = colorInput.value
      scheduleRender()
    }
  })
})

/* ============ 状态语义 ============ */
function renderStatusTable() {
  const body = $('#statusBody')
  body.innerHTML = ''
  STATUS_SEMANTICS.forEach((s) => {
    const tr = document.createElement('tr')
    tr.innerHTML = `
      <td>${s.name}</td>
      <td><span class="dot" style="background:${s.color}"></span>${s.name}色</td>
      <td><span class="table-icon"></span></td>`
    body.appendChild(tr)
  })
}

/* ============ 基础信息 ============ */
$('#roomName').addEventListener('input', (e) => { config.roomName = e.target.value; scheduleRender() })
$('#subtitle').addEventListener('input', (e) => { config.subtitle = e.target.value; scheduleRender() })
$('#machineNo').addEventListener('input', (e) => { config.machineNo = e.target.value; scheduleRender() })

/* ============ 配置行管理 ============ */
function renderItemRows() {
  const body = $('#itemRows')
  body.innerHTML = ''
  config.items.forEach((item, idx) => {
    const tr = document.createElement('tr')

    // 共享 datalist：内置图标名称（可下拉选，也可直接打字）
    if (!document.getElementById('iconNameList')) {
      const dataList = document.createElement('datalist')
      dataList.id = 'iconNameList'
      HARDWARE_ICONS.forEach((h) => {
        const o = document.createElement('option')
        o.value = h.name
        dataList.appendChild(o)
      })
      body.appendChild(dataList)
    }

    const iconTd = document.createElement('td')
    iconTd.className = 'icon-cell'

    const iconNameInput = document.createElement('input')
    iconNameInput.type = 'text'
    iconNameInput.setAttribute('list', 'iconNameList')
    const builtin = HARDWARE_ICONS.find((h) => h.id === item.icon)
    iconNameInput.value = item.customIcon ? '自定义图标' : builtin ? builtin.name : item.icon

    const fileInput = document.createElement('input')
    fileInput.type = 'file'
    fileInput.accept = 'image/*'
    fileInput.hidden = true

    const uploadBtn = document.createElement('button')
    uploadBtn.type = 'button'
    uploadBtn.className = 'icon-upload-btn'
    uploadBtn.title = '上传自定义图标'
    uploadBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="m6 10 6-6 6 6"/><path d="M4 20h16"/></svg><span class="btn-label">' + (item.customIcon ? '更换' : '上传') + '</span>'
    uploadBtn.addEventListener('click', () => fileInput.click())

    const libBtn = document.createElement('button')
    libBtn.type = 'button'
    libBtn.className = 'icon-lib-btn'
    libBtn.title = '从图标素材库中选择'
    libBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg><span class="btn-label">素材库</span>'
    libBtn.addEventListener('click', () => {
      openIconLibrary({
        currentId: item.customIcon ? null : item.icon,
        currentVariant: item.iconVariant || 'line',
        onPick: ({ id, variant }) => {
          const target = config.items[idx]
          target.customIcon = null
          target.icon = id
          target.iconVariant = variant
          const meta = HARDWARE_ICONS.find((h) => h.id === id)
          iconNameInput.value = meta ? meta.name : id
          uploadBtn.querySelector('.btn-label').textContent = '上传'
          scheduleRender()
        }
      })
    })

    iconNameInput.addEventListener('input', () => {
      const match = HARDWARE_ICONS.find((h) => h.name === iconNameInput.value)
      config.items[idx].customIcon = null
      config.items[idx].icon = match ? match.id : iconNameInput.value
      uploadBtn.querySelector('.btn-label').textContent = '上传'
      scheduleRender()
    })

    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0]
      if (!file) return
      const reader = new FileReader()
      reader.onload = () => {
        config.items[idx].customIcon = reader.result
        iconNameInput.value = '自定义图标'
        uploadBtn.querySelector('.btn-label').textContent = '更换'
        scheduleRender()
      }
      reader.readAsDataURL(file)
    })

    iconTd.append(iconNameInput, libBtn, uploadBtn, fileInput)

    const labelTd = document.createElement('td')
    const labelInput = document.createElement('input')
    labelInput.type = 'text'
    labelInput.value = item.label
    labelInput.addEventListener('input', () => { config.items[idx].label = labelInput.value; scheduleRender() })
    labelTd.appendChild(labelInput)

    const valueTd = document.createElement('td')
    const valueInput = document.createElement('input')
    valueInput.type = 'text'
    valueInput.value = item.value
    valueInput.addEventListener('input', () => { config.items[idx].value = valueInput.value; scheduleRender() })
    valueTd.appendChild(valueInput)

    const opTd = document.createElement('td')
    const delBtn = document.createElement('button')
    delBtn.className = 'row-del'
    delBtn.type = 'button'
    delBtn.textContent = '×'
    delBtn.title = '删除此行'
    delBtn.addEventListener('click', () => {
      config.items.splice(idx, 1)
      renderItemRows()
      scheduleRender()
    })
    opTd.appendChild(delBtn)

    tr.append(iconTd, labelTd, valueTd, opTd)
    body.appendChild(tr)
  })
}

$('#addItem').addEventListener('click', () => {
  config.items.push({
    icon: HARDWARE_ICONS[config.items.length % HARDWARE_ICONS.length].id,
    label: '新标签',
    value: '内容',
    customIcon: null,
    offsets: defaultOffsets()
  })
  renderItemRows()
  scheduleRender()
})

/* ============ 预览缩放 ============ */
function applyPreviewZoom() {
  fabricEditor.setZoom(previewZoom)
}
$('#previewZoom').addEventListener('input', (e) => {
  previewZoom = Number(e.target.value)
  $('#previewZoomVal').textContent = previewZoom + '%'
  const sz = document.getElementById('statusZoom')
  if (sz) sz.textContent = previewZoom + '%'
  applyPreviewZoom()
})

/* ============ 预览：门牌黑色边框 / 全屏显示 ============ */
const BEZEL_KEY = 'dp_preview_bezel_v1'
let bezelOn = true
try { bezelOn = localStorage.getItem(BEZEL_KEY) !== '0' } catch (e) { /* ignore */ }

// 边框厚度按当前预览画布显示宽度的 5% 实时计算：四边等宽，缩放/全屏时都保持同一比例
function syncBezelThickness() {
  const cv = previewHost.querySelector('canvas')
  const w = cv ? cv.clientWidth : 0
  if (!w) return
  const px = Math.max(6, Math.round(w * 0.05))
  if (previewHost.dataset.bezelPx === String(px)) return
  previewHost.dataset.bezelPx = String(px)
  previewHost.style.setProperty('--bezel', px + 'px')
}

function applyPreviewBezel() {
  previewHost.classList.toggle('bezel-on', bezelOn)
  if (bezelOn) syncBezelThickness()
  const btn = document.getElementById('previewBezel')
  if (!btn) return
  btn.classList.toggle('is-on', bezelOn)
  btn.setAttribute('aria-pressed', bezelOn ? 'true' : 'false')
  btn.title = bezelOn
    ? '点击隐藏门牌黑色边框（仅预览，不影响导出图片）'
    : '点击显示门牌黑色边框（仅预览，不影响导出图片）'
}
applyPreviewBezel()
if (typeof ResizeObserver !== 'undefined') {
  // 画布缩放 / 切换布局时画布尺寸会变，边框厚度跟着画布宽度同步
  new ResizeObserver(() => { if (bezelOn) syncBezelThickness() }).observe(previewHost)
}

const previewBezelBtn = document.getElementById('previewBezel')
if (previewBezelBtn) {
  previewBezelBtn.addEventListener('click', () => {
    bezelOn = !bezelOn
    try { localStorage.setItem(BEZEL_KEY, bezelOn ? '1' : '0') } catch (e) { /* ignore */ }
    applyPreviewBezel()
    if (fsActive) fitFullscreenZoom()
    if (previewWindowOpen()) {
      try { previewWin.postMessage({ type: PV_MSG_BEZEL, on: bezelOn }, location.origin) } catch (e) { /* ignore */ }
    }
  })
}

const previewPanelEl = document.querySelector('.preview-panel')
const previewFsBtn = document.getElementById('previewFullscreen')
let fsActive = false
let fsWentNative = false
let fsPrevZoom = previewZoom

function setPreviewZoomUI(pct) {
  previewZoom = pct
  const slider = document.getElementById('previewZoom')
  if (slider) slider.value = pct
  const val = document.getElementById('previewZoomVal')
  if (val) val.textContent = pct + '%'
  const sz = document.getElementById('statusZoom')
  if (sz) sz.textContent = pct + '%'
  applyPreviewZoom()
}

function updateFsBtn() {
  if (!previewFsBtn) return
  previewFsBtn.textContent = fsActive ? '退出全屏' : '全屏显示'
  previewFsBtn.classList.toggle('is-on', fsActive)
  previewFsBtn.title = fsActive ? '退出全屏（Esc）' : '全屏查看预览'
}

// 全屏时按可用舞台大小自动算一个最合适的缩放，让门牌完整铺满且不出现滚动条
function fitFullscreenZoom() {
  const stage = document.getElementById('stage')
  if (!stage) return
  const size = fabricEditor.getSize && fabricEditor.getSize()
  if (!size || !size.w || !size.h) return
  const cs = getComputedStyle(stage)
  const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
  const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
  // 黑框厚度 = 画布显示宽度的 5%（左右各一份，合计 10%），按 1.1 倍预留
  const factor = bezelOn ? 1.1 : 1
  const availW = Math.max(120, stage.clientWidth - padX - 6)
  const availH = Math.max(120, stage.clientHeight - padY - 6)
  const fit = Math.min(availW / (size.w * factor), availH / (size.h * factor))
  const pct = Math.max(15, Math.min(160, Math.floor(fit * 100)))
  setPreviewZoomUI(pct)
}

async function enterPreviewFullscreen() {
  if (fsActive || !previewPanelEl) return
  fsActive = true
  fsWentNative = false
  fsPrevZoom = previewZoom
  previewPanelEl.classList.add('preview-fs')
  document.body.classList.add('preview-fs-lock')
  updateFsBtn()
  try {
    if (previewPanelEl.requestFullscreen && !document.fullscreenElement) {
      await previewPanelEl.requestFullscreen()
    }
  } catch (e) { /* 不支持或被拒时，页面内全屏（CSS 铺满）已生效 */ }
  if (fsActive) requestAnimationFrame(() => requestAnimationFrame(fitFullscreenZoom))
}

function leavePreviewFullscreen() {
  if (!fsActive) return
  fsActive = false
  fsWentNative = false
  if (previewPanelEl) previewPanelEl.classList.remove('preview-fs')
  document.body.classList.remove('preview-fs-lock')
  updateFsBtn()
  setPreviewZoomUI(fsPrevZoom)
  if (previewPanelEl && document.fullscreenElement === previewPanelEl && document.exitFullscreen) {
    try { document.exitFullscreen().catch(() => {}) } catch (e) { /* ignore */ }
  }
}

if (previewFsBtn) {
  previewFsBtn.addEventListener('click', () => {
    if (fsActive) leavePreviewFullscreen()
    else enterPreviewFullscreen()
  })
}
document.addEventListener('fullscreenchange', () => {
  if (previewPanelEl && document.fullscreenElement === previewPanelEl) {
    fsWentNative = true
    if (fsActive) requestAnimationFrame(() => requestAnimationFrame(fitFullscreenZoom))
  } else if (fsActive && fsWentNative) {
    // 用户按 Esc 退出浏览器全屏：同步还原页面状态与缩放
    leavePreviewFullscreen()
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && fsActive && !document.fullscreenElement) leavePreviewFullscreen()
})
window.addEventListener('resize', () => { if (fsActive) fitFullscreenZoom() })

/* ============ 预览：单独显示（独立窗口实时同步） ============ */
const previewDetachBtn = document.getElementById('previewDetach')
const detachedBanner = document.getElementById('detachedBanner')
const detachDockBtn = document.getElementById('detachDockBtn')
const PV_MSG_STATE = 'dp-preview-state'
const PV_MSG_READY = 'dp-preview-ready'
const PV_MSG_CLOSED = 'dp-preview-closed'
const PV_MSG_BEZEL = 'dp-preview-bezel'
let previewWin = null
let detachPollTimer = 0
let pvSyncTimer = 0
let pvSyncBusy = false
let pvSyncQueued = false
let pvRenderRev = 0

function previewWindowOpen() {
  return !!(previewWin && !previewWin.closed)
}

function updateDetachUI() {
  const on = previewWindowOpen()
  const ws = document.querySelector('.workspace')
  if (ws) ws.classList.toggle('preview-detached', on)
  if (detachedBanner) detachedBanner.hidden = !on
  if (previewDetachBtn) {
    previewDetachBtn.classList.toggle('is-on', on)
    previewDetachBtn.textContent = on ? '收回预览' : '单独显示'
    previewDetachBtn.title = on ? '把预览收回左侧编辑区' : '把预览放到独立窗口显示，编辑区自动铺开'
  }
}

function schedulePreviewWindowSync(delay = 120) {
  if (!previewWindowOpen()) return
  if (pvSyncTimer) clearTimeout(pvSyncTimer)
  pvSyncTimer = setTimeout(() => {
    pvSyncTimer = 0
    syncPreviewWindow()
  }, delay)
}

async function syncPreviewWindow() {
  if (!previewWindowOpen()) return
  if (pvSyncBusy) { pvSyncQueued = true; return }
  pvSyncBusy = true
  const rev = pvRenderRev
  try {
    const dataUrl = await fabricEditor.snapshotDataURL()
    if (!previewWindowOpen()) return
    const sz = (fabricEditor.getSize && fabricEditor.getSize()) || canvasSizeOf(config.layout)
    const scene = SCENES.find((s) => s.id === currentScene)
    const layout = LAYOUT_OPTIONS.find((l) => l.id === config.layout)
    const label = [scene && scene.name, layout && layout.name].filter(Boolean).join(' · ')
    previewWin.postMessage({ type: PV_MSG_STATE, dataUrl, w: sz.w, h: sz.h, label }, location.origin)
  } catch (err) {
    console.warn('独立预览同步失败：', err)
  } finally {
    pvSyncBusy = false
    if (pvRenderRev !== rev) pvSyncQueued = true
    if (pvSyncQueued) {
      pvSyncQueued = false
      schedulePreviewWindowSync(60)
    }
  }
}

function openDetachedPreview() {
  if (previewWindowOpen()) {
    try { previewWin.focus() } catch (e) { /* ignore */ }
    return
  }
  if (fsActive) leavePreviewFullscreen()
  const availW = Math.max(480, screen.availWidth || 1280)
  const availH = Math.max(600, screen.availHeight || 800)
  const w = Math.min(760, availW - 60)
  const h = Math.min(960, availH - 80)
  const left = Math.round((screen.availLeft || 0) + Math.max(0, (availW - w) / 2))
  const top = Math.round((screen.availTop || 0) + Math.max(0, (availH - h) / 2))
  const url = new URL('preview-window.html', location.href).href
  let win = null
  try {
    win = window.open(url, 'dpPreviewWindow', `popup=yes,width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=no,menubar=no,toolbar=no,location=no,status=no`)
  } catch (e) {
    win = null
  }
  if (!win) {
    alert('浏览器拦截了独立预览窗口，请允许本网站弹出窗口后重试。')
    return
  }
  previewWin = win
  try { previewWin.focus() } catch (e) { /* ignore */ }
  updateDetachUI()
  if (detachPollTimer) clearInterval(detachPollTimer)
  detachPollTimer = setInterval(() => {
    if (!previewWin || previewWin.closed) dockDetachedPreview(true)
  }, 500)
  log('预览已单独显示在独立窗口，左侧编辑区已自动铺开')
  setTimeout(() => { if (previewWindowOpen()) syncPreviewWindow() }, 220)
}

function dockDetachedPreview(fromClosed) {
  if (pvSyncTimer) { clearTimeout(pvSyncTimer); pvSyncTimer = 0 }
  pvSyncQueued = false
  if (detachPollTimer) { clearInterval(detachPollTimer); detachPollTimer = 0 }
  const win = previewWin
  const had = !!win
  previewWin = null
  if (!fromClosed && win && !win.closed) {
    try { win.close() } catch (e) { /* ignore */ }
  }
  updateDetachUI()
  if (had) {
    requestAnimationFrame(() => {
      try { fabricEditor.refresh() } catch (e) { /* ignore */ }
      if (bezelOn) syncBezelThickness()
    })
    log('预览已收回左侧编辑区')
  }
}

if (previewDetachBtn) {
  previewDetachBtn.addEventListener('click', () => {
    if (previewWindowOpen()) dockDetachedPreview(false)
    else openDetachedPreview()
  })
}
if (detachDockBtn) {
  detachDockBtn.addEventListener('click', () => dockDetachedPreview(false))
}
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin) return
  if (e.source && previewWin && e.source !== previewWin) return
  const d = e.data || {}
  if (d.type === PV_MSG_READY) {
    if (previewWindowOpen()) syncPreviewWindow()
  } else if (d.type === PV_MSG_CLOSED) {
    if (previewWin) dockDetachedPreview(true)
  }
})
window.addEventListener('beforeunload', () => {
  if (previewWindowOpen()) {
    try { previewWin.postMessage({ type: PV_MSG_CLOSED }, location.origin) } catch (e) { /* ignore */ }
  }
})

/* ============ 渲染 ============ */
function scheduleRender() {
  if (currentMode !== 'local') return
  // 用 setTimeout 而非 rAF：页面在后台标签（rAF 会被暂停）时仍能正确渲染
  if (renderTimer) clearTimeout(renderTimer)
  renderTimer = setTimeout(doRender, 16)
}

// 不受当前模式限制的立即渲染（AI 生成结果要在「AI 智能生成」页里也能上画布）
/**
 * 立即重绘一次预览（跳过去抖），用于导出前、切换布局后这类不能等下一帧的场景。
 */
async function renderNow() {
  if (renderTimer) clearTimeout(renderTimer)
  renderTimer = null
  await doRender()
}

/**
 * 真正的重绘：把 config 交给 fabric-editor 重建整棵树，并回写画布缩放。
 * @returns {Promise<void>}
 */
async function doRender() {
  try {
    await fabricEditor.render(config)
    pvRenderRev++
    if (previewWindowOpen()) schedulePreviewWindowSync(80)
  } catch (err) {
    log('渲染失败：' + (err.message || String(err)))
    console.error(err)
  }
}

// 把 config 当前值同步回左侧控件（拖拽后保持双向一致）
function syncTypoControls() {
  document.querySelectorAll('[data-typo], [data-num]').forEach((el) => {
    const key = el.dataset.typo || el.dataset.num
    const val = config.typography[key]
    if (val === undefined) return
    el.value = val
    const valNode = document.querySelector(`[data-val="${key}"]`)
    if (valNode) valNode.textContent = val
  })
  document.querySelectorAll('select[data-weight]').forEach((sel) => {
    const key = sel.dataset.weight
    const raw = config.typography[key]
    const boldKey = WEIGHT_TO_BOLD[key]
    // 老存档可能只有加粗布尔、没有字重：先按布尔推导，再兜底默认值
    const w = typeof raw === 'number' ? raw
      : (config.typography[boldKey] ? 700 : (DEFAULT_TYPOGRAPHY[key] ?? 400))
    // 只在字重档位里选最接近的一档，避免出现空白下拉
    const opts = Array.from(sel.options).map((o) => Number(o.value))
    const nearest = opts.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a), opts[0])
    sel.value = String(nearest)
  })
  if ($('#machineStyle')) $('#machineStyle').value = config.typography.machineStyle || 'solid'
  if ($('#machineColor')) $('#machineColor').value = config.typography.machineColor || '#e53e3e'
}

// 同步媒体区尺寸/位置滑块
function syncMediaControls() {
  const m = config.media || {}
  const isCover = (m.fit || 'contain') === 'cover'
  ;['width', 'height', 'x', 'y'].forEach((k) => {
    const input = document.querySelector(`input[data-media="${k}"]`)
    const cap = k[0].toUpperCase() + k.slice(1)
    // cover 时「垂直位置 Y」显示的是取景偏移
    const v = k === 'y' && isCover ? (m.offsetY || 0) : (m[k] ?? (k === 'width' ? 800 : k === 'height' ? 438 : 0))
    if (input) {
      input.value = v
      if (k === 'y') {
        input.min = isCover ? -400 : -300
        input.max = isCover ? 400 : 600
      }
    }
    const valNode = document.querySelector(`[data-val="media${cap}"]`)
    if (valNode) valNode.textContent = v
  })
  const fitSel = document.getElementById('mediaFit')
  if (fitSel) fitSel.value = m.fit || 'contain'
}

// 预览内编辑后，把全部左侧控件同步到当前 config（含基础信息与配置行）
function syncAllControls() {
  syncTypoControls()
  syncMediaControls()
  $('#roomName').value = config.roomName
  $('#subtitle').value = config.subtitle
  $('#machineNo').value = config.machineNo
  document.querySelectorAll('#itemRows tr').forEach((tr, i) => {
    const item = config.items[i]
    if (!item) return
    const textInputs = tr.querySelectorAll('input[type=text]')
    const builtin = HARDWARE_ICONS.find((h) => h.id === item.icon)
    if (textInputs[0]) textInputs[0].value = item.customIcon ? '自定义图标' : builtin ? builtin.name : item.icon
    if (textInputs[1]) textInputs[1].value = item.label
    if (textInputs[2]) textInputs[2].value = item.value
  })
}

const OFFSET_FIELDS = ['titleX', 'titleY', 'subtitleX', 'subtitleY', 'iconX', 'iconY',
  'labelX', 'labelY', 'valueX', 'valueY', 'machineX', 'machineY']
$('#resetOffset').addEventListener('click', () => {
  OFFSET_FIELDS.forEach((k) => { config.typography[k] = 0 })
  // 同时清空每个元素的独立偏移
  config.items.forEach((it) => {
    ;['icon', 'label', 'value'].forEach((p) => {
      if (it.offsets && it.offsets[p]) { it.offsets[p].x = 0; it.offsets[p].y = 0 }
    })
  })
  syncTypoControls()
  scheduleRender()
  log('已重置全部元素位置')
})

/* ============ AI 智能生成（Pollinations 免费引擎，免密钥） ============ */
/* 提示词六段式模板：主体 → 光线 → 材质细节 → 色调 → 构图 → 画质与负面
   每段固定位置、固定句式，只换「主体」和「色调」，保证同风格反复出图是“一家人” */
const AI_STYLE_RECIPES = {
  '科技感': {
    subjectTail: 'a high-end sci-fi esports lounge interior with glass partitions and brushed metal panels',
    light: 'cool cyan rim light from the left, soft blue volumetric haze, gentle falloff into shadow',
    detail: 'polished dark metal, frosted glass, thin glowing seams, faint hexagonal pattern, sparse floating dust particles',
    palette: 'deep navy #0a1428, steel blue #173056, cyan accent #4fd1ff',
    idiom: 'clean, expensive, restrained'
  },
  '霓虹赛博': {
    subjectTail: 'a futuristic gaming booth interior with vertical neon signage structures',
    light: 'magenta and cyan neon tubes as primary light, wet reflective floor bounce, soft rain haze',
    detail: 'glossy surfaces, angled neon strips, thin cables, chrome edges, drifting mist',
    palette: 'magenta #ff2d95, cyan #22d3ee, near-black #05070d',
    idiom: 'vivid, night-time, high contrast'
  },
  '极简': {
    subjectTail: 'an empty minimal interior with one wall plane and a low stone plinth',
    light: 'soft large-area daylight, near shadowless illumination, pale gradient background',
    detail: 'fine plaster texture, matte surfaces, one thin horizontal accent line, very few props',
    palette: 'off-white #f4f6f8, warm grey #d9dde3, faint ink accent #2b7de9',
    idiom: 'quiet, airy, uncluttered'
  },
  '深空星空': {
    subjectTail: 'a deep space vista with a curved station surface along the bottom edge',
    light: 'cold blue starlight from above, faint nebula glow, rim highlight along the bottom surface',
    detail: 'star field with soft bloom, layered nebula clouds, subtle metal surface reflection',
    palette: 'midnight navy #050b1c, indigo #101f45, star white #e8f1ff',
    idiom: 'vast, calm, cinematic'
  },
  '粉色卡通': {
    subjectTail: 'a cute kawaii cartoon scene: a chubby round-face white mascot wearing a big pink bow, sitting on a pale wooden deck band across the top, a pink bow umbrella and pink hydrangea bushes beside it, a strip of pale blue water with a pink lotus at the very bottom',
    light: 'no realistic lighting, only a soft flat pastel pink gradient wash',
    detail: 'solid flat color fills, thick rounded chocolate-brown outlines, tiny white dot highlights, hearts, ribbons, four-point sparkles, fluffy cartoon clouds',
    palette: 'baby pink #ffd8e4, rose pink #ff9ec4, cream #fff7fa, mint #bfe8e0, butter yellow #ffe9a8, outline brown #8a5a44',
    idiom: 'sweet, soft, playful',
    composition: 'vertical 2:3 portrait framing; mascot, umbrella, flowers and decorations packed into the top quarter and along the two side edges; the middle and lower two-thirds left as a huge empty flat pink area for typography, no clutter',
    quality: 'flat 2D vector cartoon illustration, clean crisp edges, evenly flat colors, no realistic 3D render, no photograph, no gradient shading, no text, no letters, no numbers, no watermark, no logo'
  }
}
const AI_SCENE_PROMPTS = {
  esports: 'modern esports gaming room interior',
  dining: 'elegant private dining room interior',
  hotel: 'cozy upscale hotel guest room',
  fixed: 'clean modern office meeting room interior',
  free: 'clean modern empty wall with soft light'
}
// 风格输入支持自由填写：命中内置风格就用它的配色，没命中则沿用科技感结构 + 用户原话当风格
const AI_STYLE_MATCHERS = [
  { id: '粉色卡通', test: /卡通|可爱|萌|粉色|粉|kawaii|cartoon|cute|pink|chibi/ },
  { id: '霓虹赛博', test: /霓虹|赛博|赛伯|紫|粉|cyber|neon|vapor/ },
  { id: '极简', test: /极简|简约|简洁|留白|纯白|白|minimal|simple/ },
  { id: '深空星空', test: /星空|星|宇宙|太空|深空|space|star|galaxy|cosmo/ },
  { id: '科技感', test: /科技|技术|蓝|电竞|tech|blue|sci|futur/ }
]
let aiResults = []
let aiRunning = false

function aiField(sel, fallback) {
  const el = $(sel)
  return el && el.value != null ? el.value : fallback
}

/**
 * 把「画面风格」输入映射到一套提示词配方。
 * 命中内置风格正则 → 用该风格配方；未命中 → 结构沿用科技感，把用户原话作为风格补充。
 * @param {string} raw 用户在 #aiStyle 输入框里填的内容（可空）
 * @returns {{base: string, recipe: object, custom: string}} base=命中的风格名或 '自定义'
 */
function pickStyleRecipe(raw) {
  const s = String(raw || '').trim()
  if (!s) return { base: '科技感', recipe: AI_STYLE_RECIPES['科技感'], custom: '' }
  const hit = AI_STYLE_MATCHERS.find((k) => k.test.test(s) || s === k.id)
  if (hit) return { base: hit.id, recipe: AI_STYLE_RECIPES[hit.id], custom: '' }
  // 自定义风格：结构、构图、负面都沿用科技感，用户原话作为风格补充塞进主体
  return { base: '自定义', recipe: AI_STYLE_RECIPES['科技感'], custom: s }
}

// 生成尺寸选项同时决定“出图后用在哪”：bg 背景图 / media 媒体区图 / 空值=机位图片（站位待定）
/**
 * 读取尺寸选项，同时决定「出图后用在哪」。
 * 800×1280 → 背景图；800×438 等横图 → 媒体区图；留空 → 机位图片（尺寸未定，仅站位）。
 * @returns {{target: 'bg'|'media'|'booth', width: number, height: number}}
 */
function aiSizeTarget() {
  const raw = String(aiField('#aiSize', '') || '').trim()
  if (!raw) return { target: 'booth', width: 0, height: 0 }
  const m = /(\d+)\s*[×x]\s*(\d+)/.exec(raw)
  if (!m) return { target: 'bg', width: 800, height: 1280 }
  const w = Number(m[1])
  const h = Number(m[2])
  return { target: w >= h ? 'media' : 'bg', width: w, height: h }
}

/**
 * 拼装六段式生图提示词：Subject / Lighting / Materials / Color palette / Composition / Render quality。
 * 卡通风等非写实风格会在配方里覆盖 Composition 与 Render quality（写实模板的景深/胶片颗粒会把卡通拉成 3D 玩偶）。
 * @returns {string} 可直接拼进 Pollinations URL 的英文提示词
 */
function buildAiPrompt() {
  const picked = pickStyleRecipe(aiField('#aiStyle', ''))
  const r = picked.recipe
  const userText = String(aiField('#aiPrompt', '')).trim()
  const scene = AI_SCENE_PROMPTS[currentScene] || AI_SCENE_PROMPTS.esports
  // 主体只给“空间/环境”，用户描述作为细节补充，避免模型画成海报或人物
  let subject = userText
    ? r.subjectTail + ', additional detail: ' + userText
    : r.subjectTail + (picked.base === '粉色卡通' ? '' : ', specifically ' + scene)
  if (picked.custom) subject += ', overall visual style: ' + picked.custom
  return [
    'Subject: ' + subject + '.',
    'Lighting: ' + r.light + '.',
    'Materials and micro-detail: ' + r.detail + '.',
    'Color palette: ' + r.palette + '; overall tone ' + r.idiom + '.',
    'Composition: ' + (r.composition || 'vertical 2:3 portrait framing, one-point perspective, horizon kept low, the middle third left calm and uncluttered as empty space for typography, shallow depth of field, 35mm wide angle') + '.',
    'Render quality: ' + (r.quality || 'photorealistic 3D render, ultra detailed, sharp focus, subtle film grain, no text, no letters, no numbers, no watermark, no logo, no people, no UI panels') + '.'
  ].join(' ')
}

function setAiStatus(text, kind) {
  const el = $('#aiStatus')
  if (!el) return
  el.textContent = text
  el.classList.toggle('err', kind === 'err')
  el.classList.toggle('ok', kind === 'ok')
}

function refreshAiQuota() {
  const el = $('#aiQuota')
  if (!el) return
  if (aiRunning) { el.textContent = '生成中…'; el.classList.remove('ok'); return }
  const left = waitMs()
  if (left > 0) {
    el.textContent = '还需等待 ' + Math.ceil(left / 1000) + ' 秒'
    el.classList.remove('ok')
  } else {
    el.textContent = '可立即生成'
    el.classList.add('ok')
  }
}

// 采样生成图的平均亮度（0 全黑 ~ 1 全白），用于决定文字用浅色还是深色、要不要压遮罩
function imageLuminance(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = 32
        c.height = 48
        const g = c.getContext('2d', { willReadFrequently: true })
        g.drawImage(img, 0, 0, 32, 48)
        const d = g.getImageData(0, 0, 32, 48).data
        let sum = 0
        for (let i = 0; i < d.length; i += 4) {
          sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255
        }
        resolve(sum / (d.length / 4))
      } catch (e) {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = dataUrl
  })
}

// 免费接口会在右下角打小水印，裁掉底部一条再使用
function stripWatermark(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const cut = Math.round(img.height * 0.048)
        if (cut < 8) { resolve(dataUrl); return }
        const c = document.createElement('canvas')
        c.width = img.width
        c.height = img.height - cut
        const g = c.getContext('2d')
        g.drawImage(img, 0, 0, img.width, c.height, 0, 0, img.width, c.height)
        resolve(c.toDataURL('image/png'))
      } catch (e) {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

function applyAiBackground(dataUrl) {
  curBg().enabled = true
  curBg().mode = 'image'
  curBg().image = dataUrl
  curBg().imageLum = null
  const radio = document.querySelector('input[name="bgMode"][value="image"]')
  if (radio) radio.checked = true
  if ($('#bgEnabled')) $('#bgEnabled').checked = true
  $('#bgGradientControls').hidden = true
  $('#bgSolidControls').hidden = true
  $('#bgImageControls').hidden = false
  updateBgImagePreview()
  applyBgEnabledUI()
  renderNow()
  refreshLayoutThumbs()
  // 亮度算出来后重渲染一次，让文字颜色/遮罩跟着图片明暗走
  imageLuminance(dataUrl).then((lum) => {
    if (lum == null) return
    curBg().imageLum = Number(lum.toFixed(3))
    renderNow()
    refreshLayoutThumbs()
  })
}

// 生成图用到媒体区（上媒体下配置布局的图片位，默认 800×438）
function applyAiMedia(dataUrl) {
  if (!config.media) config.media = { type: null, src: null, cover: null }
  config.media.type = 'image'
  config.media.src = dataUrl
  config.media.cover = dataUrl
  config.media.fit = 'cover'
  config.media.offsetY = 0
  renderNow()
  syncMediaControls()
  refreshLayoutThumbs()
}
/**
 * 把一张出图结果挂到结果列表，供用户二次选用。
 * @param {string} dataUrl 图片 dataURL
 * @param {number} seed 实际使用的随机种子（同 prompt + 同 seed 可复现）
 * @param {'bg'|'media'|'booth'} target 该图的用途，决定按钮文案与落图位置
 */
function addAiResult(dataUrl, seed, target) {
  const grid = $('#aiResults')
  if (!grid) return
  const useLabel = target === 'media' ? '用作媒体图' : '用作背景'
  const card = document.createElement('div')
  card.className = 'ai-card' + (aiResults.length === 0 ? ' active' : '')
  card.innerHTML =
    '<img src="' + dataUrl + '" alt="AI 图"><div class="ai-card-btns">' +
    '<button type="button" class="btn btn-outline btn-sm" data-act="use">' + useLabel + '</button>' +
    '<button type="button" class="btn btn-outline btn-sm" data-act="dl">下载</button></div>' +
    (seed ? '<div class="ai-card-seed">seed ' + seed + '（填回随机种子可复现）</div>' : '')
  card.querySelector('[data-act="use"]').addEventListener('click', () => {
    if (target === 'media') applyAiMedia(dataUrl)
    else applyAiBackground(dataUrl)
    grid.querySelectorAll('.ai-card').forEach((c) => c.classList.toggle('active', c === card))
    log(target === 'media' ? '已使用这张 AI 图片作为媒体区图' : '已使用这张 AI 背景')
  })
  card.querySelector('[data-act="dl"]').addEventListener('click', () => {
    downloadDataUrl(dataUrl, 'AI图-' + Date.now() + '.png')
    log('已下载 AI 图片')
  })
  grid.appendChild(card)
  aiResults.push(dataUrl)
}

/**
 * 点击「生成」的完整流程：校验参数 → 按尺寸出图 → 落图（背景/媒体区）→ 记录到结果列表。
 * 出错只更新状态条，不抛到页面外，避免一次失败把整个面板状态打乱。
 * @returns {Promise<void>}
 */
async function runAiGenerate() {
  if (aiRunning) return
  const btn = $('#aiGenBg')
  const count = Math.min(3, Math.max(1, Number(aiField('#aiCount', 1)) || 1))
  const seedRaw = String(aiField('#aiSeed', '')).replace(/[^0-9]/g, '')
  const seed = seedRaw ? Number(seedRaw) : null
  const size = aiSizeTarget()
  if (size.target === 'booth') {
    setAiStatus('机位图片的尺寸还没定，这一项先留空站位；请选「背景图」或「媒体区图」再生成。', 'err')
    return
  }
  const prompt = buildAiPrompt()
  window.__aiLastPrompt = prompt // 便于核对/复现：控制台可看到实际发出的提示词
  aiRunning = true
  aiResults = []
  $('#aiResults').innerHTML = ''
  if (btn) { btn.disabled = true; btn.textContent = '生成中…' }
  refreshAiQuota()
  try {
    for (let i = 0; i < count; i++) {
      setAiStatus('正在生成第 ' + (i + 1) + '/' + count + ' 张（' + size.width + '×' + size.height + '）…')
      const r = await generateImage({
        prompt,
        width: size.width,
        height: size.height,
        seed: seed ? seed + i : null,
        model: aiField('#aiModel', 'flux'),
        onStatus: (t) => {
          if (!aiRunning) return
          const left = waitMs()
          if (left > 2000) setAiStatus(t + '（' + Math.ceil(left / 1000) + ' 秒）')
          else setAiStatus(t)
        },
        onCountdown: (left) => {
          if (aiRunning && left > 0) setAiStatus('免费额度冷却中：' + Math.ceil(left / 1000) + ' 秒后自动生成…')
        }
      })
      const clean = await stripWatermark(r.dataUrl)
      addAiResult(clean, r.seed, size.target)
      if (i === 0) {
        if (size.target === 'media') applyAiMedia(clean)
        else applyAiBackground(clean)
      }
      refreshAiQuota()
    }
    setAiStatus('已生成 ' + count + ' 张（' + size.width + '×' + size.height + '），点缩略图下方按钮可换用其他结果。', 'ok')
    log('AI 图片生成完成：' + prompt.slice(0, 36) + '…')
  } catch (err) {
    const msg = err && err.message ? err.message : String(err)
    setAiStatus('生成失败：' + msg, 'err')
    log('AI 生成失败：' + msg)
  } finally {
    aiRunning = false
    if (btn) btn.disabled = false
    syncAiSizeUI()
    refreshAiQuota()
  }
}

// 尺寸选项决定按钮文案/可用状态：机位图片暂时只占位，尺寸待定不能生成
function syncAiSizeUI() {
  const btn = $('#aiGenBg')
  if (!btn) return
  const t = aiSizeTarget()
  if (aiRunning) return
  if (t.target === 'booth') {
    btn.disabled = true
    btn.textContent = '机位图片尺寸待定'
    setAiStatus('机位图片的尺寸还没定，这一项先留空站位；选「背景图」或「媒体区图」再生成。')
    return
  }
  btn.disabled = false
  btn.textContent = t.target === 'media' ? '生成 AI 媒体图' : '生成 AI 背景'
  setAiStatus('免费引擎 Pollinations：无需密钥，每 45 秒可生成 1 张（' + t.width + '×' + t.height + '）。')
}

function setupAIGen() {
  const btn = $('#aiGenBg')
  if (!btn) return
  btn.addEventListener('click', runAiGenerate)
  if ($('#aiSize')) $('#aiSize').addEventListener('change', syncAiSizeUI)
  syncAiSizeUI()
  // 填了房间名就把场景词带进提示词，减少来回改
  const nameEl = $('#roomName')
  if (nameEl) {
    nameEl.addEventListener('change', () => {
      const p = $('#aiPrompt')
      if (p && !p.value.trim()) p.placeholder = '描述画面，如：' + (nameEl.value || '电竞包间') + '的科技风背景，中间留白放文字'
    })
  }
  refreshAiQuota()
  setInterval(refreshAiQuota, 1000)
}

/* ============ 导出 PNG（第 5 步右下角「下载图片」） ============ */
function currentExportInfo() {
  const sz = canvasSizeOf(config.layout)
  // 整幅底图版式的主名称在画布元素里（不在基础信息里），导出文件名按它来
  const bgName = isBgLayout(config.layout)
    ? (bgPageOf(config).find((e) => e.type === 'text' && /-name$/.test(String(e.id))) || {}).text
    : null
  const title = bgName || config.roomName || '门牌'
  return { w: sz.w, h: sz.h, title, fileName: `${title}-${sz.w}x${sz.h}.png` }
}

async function exportCurrentPng() {
  try {
    const blob = await fabricEditor.exportBlob()
    const info = currentExportInfo()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = info.fileName
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    log('已导出 PNG：' + a.download)
  } catch (err) {
    log('导出失败：' + (err.message || String(err)))
    console.error(err)
  }
}

// 第 5 步「输出设置」：刷新文件预览与导出前确认清单
function updateOutSummary() {
  const info = currentExportInfo()
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text }
  setText('outFileName', info.fileName)
  setText('outFileMeta', `${info.w} × ${info.h} 像素 · PNG`)
  const scene = SCENES.find((s) => s.id === currentScene) || {}
  setText('outCheckScene', scene.name || currentScene || '—')
  setText('outCheckName', info.title || '未命名门牌')
  setText('outCheckSize', `${info.w} × ${info.h} · ${info.w >= info.h ? '横版' : '竖版'}`)
  setText('outCheckItems', `${(config.items || []).length} 行`)
}

/* 第 5 步：存为门店模板（存当前的布局 / 主题 / 全部内容） */
const saveTplBtn = document.getElementById('saveTplBtn')
if (saveTplBtn) {
  saveTplBtn.addEventListener('click', async () => {
    const oldText = saveTplBtn.textContent
    try {
      const sceneName = (SCENES.find((s) => s.id === currentScene) || {}).name || currentScene
      const defName = (config.roomName ? config.roomName : sceneName) + '门牌'
      const name = window.prompt('模板名称（出现在「模板库」里）', defName)
      if (name === null) return
      saveTplBtn.disabled = true
      saveTplBtn.textContent = '正在保存…'
      const tpl = await window.DP.Templates.save({
        name: String(name || defName).slice(0, 24),
        scene: currentScene,
        layout: config.layout,
        theme: config.themeId,
        config: structuredClone(config),
        thumb: previewThumb()
      })
      log('已存为门店模板：' + tpl.name)
      if (window.DP_PAGES) window.DP_PAGES.refreshTemplates()
    } catch (err) {
      log('保存模板失败：' + (err.message || String(err)))
      alert('保存模板失败：' + (err.message || String(err)))
    } finally {
      saveTplBtn.textContent = oldText
      saveTplBtn.disabled = !window.DP.Auth.can('save')
    }
  })
}

/* 取当前预览的缩略图（给模板库卡片用），失败返回空串 */
function previewThumb() {
  try {
    const src = document.querySelector('#previewHost canvas')
    if (!src) return ''
    const w = 260
    const h = Math.round(w * src.height / src.width)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    c.getContext('2d').drawImage(src, 0, 0, w, h)
    return c.toDataURL('image/jpeg', 0.72)
  } catch (e) { return '' }
}

/* ============ 图片合成（基础网格拼接） ============ */
const composeImages = []
$('#composePick').addEventListener('change', (e) => {
  Array.from(e.target.files).forEach((file) => {
    composeImages.push({ name: file.name, url: URL.createObjectURL(file) })
  })
  renderComposeThumbs()
})
function renderComposeThumbs() {
  const grid = $('#composeGrid')
  grid.querySelectorAll('.compose-thumb').forEach((n) => n.remove())
  composeImages.forEach((img) => {
    const d = document.createElement('div')
    d.className = 'compose-thumb'
    d.innerHTML = `<img src="${img.url}" alt="">`
    grid.appendChild(d)
  })
}
$('#composeRun').addEventListener('click', () => {
  if (composeImages.length < 2) return log('请至少选择 2 张图片')
  log(`已载入 ${composeImages.length} 张素材，网格合成布局将在下一步实现`)
})

/* ============ 页面路由（顶部五项导航） ============ */
let offlineTool = null
let currentPage = 'template'
const PAGE_TITLE = { template: '模板制作', library: '素材库', templates: '模板库', tools: '素材工具', logs: '操作日志', accounts: '账号管理', tutorial: '使用教程' }
const PAGE_PANEL = {
  templates: '#panel-templates',
  tools: '#panel-tools',
  logs: '#panel-logs',
  accounts: '#panel-accounts',
  tutorial: '#panel-tutorial'
}

function switchView(page) {
  const workspaceEl = document.querySelector('.workspace')
  const topbar = document.getElementById('topbar')
  const wizardBar = document.getElementById('wizardBar')
  if (page !== 'template' && page !== 'library' && previewWindowOpen()) dockDetachedPreview(false)
  document.querySelectorAll(
    '#panel-local,#panel-compose,#panel-library,#panel-templates,#panel-tools,#panel-logs,#panel-accounts,#panel-tutorial,' +
    '#panel-resize,#panel-watermark,#panel-video,.preview-panel'
  ).forEach((p) => p.classList.add('hidden'))
  const entry = document.getElementById('sceneEntry')
  if (entry) entry.hidden = true
  workspaceEl.hidden = false
  currentPage = page

  if (page === 'template' || page === 'library') {
    workspaceEl.classList.remove('tool-view')
    workspaceEl.classList.toggle('lib-view', page === 'library')
    document.getElementById(page === 'template' ? 'panel-local' : 'panel-library').classList.remove('hidden')
    document.querySelector('.preview-panel').classList.remove('hidden')
    if (topbar) topbar.style.display = ''
    if (wizardBar) wizardBar.style.display = page === 'template' ? '' : 'none'
    requestAnimationFrame(() => requestAnimationFrame(() => {
      setTimeout(() => { try { fabricEditor.refresh() } catch (e) {} }, 120)
    }))
  } else if (PAGE_PANEL[page]) {
    workspaceEl.classList.add('tool-view')
    workspaceEl.classList.remove('lib-view')
    const el = document.querySelector(PAGE_PANEL[page])
    if (el) el.classList.remove('hidden')
    if (topbar) topbar.style.display = 'none'
    if (wizardBar) wizardBar.style.display = 'none'
  }
  document.dispatchEvent(new CustomEvent('dp:page', { detail: { page } }))
  document.body.classList.toggle('page-mode', page !== 'template' && page !== 'library')
}


/* ============ 设置：门牌后台登录 / 插入官方模板 ============ */
const ESL_SESSION_KEY = 'esl_platform_session_v1'
const SCENE_BIZ_TYPE = { esports: 'internet_bar', dining: 'restaurant_box', hotel: 'hotel_room', fixed: 'fixed_plate', free: 'fixed_plate' }
function loadEslSession() {
  try {
    const s = JSON.parse(localStorage.getItem(ESL_SESSION_KEY) || 'null')
    return s && s.token ? s : null
  } catch (e) { return null }
}
function saveEslSession(s) {
  try { localStorage.setItem(ESL_SESSION_KEY, JSON.stringify(s)) } catch (e) { /* ignore */ }
}
function clearEslSession() {
  try { localStorage.removeItem(ESL_SESSION_KEY) } catch (e) { /* ignore */ }
}

function renderEslStatus() {
  const el = document.getElementById('eslStatus')
  if (!el) return
  const s = loadEslSession()
  if (!s) {
    el.className = 'esl-status'
    el.textContent = '未连接'
    return
  }
  el.className = 'esl-status ok'
  el.innerHTML = '已登录：<b>' + escHtml(s.username) + '</b> · ' + escHtml(s.baseUrl) +
    '<br><span class="esl-token">token ' + escHtml(String(s.token).slice(0, 26)) + '…</span>'
}

function setupSettings() {
  const baseInput = $('#eslBaseUrl')
  const userInput = $('#eslUsername')
  const pwdInput = $('#eslPassword')
  const loginBtn = $('#eslLoginBtn')
  const logoutBtn = $('#eslLogoutBtn')
  if (!baseInput || !loginBtn) return

  const s = loadEslSession()
  if (s) {
    baseInput.value = s.baseUrl || ''
    userInput.value = s.username || ''
  } else {
    baseInput.value = ''
  }
  const bizSel = $('#eslBizType')
  if (bizSel) bizSel.value = SCENE_BIZ_TYPE[currentScene] || 'internet_bar'
  renderEslStatus()

  loginBtn.addEventListener('click', async () => {
    const baseUrl = baseInput.value.trim()
    const username = userInput.value.trim()
    const password = pwdInput.value
    if (!baseUrl || !username || !password) {
      log('请先填写平台地址、账号和密码')
      const el = document.getElementById('eslStatus')
      if (el) {
        el.className = 'esl-status err'
        el.textContent = !baseUrl ? '请先填写平台地址' : '请填写账号和密码'
      }
      return
    }
    const oldText = loginBtn.textContent
    loginBtn.disabled = true
    loginBtn.textContent = '登录中…'
    const st = document.getElementById('eslStatus')
    if (st) { st.className = 'esl-status'; st.textContent = '正在连接 ' + baseUrl + ' …' }
    try {
      const resp = await fetch('/local-api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl, username, password })
      })
      const json = await resp.json()
      if (!json.ok || !json.token) throw new Error(json.message || '登录失败：未获取到 token')
      const session = { baseUrl, username, token: json.token, cookie: json.cookie || '', loginAt: Date.now() }
      saveEslSession(session)
      pwdInput.value = ''
      renderEslStatus()
      log('门牌后台登录成功：' + username)
    } catch (err) {
      const msg = err && err.message ? err.message : String(err)
      if (st) { st.className = 'esl-status err'; st.textContent = '登录失败：' + msg }
      log('登录失败：' + msg)
    } finally {
      loginBtn.disabled = false
      loginBtn.textContent = oldText
    }
  })

  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      clearEslSession()
      pwdInput.value = ''
      renderEslStatus()
      log('已退出门牌后台登录')
    })
  }
}

function setEslInsertHint(text, kind) {
  const el = document.getElementById('eslInsertHint')
  if (!el) return
  el.textContent = text
  el.className = 'hint' + (kind === 'ok' ? ' hint-ok' : kind === 'err' ? ' hint-err' : '')
}

function setupEslInsert() {
  const btn = document.getElementById('eslInsertBtn')
  if (!btn) return
  btn.addEventListener('click', async () => {
    const session = loadEslSession()
    if (!session) {
      log('请先在「设置」里登录门牌后台')
      setEslInsertHint('请先在「设置」里登录门牌后台', 'err')
      const nav = document.querySelector('.nav-item[data-nav="settings"]')
      if (nav) nav.click()
      return
    }
    const canvas = fabricEditor.getCanvas()
    if (!canvas) {
      log('预览尚未初始化，暂时无法上传')
      return
    }
    if (isLandscapeLayout(config.layout)) {
      // 官方模板库按平台 800×1280 竖屏规格生成底板，横屏成品无法直接套用
      log('横屏布局暂不支持上传官方模板')
      setEslInsertHint('横屏布局暂不支持上传官方模板：平台模板规格为 800×1280 竖屏', 'err')
      return
    }
    const category = (($('#eslCategory') && $('#eslCategory').value.trim()) || '官方模板')
    const businessType = ($('#eslBizType') && $('#eslBizType').value) || SCENE_BIZ_TYPE[currentScene] || 'internet_bar'
    const tplName = ($('#eslTplName') && $('#eslTplName').value.trim()) || ''
    const oldText = btn.textContent
    btn.disabled = true
    btn.textContent = '上传中…'
    setEslInsertHint('正在生成预览图与底板图，并上传到门牌后台…')
    try {
      // 1) 导出完整成品图（含文字）与纯底板图（背景/图标/装饰）
      const { full, bg } = exportTemplateImages(canvas)
      const stamp = Date.now()
      log('正在上传预览图…')
      const previewUrl = await uploadImage({ session, dataUrl: full, filename: 'template_preview_' + stamp + '.png' })
      log('正在上传底板图…')
      const bgUrl = await uploadImage({ session, dataUrl: bg, filename: 'template_bg_' + stamp + '.png' })

      // 2) 底板图 + 文本元素组成官方 child_list
      const childList = buildChildList(canvas, { bgUrl })
      const payload = buildTemplatePayload({
        config, childList, name: tplName, category, businessType, previewImage: previewUrl
      })
      const res = await pushOfficialTemplate({ session, payload })
      log('已插入官方模板：' + payload.templateName + '（底板 + ' + (childList.length - 1) + ' 个文本）' + (res.message ? ' · ' + res.message : ''))
      setEslInsertHint('已插入官方模板「' + payload.templateName + '」：底板 + ' + (childList.length - 1) + ' 个文本', 'ok')
    } catch (err) {
      const msg = err && err.message ? err.message : String(err)
      if (/认证失败|401|Unauthorized|token/i.test(msg)) {
        clearEslSession()
        renderEslStatus()
        log('插入官方模板失败：登录已过期，请到「设置」重新登录')
        setEslInsertHint('登录已过期，请到「设置」重新登录后再试', 'err')
        const nav = document.querySelector('.nav-item[data-nav="settings"]')
        if (nav) nav.click()
      } else {
        log('插入官方模板失败：' + msg)
        setEslInsertHint('插入失败：' + msg, 'err')
      }
    } finally {
      btn.disabled = false
      btn.textContent = oldText
    }
  })
}

/* ============ 左侧面板宽度拖拽 ============ */
function setupPanelResize() {
  const resizer = document.getElementById('panelResizer')
  if (!resizer) return
  let dragging = false
  let startX = 0
  let startW = 0
  let panelEl = null
  let raf = 0

  const refreshPreview = () => {
    if (raf) return
    raf = requestAnimationFrame(() => {
      raf = 0
      try { fabricEditor.refresh() } catch (e) {}
    })
  }

  resizer.addEventListener('mousedown', (e) => {
    panelEl = Array.from(document.querySelectorAll('.config-panel')).find((p) => !p.classList.contains('hidden'))
    if (!panelEl) return
    dragging = true
    startX = e.clientX
    startW = panelEl.getBoundingClientRect().width
    resizer.classList.add('dragging')
    e.preventDefault()
  })

  document.addEventListener('mousemove', (e) => {
    if (!dragging || !panelEl) return
    const w = Math.min(620, Math.max(320, startW + (e.clientX - startX)))
    panelEl.style.width = w + 'px'
    panelEl.style.maxWidth = 'none'
    refreshPreview()
  })

  document.addEventListener('mouseup', () => {
    if (!dragging) return
    dragging = false
    resizer.classList.remove('dragging')
    panelEl = null
    refreshPreview()
  })
}

/* ============ 模板制作：五步引导（替代原先 7 个平级 tab） ============ */
const WIZ_STEPS = [
  { key: 'layout', name: '选择版式', desc: '先挑一套版式，门牌的信息结构就定下来了；右上角可切横屏 / 竖屏。顶部切到「自由编辑」可直接从空白画布开始。', match: ['布局模板', '自由编辑'] },
  { key: 'style', name: '配色与背景', desc: '灯效主题 + 背景二选一；勾「背景图」后点「打开素材库选背景」挑底图，想要独一无二的底图可以用 AI 生成。', match: ['风格与配色', '背景设置'], ai: true },
  { key: 'content', name: '填写内容', desc: '房间名可留空，机位号与配置行按实际填；超过 6 行会自动缩字。', match: ['基础信息', '配置行管理'] },
  { key: 'typo', name: '微调排版', desc: '先去上面「装饰素材」挑线条、纹理、机位牌、框框、纹样，再按需调字号、间距、颜色；不想调直接下一步。', match: ['排版调整'] },
  { key: 'output', name: '生成素材', desc: '点右下角「下载图片」保存 PNG，也可存为门店模板复用。', match: ['输出设置', '导出前确认'] }
]
let wizardStep = 0
let wizardGo = () => {}

function setupWizard() {
  const panel = document.getElementById('panel-local')
  if (!panel) return
  const scroller = panel.querySelector('.panel-scroll')
  if (!scroller) return
  const cards = Array.from(scroller.querySelectorAll(':scope > .card'))
  const used = new Set()
  const stepOfCard = new Map()

  const bar = document.getElementById('stepList')
  if (bar) bar.innerHTML = ''

  const panes = WIZ_STEPS.map((step, i) => {
    const pane = document.createElement('div')
    pane.className = 'step-pane'
    pane.dataset.step = String(i)
    const head = document.createElement('div')
    head.className = 'step-pane-head'
    head.innerHTML = '<span class="step-chip">第 ' + (i + 1) + ' 步</span>' +
      '<h2>' + step.name + '</h2><p>' + step.desc + '</p>'
    pane.appendChild(head)
    scroller.appendChild(pane)
    step.cards = []
    return pane
  })

  // 按卡片标题归位，保持原有顺序：先按步骤顺序收集
  WIZ_STEPS.forEach((step, si) => {
    step.match.forEach((title) => {
      cards.forEach((card) => {
        if (used.has(card)) return
        const h = card.querySelector('h3')
        if (h && h.textContent.trim().indexOf(title) === 0) {
          used.add(card)
          panes[si].appendChild(card)
          step.cards.push(card)
          stepOfCard.set(card, si)
        }
      })
    })
  })

  // AI 生图并到第 2 步（配色与背景）
  const aiPanel = document.getElementById('panel-ai')
  if (aiPanel && WIZ_STEPS[1].ai) {
    Array.from(aiPanel.querySelectorAll(':scope > .card')).forEach((card) => {
      panes[1].appendChild(card)
      used.add(card)
      stepOfCard.set(card, 1)
    })
    aiPanel.remove()
  }

  // 素材库统一收进右侧「素材抽屉」：日常步骤里只留一个入口，素材一多也不挤在窄侧栏里翻
  const libSection = document.getElementById('panel-library')
  const assetBody = document.getElementById('assetBody')
  if (libSection && assetBody) {
    const bgPane = document.getElementById('libPaneBg')
    if (bgPane) assetBody.appendChild(bgPane)
    const libTabs = document.getElementById('libTabs')
    const assetTabs = document.getElementById('assetTabs')
    if (libTabs && assetTabs) assetTabs.appendChild(libTabs)
    ;['libPaneLine', 'libPaneTexture', 'libPaneBooth', 'libPaneFrame', 'libPaneOrnament'].forEach((id) => {
      const p = document.getElementById(id)
      if (p) assetBody.appendChild(p)
    })
    libSection.remove()

    // 第 4 步：装饰素材只留一排入口按钮，点开抽屉挑
    const decoCard = document.createElement('div')
    decoCard.className = 'card deco-card'
    decoCard.id = 'decoDock'
    decoCard.innerHTML = '<h3>装饰素材</h3>' +
      '<p class="hint">线条、纹理、机位牌、框框、纹样都在素材抽屉里。点下面按钮打开，点一下应用（线条类是换标题下的分隔线），也能把素材拖到右侧预览的指定位置。</p>'
    const btnRow = document.createElement('div')
    btnRow.className = 'deco-btns'
    btnRow.id = 'decoBtnRow'
    decoCard.appendChild(btnRow)
    panes[3].insertBefore(decoCard, panes[3].children[1] || null)
    stepOfCard.set(decoCard, 3)
    renderDecoButtons()
  }

  // 没归到步骤里的卡片兜底放到第 5 步，避免丢控件
  cards.forEach((card) => {
    if (!used.has(card)) {
      panes[4].appendChild(card)
      stepOfCard.set(card, 4)
    }
  })

  // 步骤条
  if (bar) {
    WIZ_STEPS.forEach((step, i) => {
      const li = document.createElement('li')
      li.className = 'step-item'
      li.innerHTML = '<span class="step-idx">' + (i + 1) + '</span>' +
        '<span class="step-name">' + step.name + '</span>'
      li.addEventListener('click', () => goStep(i))
      bar.appendChild(li)
    })
  }

  // 底部操作条
  const foot = document.createElement('div')
  foot.className = 'wizard-foot'
  foot.innerHTML =
    '<button type="button" class="btn btn-ghost" id="wizPrev">上一步</button>' +
    '<span class="wizard-pos" id="wizPos">第 1 / 5 步</span>' +
    '<button type="button" class="btn btn-outline" id="wizNext">下一步</button>' +
    '<button type="button" class="btn btn-primary" id="wizDone">' +
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>' +
    '下载图片</button>'
  panel.appendChild(foot)

  let stepAnimTimer = 0
  function goStep(i) {
    const n = WIZ_STEPS.length
    const target = Math.max(0, Math.min(n - 1, Number(i) || 0))
    const dir = target === wizardStep ? 0 : target > wizardStep ? 1 : -1
    wizardStep = target
    // 先归位滚动条，再播入场动画，避免新旧内容高度差造成跳动
    scroller.scrollTop = 0
    panes.forEach((p, j) => {
      const isActive = j === wizardStep
      p.classList.remove('step-in-forward', 'step-in-back')
      p.hidden = !isActive
      if (isActive && dir !== 0) {
        void p.offsetWidth   // 强制重排，保证同一步反复进出也能重新触发动画
        p.classList.add(dir > 0 ? 'step-in-forward' : 'step-in-back')
      }
    })
    clearTimeout(stepAnimTimer)
    stepAnimTimer = setTimeout(() => {
      panes.forEach((p) => p.classList.remove('step-in-forward', 'step-in-back'))
    }, 760)
    if (bar) {
      Array.from(bar.children).forEach((li, j) => {
        li.classList.toggle('active', j === wizardStep)
        li.classList.toggle('done', j < wizardStep)
      })
    }
    const pos = document.getElementById('wizPos')
    if (pos) {
      pos.textContent = '第 ' + (wizardStep + 1) + ' / ' + n + ' 步'
      pos.classList.remove('bump')
      void pos.offsetWidth
      pos.classList.add('bump')
    }
    const prev = document.getElementById('wizPrev')
    if (prev) prev.disabled = wizardStep === 0
    const next = document.getElementById('wizNext')
    if (next) next.hidden = wizardStep === n - 1
    const done = document.getElementById('wizDone')
    if (done) done.hidden = wizardStep !== n - 1
    if (wizardStep === n - 1) updateOutSummary()
    scroller.scrollTop = 0
  }
  wizardGo = goStep

  document.getElementById('wizPrev').addEventListener('click', () => goStep(wizardStep - 1))
  // 房间名为选填项，可直接进入下一步 / 下载图片
  document.getElementById('wizNext').addEventListener('click', () => goStep(wizardStep + 1))
  document.getElementById('wizDone').addEventListener('click', () => exportCurrentPng())

  // 供画布交互（如点击媒体区）从外部跳步
  panel._activateTab = (i) => {
    const card = cards[i]
    const si = card && stepOfCard.has(card) ? stepOfCard.get(card) : 0
    goStep(si)
  }
  panel._cards = cards
  panel._stepOfCard = stepOfCard
  goStep(0)
}

/* 装饰素材：选择条（线条 / 纹理 / 机位 / 框框 / 纹样），放在第 4 步「微调排版」里 */
// 背景图独立成第 2 步的「背景图片库」；配置图标走每行的「素材库」弹窗，这里不再重复列
// 素材类目按场景归属：网吧电竞 5 类全有；餐饮 / 酒店 / 办公室会议门牌只留「纹样素材」；自由编辑 5 类全有
const LIB_PANES = [
  { id: 'line', name: '线条素材', sel: '#libPaneLine', scenes: ['esports', 'free'] },
  { id: 'texture', name: '纹理素材', sel: '#libPaneTexture', scenes: ['esports', 'free'] },
  { id: 'booth', name: '机位素材', sel: '#libPaneBooth', scenes: ['esports', 'free'] },
  { id: 'frame', name: '框框素材', sel: '#libPaneFrame', scenes: ['esports', 'free'] },
  { id: 'ornament', name: '纹样素材', sel: '#libPaneOrnament', scenes: ['dining', 'hotel', 'fixed', 'free'] }
]
let libActivePane = 'line'

// 第 4 步的装饰素材入口按钮：随场景可用类目重建
function renderDecoButtons() {
  const row = document.getElementById('decoBtnRow')
  if (!row) return
  row.innerHTML = ''
  LIB_PANES.filter((p) => p.scenes.includes(currentScene)).forEach((p) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'deco-btn'
    b.dataset.pane = p.id
    b.innerHTML = '<span>' + p.name.replace('素材', '') + '</span><small>打开挑选</small>'
    b.addEventListener('click', () => openAssets('deco', p.id))
    row.appendChild(b)
  })
}

function setupLibTabs() {
  const bar = document.getElementById('libTabs')
  if (!bar) return
  const all = LIB_PANES.map((p) => ({ id: p.id, name: p.name, el: document.querySelector(p.sel), scenes: p.scenes }))
  // 只看当前场景允许的类目；其余 pane 先全部收起
  const panes = all.filter((p) => p.scenes.includes(currentScene))
  all.forEach((p) => { if (p.el) p.el.style.display = 'none' })
  bar.innerHTML = ''
  let activeIdx = panes.findIndex((p) => p.id === libActivePane)
  if (activeIdx < 0) activeIdx = 0
  panes.forEach((p, i) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.dataset.pane = p.id
    btn.textContent = p.name
    if (i === activeIdx) btn.classList.add('active')
    btn.addEventListener('click', () => activate(i))
    bar.appendChild(btn)
  })
  function activate(i) {
    libActivePane = panes[i].id
    bar.querySelectorAll('button').forEach((b, j) => b.classList.toggle('active', j === i))
    all.forEach((p) => { if (p.el) p.el.style.display = 'none' })
    if (panes[i].el) panes[i].el.style.display = ''
  }
  if (panes[activeIdx] && panes[activeIdx].el) panes[activeIdx].el.style.display = ''
  libActivePane = panes[activeIdx] ? panes[activeIdx].id : null
}

function renderIconLib() {
  const grid = document.getElementById('iconLibGrid')
  if (!grid || grid.dataset.ready === '1') return
  grid.dataset.ready = '1'
  HARDWARE_ICONS.forEach((ic) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'icon-lib-item'
    btn.title = ic.name
    const svg = hardwareIconSvg(ic.id, { size: 30, color: '#2b7de9', variant: 'line', cutout: '#ffffff' })
    btn.innerHTML = '<span class="icon-lib-thumb">' + svg + '</span><span class="icon-lib-name">' + ic.name + '</span>'
    btn.addEventListener('click', () => {
      const idx = Math.min(Math.max(0, activeRowIndex), Math.max(0, (config.items || []).length - 1))
      if (config.items && config.items[idx]) {
        config.items[idx].icon = ic.id
        config.items[idx].customIcon = null
        scheduleRender()
        log('已替换第 ' + (idx + 1) + ' 行图标：' + ic.name)
      }
    })
    grid.appendChild(btn)
  })
}

/* ============ 素材页：纹样素材（点击 / 拖到画布生成可缩放、可改色的线条纹样） ============ */
const ORNAMENT_DEFAULT_COLOR = { dining: '#e6c07a', hotel: '#dcb87e', fixed: '#e6c98c', free: '#c9a44f' }

function addOrnament(ornamentId, pt) {
  if (!blankLayoutNow()) return
  if (!ornamentName(ornamentId)) return
  const sz = canvasSizeOf(config.layout)
  const size = Math.round(Math.min(180, Math.max(84, sz.w * 0.12)))
  const el = freeDefault('icon')
  el.iconId = ornamentId
  el.iconVariant = 'line'
  el.fill = 'none'               // 不加方块底，线条纹样直接浮在底图上
  el.radius = 0
  el.iconColor = ORNAMENT_DEFAULT_COLOR[currentScene] || '#c9a44f'
  el.size = size
  if (pt) {
    el.x = Math.round(Math.max(0, Math.min(sz.w - size, pt.x - size / 2)))
    el.y = Math.round(Math.max(0, Math.min(sz.h - size, pt.y - size / 2)))
  } else {
    // 连续加纹样时依次下移一点，避免全叠在同一处
    const n = freeList().filter((e) => e.type === 'icon' && /^orn-/.test(e.iconId || '')).length
    el.x = Math.round((sz.w - size) / 2 + (n % 2 ? 12 : 0))
    el.y = Math.max(20, Math.min(sz.h - size - 20, Math.round(sz.h * 0.66) + (n % 4) * 40))
  }
  pushFreeElement(el)
  log('已添加纹样：' + ornamentName(ornamentId) + '（可拖动缩放，颜色在属性面板改）')
}

function renderOrnamentLib() {
  const grid = document.getElementById('ornamentLibGrid')
  if (!grid || grid.dataset.ready === '1') return
  grid.dataset.ready = '1'
  ORNAMENTS.forEach((o) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'icon-lib-item'
    btn.draggable = true
    btn.title = '点击或拖到画布添加：' + o.name + '（' + o.tag + '）'
    btn.innerHTML = '<span class="icon-lib-thumb">' + ornamentSvg(o.id, { size: 30, color: '#8a6c33' }) + '</span>' +
      '<span class="icon-lib-name">' + o.name + '</span>'
    btn.addEventListener('click', () => addOrnament(o.id))
    btn.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer) return
      e.dataTransfer.effectAllowed = 'copy'
      e.dataTransfer.setData('application/x-banjin-ornament', o.id)
      e.dataTransfer.setData('text/plain', o.id)
    })
    grid.appendChild(btn)
  })
}

/* ============ 素材页：线条素材（点击改分隔线 / 拖到画布生成独立线） ============ */
const LINE_STYLES = [
  { id: 'accent', name: '主题渐变线', cls: 'line-accent' },
  { id: 'solid', name: '实线', cls: 'line-solid' },
  { id: 'thick', name: '粗线', cls: 'line-thick' },
  { id: 'dashed', name: '虚线', cls: 'line-dashed' }
]

function renderLineLib() {
  const grid = document.getElementById('lineLibGrid')
  if (!grid || grid.dataset.ready === '1') return
  grid.dataset.ready = '1'
  LINE_STYLES.forEach((s) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'line-lib-item' + (s.id === (config.lineStyle || 'accent') ? ' active' : '')
    btn.draggable = true
    btn.title = '点击替换标题下的分隔线；也可以直接拖到右侧画布上'
    btn.innerHTML = '<span class="line-preview ' + s.cls + '"></span><span class="line-lib-name">' + s.name + '</span>'
    btn.addEventListener('click', () => {
      config.lineStyle = s.id
      grid.querySelectorAll('.line-lib-item').forEach((b) => b.classList.toggle('active', b === btn))
      scheduleRender()
      log('已应用线条：' + s.name)
    })
    btn.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer) return
      e.dataTransfer.effectAllowed = 'copy'
      e.dataTransfer.setData('application/x-banjin-line', s.id)
      e.dataTransfer.setData('text/plain', s.id)
      btn.classList.add('dragging')
    })
    btn.addEventListener('dragend', () => btn.classList.remove('dragging'))
    grid.appendChild(btn)
  })
}

// 屏幕坐标 → 画布设计坐标（竖屏 800×1280 / 横屏 1280×800），拖放类素材共用
function canvasPointFromEvent(e) {
  const ed = typeof fabricEditor !== 'undefined' ? fabricEditor : null
  const cv = ed && ed.getCanvas ? ed.getCanvas() : null
  if (!cv) return null
  const el = cv.lowerCanvasEl || (cv.getElement ? cv.getElement() : null)
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return null
  const sz = canvasSizeOf(config.layout)
  return {
    x: (e.clientX - r.left) / r.width * sz.w,
    y: (e.clientY - r.top) / r.height * sz.h
  }
}

// 拖到右侧画布：按落点生成一条可拖动、可拉长的独立线条
function setupLineDrop() {
  const stage = document.getElementById('stage')
  if (!stage || stage.dataset.dropReady === '1') return
  stage.dataset.dropReady = '1'
  const clear = () => stage.classList.remove('drop-target')
  stage.addEventListener('dragover', (e) => {
    if (!e.dataTransfer) return
    const types = Array.prototype.slice.call(e.dataTransfer.types || [])
    if (types.indexOf('application/x-banjin-booth') >= 0) return
    if (types.indexOf('application/x-banjin-ornament') < 0 &&
        types.indexOf('application/x-banjin-line') < 0 &&
        types.indexOf('text/plain') < 0) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    stage.classList.add('drop-target')
  })
  stage.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget || !stage.contains(e.relatedTarget)) clear()
  })
  stage.addEventListener('drop', (e) => {
    const types = e.dataTransfer ? Array.prototype.slice.call(e.dataTransfer.types || []) : []
    if (types.indexOf('application/x-banjin-booth') >= 0) return
    if (types.indexOf('application/x-banjin-ornament') >= 0) {
      const oid = (e.dataTransfer && e.dataTransfer.getData('application/x-banjin-ornament')) || ''
      clear()
      if (!ornamentName(oid)) return
      e.preventDefault()
      const at = canvasPointFromEvent(e)
      if (!at) return
      addOrnament(oid, at)
      return
    }
    const id = (e.dataTransfer && (e.dataTransfer.getData('application/x-banjin-line') || e.dataTransfer.getData('text/plain'))) || ''
    const st = LINE_STYLES.find((s) => s.id === id)
    clear()
    if (!st) return
    e.preventDefault()
    const ed = typeof fabricEditor !== 'undefined' ? fabricEditor : null
    const at = canvasPointFromEvent(e)
    if (!at) return
    const sz = canvasSizeOf(config.layout)
    const px = at.x
    const py = at.y
    const w = Math.min(320, sz.w - 40)
    const nx = Math.max(0, Math.min(sz.w - w, Math.round(px - w / 2)))
    const ny = Math.max(0, Math.min(sz.h - 14, Math.round(py - 7)))
    if (!config.decoLines) config.decoLines = []
    const newId = 'ln' + Date.now() + Math.floor(Math.random() * 90 + 10)
    config.decoLines.push({ id: newId, style: st.id, x: nx, y: ny, w })
    scheduleRender()
    // 渲染完成后自动选中这条线，方便直接拖动/拉长
    setTimeout(() => {
      const cv2 = ed.getCanvas ? ed.getCanvas() : null
      if (!cv2) return
      const obj = cv2.getObjects().find((o) => o._meta && o._meta.scope === 'deco' && o._meta.id === newId)
      if (obj) { cv2.setActiveObject(obj); cv2.requestRenderAll() }
    }, 420)
    log('已拖入线条：' + st.name + '（可拖动/拉长，选中后按 Delete 删除）')
  })
}

/* ============ 素材页：机位素材（拖到画布生成可缩放、可改色的机位牌） ============ */
const BOOTH_PRESETS = [
  { id: 'pill', name: '胶囊机位牌' },
  { id: 'round', name: '圆形机位牌' },
  { id: 'square', name: '方形机位牌' },
  { id: 'tag', name: '角标机位牌' },
  { id: 'neon', name: '霓虹描边牌' }
]
const BOOTH_DEFAULT_COLOR = '#e53935'
let activeBoothId = null

function boothItemById(id) {
  return (config.booths || []).find((b) => b.id === id) || null
}

function selectBoothObject(id) {
  setTimeout(() => {
    const cv = fabricEditor && fabricEditor.getCanvas ? fabricEditor.getCanvas() : null
    if (!cv) return
    const obj = cv.getObjects().find((o) => o._meta && o._meta.scope === 'booth' && o._meta.id === id)
    if (obj) { cv.setActiveObject(obj); cv.requestRenderAll() }
  }, 420)
}

function addBooth(presetId, pt) {
  const preset = BOOTH_PRESETS.find((p) => p.id === presetId)
  if (!preset) return
  if (!config.booths) config.booths = []
  const newId = 'bo' + Date.now() + Math.floor(Math.random() * 90 + 10)
  const sz = canvasSizeOf(config.layout)
  const cx = pt ? pt.x : Math.round(sz.w / 2)
  const cy = pt ? pt.y : Math.round(sz.h * 0.914)
  config.booths.push({
    id: newId, style: preset.id, text: '', color: BOOTH_DEFAULT_COLOR,
    cx: Math.round(cx), cy: Math.round(cy), centered: true, x: 0, y: 0, w: 0
  })
  activeBoothId = newId
  scheduleRender()
  selectBoothObject(newId)
  log('已放入机位牌：' + preset.name + '（四角拖拽改大小，色点改颜色，Delete 删除）')
}

function applyBoothColor(hex) {
  const cv = fabricEditor && fabricEditor.getCanvas ? fabricEditor.getCanvas() : null
  const act = cv && cv.getActiveObject ? cv.getActiveObject() : null
  const id = act && act._meta && act._meta.scope === 'booth' ? act._meta.id : activeBoothId
  const b = boothItemById(id)
  if (!b) {
    log('请先在画布上点选一个机位牌，或从上方拖一个进来')
    return
  }
  b.color = hex
  activeBoothId = b.id
  scheduleRender()
  selectBoothObject(b.id)
  log('机位牌颜色已改为 ' + hex)
}

function renderBoothLib() {
  const grid = document.getElementById('boothLibGrid')
  if (grid && grid.dataset.ready !== '1') {
    grid.dataset.ready = '1'
    BOOTH_PRESETS.forEach((p) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'booth-lib-item'
      btn.draggable = true
      btn.title = '点击放到画布默认位置，或直接拖到右侧画布'
      btn.innerHTML =
        '<span class="booth-preview booth-' + p.id + '">A-01</span>' +
        '<span class="booth-lib-name">' + p.name + '</span>'
      btn.addEventListener('click', () => addBooth(p.id, null))
      btn.addEventListener('dragstart', (e) => {
        if (!e.dataTransfer) return
        e.dataTransfer.effectAllowed = 'copy'
        e.dataTransfer.setData('application/x-banjin-booth', p.id)
        e.dataTransfer.setData('text/plain', p.id)
        btn.classList.add('dragging')
      })
      btn.addEventListener('dragend', () => btn.classList.remove('dragging'))
      grid.appendChild(btn)
    })
  }
  const bar = document.getElementById('boothColorBar')
  if (bar && bar.dataset.ready !== '1') {
    bar.dataset.ready = '1'
    bar.innerHTML = PRESET_COLORS.map((c) =>
      '<button type="button" class="palette-dot" data-color="' + c + '" style="background:' + c + '" title="' + c + '"></button>'
    ).join('')
    bar.querySelectorAll('.palette-dot').forEach((dot) => {
      dot.addEventListener('click', () => applyBoothColor(dot.dataset.color))
    })
  }
}

// 拖到右侧画布：按落点生成一个机位牌
function setupBoothDrop() {
  const stage = document.getElementById('stage')
  if (!stage || stage.dataset.boothDropReady === '1') return
  stage.dataset.boothDropReady = '1'
  const clear = () => stage.classList.remove('drop-target')
  stage.addEventListener('dragover', (e) => {
    if (!e.dataTransfer) return
    const types = Array.prototype.slice.call(e.dataTransfer.types || [])
    if (types.indexOf('application/x-banjin-booth') < 0) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    stage.classList.add('drop-target')
  })
  stage.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget || !stage.contains(e.relatedTarget)) clear()
  })
  stage.addEventListener('drop', (e) => {
    const types = e.dataTransfer ? Array.prototype.slice.call(e.dataTransfer.types || []) : []
    if (types.indexOf('application/x-banjin-booth') < 0) return
    e.preventDefault()
    clear()
    const id = e.dataTransfer.getData('application/x-banjin-booth')
    const ed = typeof fabricEditor !== 'undefined' ? fabricEditor : null
    const cv = ed && ed.getCanvas ? ed.getCanvas() : null
    const el = cv && (cv.lowerCanvasEl || (cv.getElement ? cv.getElement() : null))
    if (!el) return
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) return
    const sz = canvasSizeOf(config.layout)
    const px = (e.clientX - r.left) / r.width * sz.w
    const py = (e.clientY - r.top) / r.height * sz.h
    addBooth(id, { x: px, y: py })
  })
}

/* ============ 素材页：纹理素材（只叠底纹，不改背景色） ============ */
const TEXTURE_OPTIONS = [
  { id: 'none', name: '无纹理' },
  { id: 'fine', name: '斜网格' },
  { id: 'coarse', name: '粗网格' },
  { id: 'lines', name: '正交网格' },
  { id: 'dots', name: '点阵' },
  { id: 'diamond', name: '菱形格' },
  { id: 'hex', name: '六角格' },
  { id: 'wave', name: '水波' },
  { id: 'zigzag', name: '锯齿' },
  { id: 'pinstripe', name: '细条纹' },
  { id: 'cross', name: '十字阵' },
  { id: 'rings', name: '同心圆' },
  { id: 'scale', name: '鱼鳞' },
  { id: 'noise', name: '磨砂颗粒' }
]

function renderTextureLib() {
  const grid = document.getElementById('textureLibGrid')
  if (!grid || grid.dataset.ready === '1') return
  grid.dataset.ready = '1'
  TEXTURE_OPTIONS.forEach((t) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.dataset.grid = t.id
    btn.className = 'texture-lib-item' + (t.id === (curBg().grid || 'none') ? ' active' : '')
    // 缩略图用真实纹理渲染，所见即所得（单项失败不影响整个列表）
    let thumb = ''
    try {
      thumb = texturePreviewDataUrl(t.id, true)
    } catch (err) {
      console.warn('[texture] 缩略图生成失败', t.id, err)
      window.__texErr = window.__texErr || []
      window.__texErr.push(t.id + ': ' + (err && err.message))
      thumb = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
    }
    btn.innerHTML =
      '<span class="texture-lib-thumb"><img src="' + thumb + '" alt="' + t.name + '"></span>' +
      '<span class="texture-lib-name">' + t.name + '</span>'
    btn.addEventListener('click', () => {
      curBg().grid = t.id
      // 只改底纹，绝不动「启用自定义背景」和背景颜色
      grid.querySelectorAll('.texture-lib-item').forEach((b) => b.classList.toggle('active', b === btn))
      scheduleRender()
      refreshLayoutThumbs()
      log('已应用背景纹理：' + t.name)
    })
    grid.appendChild(btn)
  })
}

/* ============ 素材页：框框素材（整行套框 + 可拖拽的空框底板） ============ */
const FRAME_OPTIONS = [
  { id: 'none', name: '不套框', desc: '保持现有图标 + 文字排版' },
  { id: 'tab', name: '斜切标签框', desc: '左标签块斜切，右侧白底描边（样图样式）' },
  { id: 'tabRound', name: '圆角标签框', desc: '左标签块圆角，右侧白底描边' },
  { id: 'outline', name: '细描边框', desc: '只留白底描边和竖分隔条，最轻' }
]
let activeFrameId = null

/** 预览用的框图形（纯 SVG，颜色随主题开关变化） */
function framePreviewSvg(style, color) {
  const W = 220, H = 46, tabW = Math.round(W * 0.205), c = 6
  if (style === 'none') {
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><rect x="2" y="3" width="' + (W - 4) + '" height="' + (H - 6) + '" rx="6" fill="#f6f8fc" stroke="#c8d3e4" stroke-dasharray="6 4"/></svg>'
  }
  const body = '<rect x="2" y="3" width="' + (W - 4) + '" height="' + (H - 6) + '" fill="#ffffff" stroke="' + color + '" stroke-width="1.6"/>'
  const tab = style === 'tabRound'
    ? '<rect x="2" y="3" width="' + tabW + '" height="' + (H - 6) + '" rx="5" fill="' + color + '"/>'
    : '<polygon points="' + (2 + c) + ',3 ' + (2 + tabW) + ',3 ' + (2 + tabW - 6) + ',' + (H - 3) + ' ' + (2 + c) + ',' + (H - 3) + ' 2,' + (H - 3 - c) + ' 2,' + (3 + c) + '" fill="' + color + '"/>'
  const barX = style === 'outline' ? 44 : 2 + tabW + 12 + 44
  const dot = '<circle cx="' + (2 + tabW / 2) + '" cy="' + (H / 2) + '" r="6" fill="#ffffff" opacity="0.92"/>'
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + body + tab +
    (style === 'outline' ? '' : dot) +
    '<rect x="' + (2 + tabW + 16) + '" y="18" width="30" height="7" rx="2" fill="' + color + '" opacity="0.85"/>' +
    '<rect x="' + barX + '" y="12" width="2" height="22" fill="' + color + '"/>' +
    '<rect x="' + (barX + 14) + '" y="19" width="70" height="6" rx="3" fill="' + color + '" opacity="0.3"/>' +
    '</svg>'
}

function selectFrameObject(id) {
  setTimeout(() => {
    const cv = fabricEditor && fabricEditor.getCanvas ? fabricEditor.getCanvas() : null
    if (!cv) return
    const obj = cv.getObjects().find((o) => o._meta && o._meta.scope === 'frame' && o._meta.id === id)
    if (obj) { cv.setActiveObject(obj); cv.requestRenderAll() }
  }, 420)
}

/** 往画布放一个独立空框；pt 为落点（当前画布设计坐标），不传则放画布中心 */
function addFrame(styleId, pt) {
  const opt = FRAME_OPTIONS.find((f) => f.id === styleId)
  if (!opt || opt.id === 'none') return
  if (!config.frames) config.frames = []
  const sz = canvasSizeOf(config.layout)
  const newId = 'fr' + Date.now() + Math.floor(Math.random() * 90 + 10)
  const cx = pt ? pt.x : Math.round(sz.w / 2)
  const cy = pt ? pt.y : Math.round(sz.h / 2)
  config.frames.push({
    id: newId, style: opt.id, color: '', w: Math.min(700, sz.w - 80),
    cx: Math.round(cx), cy: Math.round(cy), centered: true, x: 0, y: 0
  })
  activeFrameId = newId
  scheduleRender()
  selectFrameObject(newId)
  log('已放入空框：' + opt.name + '（四角拖拽改大小，Delete 删除）')
}

function renderFrameLib() {
  const grid = document.getElementById('frameLibGrid')
  if (!grid) return
  const theme = resolveTheme(config.themeId, config.themeOverrides)
  const color = config.frameFollowTheme ? theme.primary : '#c62828'
  const toggle = document.getElementById('frameFollowTheme')
  if (toggle) toggle.checked = !!config.frameFollowTheme
  grid.innerHTML = ''
  FRAME_OPTIONS.forEach((opt) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'frame-lib-item' + ((config.rowFrame || 'none') === opt.id ? ' active' : '')
    btn.title = opt.desc + (opt.id === 'none' ? '' : '；也可以直接拖到画布上放一个空框')
    btn.draggable = opt.id !== 'none'
    btn.innerHTML = '<span class="frame-lib-preview">' + framePreviewSvg(opt.id, color) + '</span>' +
      '<span class="frame-lib-name">' + opt.name + '</span>'
    btn.addEventListener('click', () => {
      config.rowFrame = opt.id
      grid.querySelectorAll('.frame-lib-item').forEach((b) => b.classList.toggle('active', b === btn))
      scheduleRender()
      log(opt.id === 'none' ? '已取消配置行框' : '配置行已套用：' + opt.name)
    })
    btn.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer || opt.id === 'none') return
      e.dataTransfer.effectAllowed = 'copy'
      e.dataTransfer.setData('application/x-banjin-frame', opt.id)
      e.dataTransfer.setData('text/plain', 'frame:' + opt.id)
      btn.classList.add('dragging')
    })
    btn.addEventListener('dragend', () => btn.classList.remove('dragging'))
    grid.appendChild(btn)
  })
}

function setupFrameDrop() {
  const stage = document.getElementById('stage')
  if (!stage || stage.dataset.frameDropReady === '1') return
  stage.dataset.frameDropReady = '1'
  const clear = () => stage.classList.remove('drop-target')
  stage.addEventListener('dragover', (e) => {
    if (!e.dataTransfer) return
    const types = Array.prototype.slice.call(e.dataTransfer.types || [])
    if (types.indexOf('application/x-banjin-frame') < 0) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    stage.classList.add('drop-target')
  })
  stage.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget || !stage.contains(e.relatedTarget)) clear()
  })
  stage.addEventListener('drop', (e) => {
    const types = e.dataTransfer ? Array.prototype.slice.call(e.dataTransfer.types || []) : []
    if (types.indexOf('application/x-banjin-frame') < 0) return
    e.preventDefault()
    clear()
    const id = e.dataTransfer.getData('application/x-banjin-frame')
    const ed = typeof fabricEditor !== 'undefined' ? fabricEditor : null
    const cv = ed && ed.getCanvas ? ed.getCanvas() : null
    const el = cv && (cv.lowerCanvasEl || (cv.getElement ? cv.getElement() : null))
    if (!el) return
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) return
    const sz = canvasSizeOf(config.layout)
    addFrame(id, {
      x: (e.clientX - r.left) / r.width * sz.w,
      y: (e.clientY - r.top) / r.height * sz.h
    })
  })
}

/* ============ 初始化 ============ */
async function init() {
  config.scene = currentScene
  renderTabs('sceneTabs', SCENES, currentScene, pickScene)
  renderThemeSelect()
  setupBackground()
  setupBgPosterPanel()
  updateBgImagePreview()
  renderBgLibrary()
  renderLayoutSelect()
  renderLayoutInline()
  setupOrientSelect()
  syncOrientSelect()
  normalizeMediaSize(config.layout)
  syncMediaControls()
  syncTypoControls()
  applyMediaCardUI()
  setupMediaPicker()
  renderFontSelect()
  renderItemRows()
  setupImageTool()
  setupWatermarkTool()
  setupVideoTool()
  setupPanelResize()
  setupWizard()
  setupLibTabs()
  syncSceneHints()
  renderIconLib()
  renderLineLib()
  renderOrnamentLib()
  setupLineDrop()
  renderTextureLib()
  renderBoothLib()
  setupBoothDrop()
  renderFrameLib()
  setupFrameDrop()
  setupFreeform()
  renderFreeformPanel()
  setupAIGen()
  $('#roomName').value = config.roomName
  $('#subtitle').value = config.subtitle
  $('#machineNo').value = config.machineNo
  const frameToggle = document.getElementById('frameFollowTheme')
  if (frameToggle) {
    frameToggle.addEventListener('change', () => {
      config.frameFollowTheme = !!frameToggle.checked
      renderFrameLib()
      scheduleRender()
      log(frameToggle.checked ? '框颜色已改为跟随主题色' : '框颜色已改回固定红')
    })
  }
  try {
    log('进入本地制作模式')
    await doRender()
  } catch (err) {
    log('初始化失败：' + (err.message || String(err)))
  }
  // 初始进入场景入口页：先选「布局 / 直接制作」，再进编辑器
  const cur = SCENES.find((s) => s.id === currentScene)
  enterEditor(false)
}

/* ============ 对外接口：模板库套用、账号门禁等页面脚本调用 ============ */
window.DP_APP = {
  /* 取当前配置与所处状态（深拷贝，避免外部改到运行时对象） */
  getConfig: () => structuredClone(config),
  getScene: () => currentScene,
  getPage: () => currentPage,
  /* 当前模板的媒体区宽高（默认 800×438），供素材工具同步输出尺寸 */
  getMediaBox: () => ({
    width: Number(config.media && config.media.width) || 800,
    height: Number(config.media && config.media.height) || 438,
    landscape: isLandscapeLayout(config.layout)
  }),
  /* 套用一套模板配置：布局 / 主题 / 内容 / 排版全部覆盖 */
  applyConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') return
    Object.keys(cfg).forEach((k) => { config[k] = structuredClone(cfg[k]) })
    currentScene = config.scene || currentScene
    config.scene = currentScene
    renderTabs('sceneTabs', SCENES, currentScene, pickScene)
    const themeSel = document.getElementById('themeSelect')
    if (themeSel) themeSel.value = config.themeId
    if (typeof updateThemeItems === 'function') updateThemeItems()
    renderItemRows()
    applyLayout(config.layout)
    renderLayoutInline()
    setupLibTabs()
    applyBgEnabledUI()
    syncSceneHints()
    syncAllControls()
    scheduleRender()
  },
  switchView,
  goStep: (i) => { if (typeof wizardGo === 'function') wizardGo(i) },
  refresh: () => { try { fabricEditor.refresh() } catch (e) {} },
  thumb: () => previewThumb()
}

window.DP_APP.ready = init()

