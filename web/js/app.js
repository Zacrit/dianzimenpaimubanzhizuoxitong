import { FONT_OPTIONS } from './fonts.js'
import { LAYOUT_OPTIONS } from './render-tree.js'
import { THEMES, resolveTheme } from './themes.js'
import { HARDWARE_ICONS, hardwareIconSvg } from './hardware-icons.js'
import { openIconLibrary } from './icon-library.js'
import { DEFAULT_CONFIG, SCENES, MODES, STATUS_SEMANTICS, defaultOffsets } from './state.js'
import { createFabricEditor, renderLayoutThumb, texturePreviewDataUrl } from './fabric-editor.js?v=20261122b6'
import { getBackgrounds, findBackgroundByFile, addCustomBackground, removeBackground, processBackgroundImage } from './backgrounds.js'
import { setupImageTool } from './image-tool.js'
import { setupWatermarkTool } from './watermark-tool.js'
import { setupVideoTool } from './video-tool.js'
import { buildChildList, buildTemplatePayload, pushOfficialTemplate, exportTemplateImages, uploadImage } from './esl-template.js'
import { generateImage, waitMs } from './pollinations.js?v=20261122b6'
import { escapeHtml as escHtml, normalizeHex as toHex, readFileAsDataURL as readAsDataURL, downloadDataUrl } from './utils.js?v=20261122b6'
import { canvasSizeOf } from './el.js?v=20261122b6'

// 深拷贝默认配置作为运行时状态
const config = structuredClone(DEFAULT_CONFIG)
if (typeof window !== 'undefined') window.__cfg = config // 便于在控制台核对当前配置
let currentMode = 'local'
let currentScene = 'esports'
let renderTimer = null
let previewZoom = 45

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
  onEditText: () => {},
  onMediaSelect: () => focusMediaPanel()
})

// 画布上点到媒体区时：切到「布局模板」面板并高亮「媒体区尺寸与位置」
function focusMediaPanel() {
  const panel = document.getElementById('panel-local')
  const ws = document.querySelector('.workspace')
  if (ws && ws.classList.contains('tool-view')) {
    const nav = document.querySelector('.nav-item[data-nav="template"]')
    if (nav) nav.click()
  }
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
}

