/* 独立预览窗口：只负责展示主编辑窗口同步过来的实时画面与视图控制 */
const $ = (s) => document.querySelector(s)
const pvStage = $('#pvStage')
const pvHost = $('#pvHost')
const pvImg = $('#pvImg')
const pvEmpty = $('#pvEmpty')
const pvZoom = $('#pvZoom')
const pvZoomVal = $('#pvZoomVal')
const pvBezel = $('#pvBezel')
const pvFs = $('#pvFs')
const pvLayout = $('#pvLayout')
const pvSize = $('#pvSize')
const pvStatus = $('#pvStatus')

const BEZEL_KEY = 'dp_preview_bezel_v1'
let bezelOn = true
try { bezelOn = localStorage.getItem(BEZEL_KEY) !== '0' } catch (e) { /* ignore */ }

let designW = 0
let designH = 0
let zoom = 45
let autoFit = true
let fsActive = false
let fsPrevZoom = 45
let stateSeq = 0

function setStatus(text, off) {
  pvStatus.textContent = text
  pvStatus.classList.toggle('is-off', !!off)
}

function syncBezel() {
  const w = pvImg.getBoundingClientRect().width
  if (!w) return
  const px = Math.max(6, Math.round(w * 0.05))
  pvHost.style.setProperty('--bezel', px + 'px')
}

function applyBezelUI() {
  pvHost.classList.toggle('bezel-on', bezelOn)
  pvBezel.classList.toggle('is-on', bezelOn)
  pvBezel.setAttribute('aria-pressed', bezelOn ? 'true' : 'false')
  pvBezel.title = bezelOn ? '点击隐藏门牌黑色边框（仅预览）' : '点击显示门牌黑色边框（仅预览）'
  syncBezel()
}

function applyZoomUI() {
  if (!designW || !designH) return
  const w = Math.max(80, Math.round(designW * zoom / 100))
  const h = Math.max(80, Math.round(designH * zoom / 100))
  pvImg.style.width = w + 'px'
  pvImg.style.height = h + 'px'
  pvZoom.value = zoom
  pvZoomVal.textContent = zoom + '%'
  syncBezel()
}

function setZoom(pct, keepAutoFit) {
  zoom = Math.max(20, Math.min(160, Math.round(Number(pct) || 45)))
  if (!keepAutoFit) autoFit = false
  applyZoomUI()
}

function fitZoom() {
  if (!designW || !designH) return
  const cs = getComputedStyle(pvStage)
  const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
  const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
  const factor = bezelOn ? 1.1 : 1
  const availW = Math.max(120, pvStage.clientWidth - padX - 8)
  const availH = Math.max(120, pvStage.clientHeight - padY - 8)
  const pct = Math.max(20, Math.min(160, Math.floor(Math.min(availW / (designW * factor), availH / (designH * factor)) * 100)))
  autoFit = true
  setZoom(pct, true)
}

function applyState(d) {
  if (!d || d.type !== 'dp-preview-state' || !d.dataUrl) return
  const w = Number(d.w) || 800
  const h = Number(d.h) || 1280
  const seq = ++stateSeq
  const loader = new Image()
  loader.onload = () => {
    if (seq !== stateSeq) return
    const sizeChanged = w !== designW || h !== designH
    designW = w
    designH = h
    pvImg.src = d.dataUrl
    pvEmpty.hidden = true
    pvHost.hidden = false
    if (d.label) {
      pvLayout.textContent = d.label
      document.title = d.label + ' · 实时预览'
    }
    pvSize.textContent = w + ' × ' + h
    if (sizeChanged) {
      autoFit = true
      applyZoomUI()
      requestAnimationFrame(fitZoom)
    } else if (autoFit) {
      fitZoom()
    } else {
      applyZoomUI()
    }
    setStatus('已与编辑窗口同步', false)
  }
  loader.onerror = () => { if (seq === stateSeq) setStatus('预览图加载失败', true) }
  loader.src = d.dataUrl
}

/* 视图控制 */
pvZoom.addEventListener('input', () => {
  autoFit = false
  zoom = Math.max(20, Math.min(160, Math.round(Number(pvZoom.value) || 45)))
  pvZoomVal.textContent = zoom + '%'
  applyZoomUI()
})

pvBezel.addEventListener('click', () => {
  bezelOn = !bezelOn
  try { localStorage.setItem(BEZEL_KEY, bezelOn ? '1' : '0') } catch (e) { /* ignore */ }
  applyBezelUI()
  if (autoFit) fitZoom()
  else applyZoomUI()
})

function updateFsBtn() {
  pvFs.textContent = fsActive ? '退出全屏' : '全屏显示'
  pvFs.classList.toggle('is-on', fsActive)
  pvFs.title = fsActive ? '退出全屏（Esc）' : '全屏查看预览'
}

async function enterFs() {
  if (fsActive) return
  fsActive = true
  fsPrevZoom = zoom
  document.body.classList.add('pv-fs')
  updateFsBtn()
  try {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen()
    }
  } catch (e) { /* 不支持或被拒时使用页面内全屏样式 */ }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    fitZoom()
    setTimeout(fitZoom, 120)
  }))
}

function exitFs(noNativeCall) {
  if (!fsActive) return
  fsActive = false
  document.body.classList.remove('pv-fs')
  updateFsBtn()
  autoFit = false
  setZoom(fsPrevZoom, true)
  if (!noNativeCall && document.fullscreenElement && document.exitFullscreen) {
    try { document.exitFullscreen().catch(() => {}) } catch (e) { /* ignore */ }
  }
}

pvFs.addEventListener('click', () => {
  if (fsActive) exitFs(false)
  else enterFs()
})
document.addEventListener('fullscreenchange', () => {
  if (fsActive && !document.fullscreenElement) exitFs(true)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && fsActive && !document.fullscreenElement) exitFs(true)
})
window.addEventListener('resize', () => {
  if (autoFit) fitZoom()
  else syncBezel()
})

/* 与主编辑窗口通信 */
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin) return
  const d = e.data || {}
  if (d.type === 'dp-preview-state') {
    applyState(d)
  } else if (d.type === 'dp-preview-bezel') {
    bezelOn = !!d.on
    applyBezelUI()
    if (autoFit) fitZoom()
    else applyZoomUI()
  } else if (d.type === 'dp-preview-closed') {
    setStatus('编辑窗口已关闭', true)
  }
})

function notifyClosed() {
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: 'dp-preview-closed' }, location.origin)
    }
  } catch (e) { /* ignore */ }
}
window.addEventListener('pagehide', notifyClosed)
window.addEventListener('beforeunload', notifyClosed)

function sendReady() {
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: 'dp-preview-ready' }, location.origin)
      setStatus('已连接编辑窗口', false)
    } else {
      setStatus('未连接到编辑窗口', true)
      pvEmpty.querySelector('b').textContent = '未连接到编辑窗口'
      pvEmpty.querySelector('small').textContent = '请从主界面的「模板制作」点击「单独显示」打开本窗口。'
    }
  } catch (e) { /* ignore */ }
}

applyBezelUI()
updateFsBtn()
sendReady()
setInterval(() => {
  if (window.opener && window.opener.closed) setStatus('编辑窗口已关闭', true)
}, 1000)