/* ============ 顶部：场景 / 模式 ============ */
function renderTabs(containerId, list, current, onPick) {
  const el = document.getElementById(containerId)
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

function pickScene(id) {
  currentScene = id
  renderTabs('sceneTabs', SCENES, currentScene, pickScene)
  const scene = SCENES.find((s) => s.id === id)
  enterEditor(false)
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
  renderTabs('modeTabs', MODES, currentMode, pickMode)
  document.querySelectorAll('.config-panel').forEach((p) => p.classList.add('hidden'))
  const panel = document.getElementById('panel-' + id)
  if (panel) panel.classList.remove('hidden')
  const mode = MODES.find((m) => m.id === id)
  $('#modeTag').textContent = `当前模式：${mode.name}`
  const sm = document.getElementById('statusMode')
  if (sm) sm.textContent = mode.name
  log(`已切换制作模式：${mode.name}`)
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
    if (!m.width || m.width > defW) m.width = defW
    if (!m.height || m.height > 560) m.height = 432
    m.x = 0
    m.y = 0
  } else if (layout === 'landscape') {
    // 横屏布局：左侧媒体区默认 596×696，贴左边距；从竖屏带过来的满宽值收回到画布内
    if (prevLayout !== 'landscape') {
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
    // 切到「上媒体下配置」时媒体区默认满宽 800×438（从别的布局带过来的窄尺寸要收回默认值）
    if (prevLayout !== 'media-card') {
      m.width = 800
      if (!m.height || m.height < 80) m.height = 438
    } else {
      if (!m.width || m.width < 100) m.width = 800
      if (!m.height || m.height < 80) m.height = 438
    }
    m.x = 0
    m.y = 0
  }
  // 滑杆量程随布局切换：横屏允许更宽/更矮的媒体区
  const wInput = document.querySelector('input[data-media="width"]')
  if (wInput) wInput.max = layout === 'tech-card' ? 692 : layout === 'landscape' ? 1040 : 800
  const hInput = document.querySelector('input[data-media="height"]')
  if (hInput) hInput.max = layout === 'landscape' ? 696 : 900
}

function applyLayout(id) {
  const prevLayout = config.layout
  config.layout = id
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
  applyBgEnabledUI()
  applyMediaCardUI()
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
function renderLayoutInline() {
  const grid = document.getElementById('layoutInlineGrid')
  if (!grid) return
  grid.innerHTML = ''
  const seq = ++layoutInlineSeq
  LAYOUT_OPTIONS.forEach((l) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'layout-inline-item' + (l.id === config.layout ? ' active' : '')
    btn.innerHTML =
      '<div class="layout-inline-thumb"><div class="layout-thumb-loading">渲染中…</div></div>' +
      '<span class="layout-inline-name">' + l.name + '</span>'
    btn.addEventListener('click', () => {
      applyLayout(l.id)
      grid.querySelectorAll('.layout-inline-item').forEach((b) => b.classList.toggle('active', b === btn))
      log('已切换布局：' + l.name)
    })
    grid.appendChild(btn)
    renderLayoutThumb(l.id, config, 200).then((url) => {
      if (seq !== layoutInlineSeq) return
      const wrap = btn.querySelector('.layout-inline-thumb')
      if (wrap) wrap.innerHTML = '<img src="' + url + '" alt="' + l.name + '">'
    }).catch(() => {})
  })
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
  LAYOUT_OPTIONS.forEach((l) => {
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
    renderLayoutThumb(l.id, config, 260).then((url) => {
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
function applyBgEnabledUI() {
  const isCard = config.layout === 'tech-card' || config.layout === 'landscape'
  const enabledCb = $('#bgEnabled')
  if (isCard) {
    enabledCb.checked = true
    enabledCb.disabled = true
  } else {
    enabledCb.disabled = false
    enabledCb.checked = !!config.background.enabled
  }
  $('#bgBody').style.opacity = enabledCb.checked ? '1' : '.45'
  $('#bgBody').style.pointerEvents = enabledCb.checked ? 'auto' : 'none'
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
    config.background.enabled = e.target.checked
    config.background.autoByTexture = false
    applyBgEnabledUI()
    scheduleRender()
    refreshLayoutThumbs()
  })

  // 渐变/纯色/背景图模式
  document.querySelectorAll('input[name="bgMode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      config.background.mode = radio.value
      gradControls.hidden = radio.value !== 'gradient'
      solidControls.hidden = radio.value !== 'solid'
      $('#bgImageControls').hidden = radio.value !== 'image'
      scheduleRender()
      refreshLayoutThumbs()
    })
  })

  $('#pickBgImageBtn').addEventListener('click', openBgImageModal)

  $('#bgFrom').addEventListener('input', (e) => {
    config.background.from = e.target.value
    scheduleRender()
    refreshLayoutThumbs()
  })
  $('#bgTo').addEventListener('input', (e) => {
    config.background.to = e.target.value
    scheduleRender()
    refreshLayoutThumbs()
  })
  $('#bgAngle').addEventListener('change', (e) => {
    config.background.angle = Number(e.target.value)
    scheduleRender()
    refreshLayoutThumbs()
  })
  $('#bgSolid').addEventListener('input', (e) => {
    config.background.solid = e.target.value
    scheduleRender()
    refreshLayoutThumbs()
  })

  applyBgEnabledUI()
}

/* ============ 背景图（插入素材库背景） ============ */
function updateBgImagePreview() {
  const box = $('#bgImagePreview')
  const file = config.background.image
  if (config.background.mode === 'image' && file) {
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
  config.background.enabled = true
  config.background.mode = 'image'
  config.background.image = file
  config.background.imageLum = null // 素材库背景自带深浅标记，不用采样
  const radio = document.querySelector('input[name="bgMode"][value="image"]')
  if (radio) radio.checked = true
  $('#bgEnabled').checked = true
  $('#bgGradientControls').hidden = true
  $('#bgSolidControls').hidden = true
  $('#bgImageControls').hidden = false
  updateBgImagePreview()
  applyBgEnabledUI()
  scheduleRender()
}

function openBgImageModal() {
  const grid = $('#bgImageGrid')
  grid.innerHTML = ''
  getBackgrounds().forEach((b) => {
    const active = config.background.image === b.file
    const card = document.createElement('button')
    card.type = 'button'
    card.className = 'layout-card' + (active ? ' active' : '')
    card.innerHTML =
      '<div class="layout-thumb-wrap">' + (active ? '<span class="layout-badge">当前</span>' : '') +
      '<img class="layout-thumb" src="' + b.file + '" alt="' + b.name + '"></div>' +
      '<div class="layout-name">' + b.name + '</div>'
    card.addEventListener('click', () => {
      applyBackgroundImage(b.file)
      closeBgImageModal()
      log('已插入背景图：' + b.name)
    })
    grid.appendChild(card)
  })
  $('#bgImageModal').hidden = false
}

function closeBgImageModal() { $('#bgImageModal').hidden = true }

$('#bgImageClose').addEventListener('click', closeBgImageModal)
$('#bgImageModal').addEventListener('click', (e) => { if (e.target.id === 'bgImageModal') closeBgImageModal() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#bgImageModal').hidden) closeBgImageModal() })

/* ============ 素材管理：背景图库（上传 / 删除 / 应用） ============ */
function renderBgLibrary() {
  const grid = $('#bgLibGrid')
  if (!grid) return
  grid.innerHTML = ''
  getBackgrounds().forEach((b) => {
    const card = document.createElement('div')
    card.className = 'bg-lib-card' + (config.background.image === b.file ? ' using' : '')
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
      if (config.background.image === b.file) {
        config.background.image = ''
        config.background.mode = 'gradient'
        const radio = document.querySelector('input[name="bgMode"][value="gradient"]')
        if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change')) }
        updateBgImagePreview()
      }
      renderBgLibrary()
      log('已删除背景图：' + b.name)
    })
    card.appendChild(del)
    // 用作门牌背景
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'btn-secondary'
    btn.textContent = '用作门牌背景'
    btn.addEventListener('click', () => {
      applyBackgroundImage(b.file)
      document.querySelector('.nav-item[data-nav="template"]').click()
      renderBgLibrary()
      log('已将背景图「' + b.name + '」应用到门牌背景')
    })
    card.appendChild(btn)
    grid.appendChild(card)
  })
}

async function handleBgUpload(file) {
  if (!file) return
  try {
    log('正在处理背景图…')
    const { dataUrl, dark } = await processBackgroundImage(file)
    const id = 'custom-' + Date.now()
    const name = (file.name || '自定义背景').replace(/\.[^.]+$/, '')
    addCustomBackground({ id, name, file: dataUrl, dark })
    renderBgLibrary()
    log('已上传背景图：' + name + '（已存入素材库）')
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

/* ============ 排版（滑块 + 颜色） ============ */
document.querySelectorAll('input[data-typo]').forEach((input) => {
  const key = input.dataset.typo
  input.addEventListener('input', () => {
    config.typography[key] = Number(input.value)
    document.querySelector(`[data-val="${key}"]`).textContent = input.value
    scheduleRender()
  })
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

// 文字加粗
document.querySelectorAll('input[data-bold]').forEach((cb) => {
  const key = cb.dataset.bold
  cb.addEventListener('change', () => {
    config.typography[key] = cb.checked
    scheduleRender()
  })
})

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

/* ============ 输出设置 ============ */
const outputTargets = {}
document.querySelectorAll('input[data-target]').forEach((cb) => {
  outputTargets[cb.dataset.target] = cb.checked
  cb.addEventListener('change', () => { outputTargets[cb.dataset.target] = cb.checked })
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
function renderNow() {
  if (renderTimer) clearTimeout(renderTimer)
  renderTimer = null
  doRender()
}

/**
 * 真正的重绘：把 config 交给 fabric-editor 重建整棵树，并回写画布缩放。
 * @returns {Promise<void>}
 */
async function doRender() {
  try {
    await fabricEditor.render(config)
  } catch (err) {
    log('渲染失败：' + (err.message || String(err)))
    console.error(err)
  }
}

// 把 config 当前值同步回左侧滑块（拖拽后保持双向一致）
function syncTypoControls() {
  document.querySelectorAll('input[data-typo]').forEach((input) => {
    const key = input.dataset.typo
    const val = config.typography[key]
    if (val === undefined) return
    input.value = val
    const valNode = document.querySelector(`[data-val="${key}"]`)
    if (valNode) valNode.textContent = val
  })
  if ($('#machineStyle')) $('#machineStyle').value = config.typography.machineStyle || 'solid'
  if ($('#machineColor')) $('#machineColor').value = config.typography.machineColor || '#e53e3e'
  document.querySelectorAll('input[data-bold]').forEach((cb) => {
    const key = cb.dataset.bold
    const def = key === 'titleBold' || key === 'machineBold'
    cb.checked = typeof config.typography[key] === 'boolean' ? config.typography[key] : def
  })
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
  fixed: 'clean modern office corridor'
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
  config.background.enabled = true
  config.background.mode = 'image'
  config.background.image = dataUrl
  config.background.imageLum = null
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
    config.background.imageLum = Number(lum.toFixed(3))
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

/* ============ 导出 PNG ============ */
$('#downloadBtn').addEventListener('click', async () => {
  try {
    const blob = await fabricEditor.exportBlob()
    const sz = canvasSizeOf(config.layout)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${config.roomName || '门牌'}-${sz.w}x${sz.h}.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    log('已导出 PNG：' + a.download)
  } catch (err) {
    log('导出失败：' + (err.message || String(err)))
    console.error(err)
  }
})

$('#generateBtn').addEventListener('click', () => {
  if (currentMode === 'local') {
    scheduleRender()
    log('已按当前配置生成素材（可点击「下载图片」保存）')
  } else if (currentMode === 'ai') {
    pickMode('ai')
    runAiGenerate()
  } else {
    log('请先在图片合成中选择素材')
  }
})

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

/* ============ 导航与视图切换 ============ */
const TOOL_VIEW_MAP = { resize: '#panel-resize', watermark: '#panel-watermark', video: '#panel-video', library: '#panel-library', settings: '#panel-settings' }

function switchView(nav) {
  const allPanels = document.querySelectorAll(
    '#panel-local,#panel-ai,#panel-compose,#panel-resize,#panel-watermark,#panel-video,#panel-library,#panel-settings,.preview-panel'
  )
  allPanels.forEach((p) => p.classList.add('hidden'))
  const topbar = document.querySelector('.topbar')
  const modeTabs = document.getElementById('modeTabs')
  // 离开场景入口页，回到正常视图
  const entry = document.getElementById('sceneEntry')
  if (entry) entry.hidden = true
  document.querySelector('.workspace').hidden = false
  const workspaceEl = document.querySelector('.workspace')

  if (nav === 'template') {
    workspaceEl.classList.remove('tool-view')
    // 只显示当前模式对应的面板与预览，避免三个模式面板同时出现
    document.getElementById('panel-' + currentMode).classList.remove('hidden')
    document.querySelector('.preview-panel').classList.remove('hidden')
    topbar.style.display = ''
    modeTabs.style.display = ''
    // 面板从隐藏状态恢复后，按新宽度重新适配预览画布
    requestAnimationFrame(() => requestAnimationFrame(() => {
      setTimeout(() => { try { fabricEditor.refresh() } catch (e) {} }, 120)
    }))
  } else if (nav === 'library') {
    // 素材页：左侧素材 + 右侧预览
    workspaceEl.classList.remove('tool-view')
    document.getElementById('panel-library').classList.remove('hidden')
    document.querySelector('.preview-panel').classList.remove('hidden')
    topbar.style.display = ''
    modeTabs.style.display = 'none'
    requestAnimationFrame(() => requestAnimationFrame(() => {
      setTimeout(() => { try { fabricEditor.refresh() } catch (e) {} }, 120)
    }))
  } else if (TOOL_VIEW_MAP[nav]) {
    // 工具页没有画布，面板占满整个工作区，避免右侧大片空白
    workspaceEl.classList.add('tool-view')
    document.querySelector(TOOL_VIEW_MAP[nav]).classList.remove('hidden')
    topbar.style.display = ''
    modeTabs.style.display = 'none'
  }
}

document.querySelectorAll('.nav-item[data-nav]').forEach((item) => {
  item.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'))
    item.classList.add('active')
    const nav = item.dataset.nav
    const name = item.textContent.trim()
    if (nav === 'template' || TOOL_VIEW_MAP[nav]) {
      switchView(nav)
    } else {
      // 其余工具仍为占位，保持在当前视图
      log(`「${name}」将在后续版本提供`)
      document.querySelector('.nav-item[data-nav="template"]').classList.add('active')
    }
  })
})

/* ============ 设置：门牌后台登录 / 插入官方模板 ============ */
const ESL_SESSION_KEY = 'esl_platform_session_v1'
const SCENE_BIZ_TYPE = { esports: 'internet_bar', dining: 'restaurant_box', hotel: 'hotel_room', fixed: 'fixed_plate' }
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
    if (config.layout === 'landscape') {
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

/* ============ 本地制作面板：横向选择条 ============ */
function setupPanelTabs() {
  const panel = document.getElementById('panel-local')
  if (!panel) return
  const cards = Array.from(panel.querySelectorAll(':scope > .panel-scroll > .card'))
  if (cards.length < 2) return
  const ordered = cards.slice()
  const layoutIdx = ordered.findIndex((c) => {
    const t = c.querySelector('h3')
    return t && t.textContent.includes('布局模板')
  })
  if (layoutIdx > 0) ordered.unshift(ordered.splice(layoutIdx, 1)[0])
  const bar = document.createElement('div')
  bar.className = 'panel-tabs'
  function activateTab(i) {
    bar.querySelectorAll('button').forEach((b, j) => b.classList.toggle('active', j === i))
    ordered.forEach((c, j) => { c.style.display = j === i ? '' : 'none' })
  }
  ordered.forEach((card, i) => {
    const title = card.querySelector('h3')
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = title ? title.textContent.trim() : '设置' + (i + 1)
    if (i === 0) btn.classList.add('active')
    btn.addEventListener('click', () => activateTab(i))
    bar.appendChild(btn)
  })
  panel.insertBefore(bar, panel.firstChild)
  ordered.forEach((c, i) => { c.style.display = i === 0 ? '' : 'none' })
  // 供画布交互（如点击媒体区）从外部切换 tab
  panel._activateTab = activateTab
  panel._cards = ordered
}

/* 素材页：顶部选择条（配置图标 / 背景图片 / 线条素材 / 纹理素材）+ 左素材右预览 */
function setupLibTabs() {
  const bar = document.getElementById('libTabs')
  if (!bar) return
  const panes = [
    { name: '配置图标', el: document.getElementById('libPaneIcon') },
    { name: '背景图片', el: document.getElementById('libPaneBg') },
    { name: '线条素材', el: document.getElementById('libPaneLine') },
    { name: '纹理素材', el: document.getElementById('libPaneTexture') },
    { name: '机位素材', el: document.getElementById('libPaneBooth') },
    { name: '框框素材', el: document.getElementById('libPaneFrame') }
  ]
  bar.innerHTML = ''
  panes.forEach((p, i) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = p.name
    if (i === 0) btn.classList.add('active')
    btn.addEventListener('click', () => {
      bar.querySelectorAll('button').forEach((b) => b.classList.remove('active'))
      btn.classList.add('active')
      panes.forEach((q, j) => { if (q.el) q.el.style.display = j === i ? '' : 'none' })
    })
    bar.appendChild(btn)
  })
  panes.forEach((p, i) => { if (p.el) p.el.style.display = i === 0 ? '' : 'none' })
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
      if (config.items && config.items[0]) {
        config.items[0].icon = ic.id
        config.items[0].customIcon = null
        scheduleRender()
        log('已应用图标：' + ic.name)
      }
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
    if (types.indexOf('application/x-banjin-line') < 0 && types.indexOf('text/plain') < 0) return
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
    const id = (e.dataTransfer && (e.dataTransfer.getData('application/x-banjin-line') || e.dataTransfer.getData('text/plain'))) || ''
    const st = LINE_STYLES.find((s) => s.id === id)
    clear()
    if (!st) return
    e.preventDefault()
    const ed = typeof fabricEditor !== 'undefined' ? fabricEditor : null
    const cv = ed && ed.getCanvas ? ed.getCanvas() : null
    if (!cv) return
    const el = cv.lowerCanvasEl || (cv.getElement ? cv.getElement() : null)
    if (!el) return
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) return
    // 屏幕坐标 → 800×1280 设计坐标
    const px = (e.clientX - r.left) / r.width * 800
    const py = (e.clientY - r.top) / r.height * 1280
    const w = 320
    const nx = Math.max(0, Math.min(800 - w, Math.round(px - w / 2)))
    const ny = Math.max(0, Math.min(1280 - 14, Math.round(py - 7)))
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
  const cx = pt ? pt.x : 400
  const cy = pt ? pt.y : 1170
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
    const px = (e.clientX - r.left) / r.width * 800
    const py = (e.clientY - r.top) / r.height * 1280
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
    btn.className = 'texture-lib-item' + (t.id === (config.background.grid || 'none') ? ' active' : '')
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
      config.background.grid = t.id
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

/** 往画布放一个独立空框；pt 为落点（设计坐标 800×1280），不传则放中间偏下 */
function addFrame(styleId, pt) {
  const opt = FRAME_OPTIONS.find((f) => f.id === styleId)
  if (!opt || opt.id === 'none') return
  if (!config.frames) config.frames = []
  const newId = 'fr' + Date.now() + Math.floor(Math.random() * 90 + 10)
  const cx = pt ? pt.x : 400
  const cy = pt ? pt.y : 640
  config.frames.push({
    id: newId, style: opt.id, color: '', w: 700,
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
    addFrame(id, {
      x: (e.clientX - r.left) / r.width * 800,
      y: (e.clientY - r.top) / r.height * 1280
    })
  })
}

/* ============ 初始化 ============ */
async function init() {
  renderTabs('sceneTabs', SCENES, currentScene, pickScene)
  renderTabs('modeTabs', MODES, currentMode, pickMode)
  renderThemeSelect()
  setupBackground()
  updateBgImagePreview()
  renderBgLibrary()
  renderLayoutSelect()
  renderLayoutInline()
  normalizeMediaSize(config.layout)
  syncMediaControls()
  applyMediaCardUI()
  setupMediaPicker()
  renderFontSelect()
  renderItemRows()
  setupImageTool()
  setupWatermarkTool()
  setupVideoTool()
  setupPanelResize()
  setupPanelTabs()
  setupLibTabs()
  renderIconLib()
  renderLineLib()
  setupLineDrop()
  renderTextureLib()
  renderBoothLib()
  setupBoothDrop()
  renderFrameLib()
  setupFrameDrop()
  setupSettings()
  setupAIGen()
  setupEslInsert()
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

init()
