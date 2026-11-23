const $ = (id) => document.getElementById(id)

const state = {
  roomName: '包间名称',
  subtitle: '专业配置 · 畅快竞技',
  machineNo: '机号',
  topImage: null,
  outDir: null,
  themeId: 'tech-blue',
  posterStyle: 'grid',
  size: 'panel',
  customPrimary: false,
  seatOnlineOn: false,
  seatOfflineOn: false,
  typography: {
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
  },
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

let meta = { themes: [], hardwareIcons: [] }

function svgDataUrl(svg) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

// 点击图标选择器以外区域时关闭所有弹出面板
document.addEventListener('click', () => {
  document.querySelectorAll('.icon-picker.open').forEach((p) => p.classList.remove('open'))
})

async function initMeta() {
  meta = await window.api.getMeta()
  const themeSel = $('themeSelect')
  meta.themes.forEach((t) => {
    const opt = document.createElement('option')
    opt.value = t.id
    opt.textContent = t.name
    themeSel.appendChild(opt)
  })
  themeSel.value = state.themeId

  const posterSel = $('posterStyleSelect')
  ;(meta.posterStyles || []).forEach((s) => {
    const opt = document.createElement('option')
    opt.value = s.id
    opt.textContent = s.name
    posterSel.appendChild(opt)
  })
  posterSel.value = state.posterStyle
}

$('roomName').value = state.roomName
$('subtitle').value = state.subtitle
$('machineNo').value = state.machineNo
$('roomName').addEventListener('input', (e) => { state.roomName = e.target.value })
$('subtitle').addEventListener('input', (e) => { state.subtitle = e.target.value })
$('machineNo').addEventListener('input', (e) => { state.machineNo = e.target.value })

$('themeSelect').addEventListener('change', (e) => { state.themeId = e.target.value })
$('posterStyleSelect').addEventListener('change', (e) => { state.posterStyle = e.target.value })

$('customPrimaryOn').addEventListener('change', (e) => {
  state.customPrimary = e.target.checked
  $('customPrimary').disabled = !e.target.checked
})
$('customPrimary').addEventListener('input', (e) => { state.primaryValue = e.target.value })

document.querySelectorAll('input[name="size"]').forEach((r) => {
  r.addEventListener('change', (e) => { state.size = e.target.value })
})

$('seatOnlineOn').addEventListener('change', (e) => {
  state.seatOnlineOn = e.target.checked
  $('seatOnlineColor').disabled = !e.target.checked
})
$('seatOfflineOn').addEventListener('change', (e) => {
  state.seatOfflineOn = e.target.checked
  $('seatOfflineColor').disabled = !e.target.checked
})
$('seatOnlineColor').addEventListener('input', (e) => { state.seatOnlineValue = e.target.value })
$('seatOfflineColor').addEventListener('input', (e) => { state.seatOfflineValue = e.target.value })

// 排版调整：字号 / 水平边距 / 垂直偏移滑块
function bindRange(id, key, valId) {
  const input = $(id)
  const out = $(valId)
  input.addEventListener('input', () => {
    const v = Number(input.value)
    state.typography[key] = v
    out.textContent = v
  })
}
bindRange('typoTitleSize', 'titleSize', 'typoTitleSizeVal')
bindRange('typoSubtitleSize', 'subtitleSize', 'typoSubtitleSizeVal')
bindRange('typoLabelSize', 'labelSize', 'typoLabelSizeVal')
bindRange('typoValueSize', 'valueSize', 'typoValueSizeVal')
bindRange('typoHPadding', 'hPadding', 'typoHPaddingVal')
bindRange('typoVOffset', 'vOffset', 'typoVOffsetVal')
bindRange('typoLineGap', 'lineGap', 'typoLineGapVal')

// 排版调整：文字颜色（勾选启用，否则回退风格默认）
function bindTypoColor(onId, colorId, key) {
  const on = $(onId)
  const picker = $(colorId)
  on.addEventListener('change', () => {
    picker.disabled = !on.checked
    state.typography[key] = on.checked ? picker.value : ''
  })
  picker.addEventListener('input', () => {
    if (on.checked) state.typography[key] = picker.value
  })
}
bindTypoColor('typoTitleColorOn', 'typoTitleColor', 'titleColor')
bindTypoColor('typoSubtitleColorOn', 'typoSubtitleColor', 'subtitleColor')
bindTypoColor('typoLabelColorOn', 'typoLabelColor', 'labelColor')
bindTypoColor('typoValueColorOn', 'typoValueColor', 'valueColor')

$('pickTop').addEventListener('click', async () => {
  const p = await window.api.pickImage()
  if (p) {
    state.topImage = p
    $('topPath').textContent = p
  }
})
$('clearTop').addEventListener('click', () => {
  state.topImage = null
  $('topPath').textContent = '未选择（使用渐变占位）'
})

function renderRows() {
  const rowsEl = $('rows')
  rowsEl.innerHTML = ''
  state.items.forEach((it, idx) => {
    const row = document.createElement('div')
    row.className = 'row'

    const picker = document.createElement('div')
    picker.className = 'icon-picker'

    const iconBtn = document.createElement('button')
    iconBtn.type = 'button'
    iconBtn.className = 'icon-picker-btn'
    const iconBtnImg = document.createElement('img')
    iconBtnImg.className = 'ic'
    const iconBtnName = document.createElement('span')
    iconBtnName.className = 'nm'
    const caret = document.createElement('span')
    caret.className = 'caret'
    caret.textContent = '▾'
    iconBtn.append(iconBtnImg, iconBtnName, caret)

    const menu = document.createElement('div')
    menu.className = 'icon-picker-menu'
    meta.hardwareIcons.forEach((h) => {
      const opt = document.createElement('button')
      opt.type = 'button'
      opt.className = 'icon-opt' + (h.id === it.icon ? ' selected' : '')
      const oi = document.createElement('img')
      oi.src = svgDataUrl(h.svg)
      const on = document.createElement('span')
      on.textContent = h.name
      opt.append(oi, on)
      opt.addEventListener('click', (ev) => {
        ev.stopPropagation()
        state.items[idx].icon = h.id
        delete state.items[idx].customIcon
        iconBtnImg.src = svgDataUrl(h.svg)
        iconBtnName.textContent = h.name
        menu.querySelectorAll('.icon-opt').forEach((o) => o.classList.remove('selected'))
        opt.classList.add('selected')
        picker.classList.remove('open')
        schedulePreview()
      })
      menu.appendChild(opt)
    })

    // 分隔线 + 上传自定义图标
    const divider = document.createElement('div')
    divider.className = 'icon-menu-divider'
    menu.appendChild(divider)

    const uploadBtn = document.createElement('button')
    uploadBtn.type = 'button'
    uploadBtn.className = 'icon-opt icon-upload'
    uploadBtn.textContent = '上传自定义图标…'
    uploadBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation()
      const picked = await window.api.pickIcon()
      if (picked) {
        state.items[idx].customIcon = picked.path
        state.items[idx]._customPreview = picked.dataUrl
        iconBtnImg.src = picked.dataUrl
        iconBtnName.textContent = '自定义'
        picker.classList.remove('open')
        schedulePreview()
      }
    })
    menu.appendChild(uploadBtn)

    // 已有自定义图时提供清除入口
    if (it.customIcon) {
      const clearBtn = document.createElement('button')
      clearBtn.type = 'button'
      clearBtn.className = 'icon-opt icon-clear-custom'
      clearBtn.textContent = '清除自定义图标'
      clearBtn.addEventListener('click', (ev) => {
        ev.stopPropagation()
        delete state.items[idx].customIcon
        delete state.items[idx]._customPreview
        const h = meta.hardwareIcons.find((x) => x.id === state.items[idx].icon) || meta.hardwareIcons[0]
        if (h) {
          iconBtnImg.src = svgDataUrl(h.svg)
          iconBtnName.textContent = h.name
        }
        picker.classList.remove('open')
        schedulePreview()
      })
      menu.appendChild(clearBtn)
    }

    // 按钮初始显示：优先自定义图
    if (it.customIcon && it._customPreview) {
      iconBtnImg.src = it._customPreview
      iconBtnName.textContent = '自定义'
    } else {
      const current = meta.hardwareIcons.find((h) => h.id === it.icon) || meta.hardwareIcons[0]
      if (current) {
        iconBtnImg.src = svgDataUrl(current.svg)
        iconBtnName.textContent = current.name
      }
    }

    iconBtn.addEventListener('click', (ev) => {
      ev.stopPropagation()
      document.querySelectorAll('.icon-picker.open').forEach((p) => {
        if (p !== picker) p.classList.remove('open')
      })
      picker.classList.toggle('open')
    })

    picker.append(iconBtn, menu)

    const labelInp = document.createElement('input')
    labelInp.dataset.k = 'label'
    labelInp.placeholder = '标签'

    const valueInp = document.createElement('input')
    valueInp.dataset.k = 'value'
    valueInp.placeholder = '值'

    const del = document.createElement('button')
    del.className = 'del'
    del.title = '删除'
    del.textContent = '×'

    labelInp.value = it.label || ''
    valueInp.value = it.value || ''
    labelInp.addEventListener('input', () => { state.items[idx].label = labelInp.value })
    valueInp.addEventListener('input', () => { state.items[idx].value = valueInp.value })
    del.addEventListener('click', () => {
      state.items.splice(idx, 1)
      renderRows()
    })

    row.append(picker, labelInp, valueInp, del)
    rowsEl.appendChild(row)
  })
}

$('addRow').addEventListener('click', () => {
  state.items.push({ icon: meta.hardwareIcons[0]?.id || '', label: '', value: '' })
  renderRows()
})

$('pickDir').addEventListener('click', async () => {
  const d = await window.api.pickDir()
  if (d) {
    state.outDir = d
    $('dirPath').textContent = d
  }
})

function setStatus(text, kind) {
  const el = $('status')
  el.textContent = text
  el.className = 'status' + (kind ? ' ' + kind : '')
}

// 统一收集当前配置（生成与实时预览共用）
function collectConfig() {
  const themeOverrides = state.customPrimary ? { primary: state.primaryValue } : {}
  return {
    roomName: state.roomName,
    subtitle: state.subtitle,
    machineNo: state.machineNo,
    topImage: state.topImage,
    themeId: state.themeId,
    posterStyle: state.posterStyle,
    size: state.size,
    themeOverrides,
    seatOnlineColor: state.seatOnlineOn ? state.seatOnlineValue : null,
    seatOfflineColor: state.seatOfflineOn ? state.seatOfflineValue : null,
    typography: state.typography,
    items: state.items
  }
}

function renderPreview(files) {
  const box = $('preview')
  box.innerHTML = ''
  files.forEach((f) => {
    const item = document.createElement('div')
    item.className = 'card-item'
    item.innerHTML =
      '<div class="thumb"><img alt="预览" /></div>' +
      '<div class="meta"><span></span><button class="open-link" type="button">打开目录</button></div>'
    item.querySelector('img').src = f.dataUrl
    item.querySelector('.meta span').textContent =
      `${f.name} · ${(f.size / 1024).toFixed(1)}KB`
    item.querySelector('.open-link').addEventListener('click', () => {
      window.api.showItem(f.path)
    })
    box.appendChild(item)
  })
}

$('generate').addEventListener('click', async () => {
  const targets = {}
  document.querySelectorAll('[data-target]').forEach((cb) => {
    targets[cb.dataset.target] = cb.checked
  })

  const config = collectConfig()

  const btn = $('generate')
  btn.disabled = true
  setStatus('正在生成…')
  try {
    const res = await window.api.generate({ config, targets, outDir: state.outDir })
    if (!res.ok) {
      setStatus(res.error, 'error')
    } else {
      renderPreview(res.files)
      setStatus(`已生成 ${res.files.length} 个素材到 ${res.outDir}`, 'ok')
    }
  } catch (err) {
    setStatus(err.message || String(err), 'error')
  } finally {
    btn.disabled = false
  }
})

// 火山接口设置：加载本地配置并回填
async function initSettings() {
  const s = await window.api.getSettings()
  $('apiKey').value = s.apiKey || ''
  $('apiModel').value = s.model || ''
  $('apiBaseUrl').value = s.baseUrl || ''
}

$('saveSettings').addEventListener('click', async () => {
  const st = $('settingsStatus')
  st.textContent = '保存中…'
  st.className = 'status'
  try {
    await window.api.saveSettings({
      apiKey: $('apiKey').value.trim(),
      model: $('apiModel').value.trim(),
      baseUrl: $('apiBaseUrl').value.trim()
    })
    st.textContent = '已保存'
    st.className = 'status ok'
    setTimeout(() => { st.textContent = '' }, 2000)
  } catch (e) {
    st.textContent = e.message
    st.className = 'status error'
  }
})

// 实时预览：状态变化后防抖渲染整屏海报，不写文件
let previewTimer = null
let lastPreviewJson = ''
function schedulePreview() {
  clearTimeout(previewTimer)
  previewTimer = setTimeout(async () => {
    const config = collectConfig()
    const json = JSON.stringify(config)
    if (json === lastPreviewJson) return
    lastPreviewJson = json
    const img = $('livePreviewImg')
    try {
      const res = await window.api.preview(config)
      if (res.ok) img.src = res.dataUrl
    } catch {
      // 预览失败静默处理，不影响正式生成
    }
  }, 250)
}

// 覆盖滑块/输入框/复选/下拉（input、change）与图标选择、加删行（click）
document.addEventListener('input', schedulePreview)
document.addEventListener('change', schedulePreview)
document.addEventListener('click', schedulePreview)

await initMeta()
renderRows()
await initSettings()
schedulePreview()

// ===== 素材工具 =====
function defaultOutput(input, suffix, ext) {
  const dot = input.lastIndexOf('.')
  const base = dot > 0 ? input.slice(0, dot) : input
  return `${base}${suffix}.${ext}`
}

// 图片尺寸调整
let resizeInput = null
$('resizePick').addEventListener('click', async () => {
  const p = await window.api.pickFile({ title: '选择要调整的图片', extensions: ['jpg', 'jpeg', 'png', 'webp'] })
  if (p) { resizeInput = p; $('resizePath').textContent = p }
})
$('resizeRun').addEventListener('click', async () => {
  if (!resizeInput) { $('resizeStatus').textContent = '请先选择图片'; return }
  const out = await window.api.pickSaveFile({
    title: '保存调整后的图片',
    defaultPath: defaultOutput(resizeInput, '-800x1280', 'jpg'),
    extensions: ['jpg']
  })
  if (!out) return
  $('resizeStatus').textContent = '处理中…'
  const r = await window.api.toolResize({ input: resizeInput, output: out })
  $('resizeStatus').textContent = r.ok ? `完成：${r.path}` : `失败：${r.error}`
  $('resizeStatus').className = 'status ' + (r.ok ? 'ok' : 'error')
  if (r.ok) window.api.showItem(r.path)
})

// 去水印：动态区域输入
function addWmRegion(initial) {
  const row = document.createElement('div')
  row.className = 'region-row'
  ;[['left', 'X'], ['top', 'Y'], ['width', '宽'], ['height', '高']].forEach(([k, label]) => {
    const lab = document.createElement('span')
    lab.textContent = label
    const inp = document.createElement('input')
    inp.type = 'number'
    inp.min = '0'
    inp.dataset.k = k
    if (initial) inp.value = initial[k]
    row.append(lab, inp)
  })
  const del = document.createElement('button')
  del.type = 'button'
  del.className = 'del'
  del.textContent = '×'
  del.addEventListener('click', () => row.remove())
  row.appendChild(del)
  $('wmRegions').appendChild(row)
}
addWmRegion({ left: 0, top: 0, width: 200, height: 80 })

function collectWmRegions() {
  return [...document.querySelectorAll('#wmRegions .region-row')]
    .map((row) => {
      const get = (k) => Number(row.querySelector(`[data-k="${k}"]`).value)
      return { left: get('left'), top: get('top'), width: get('width'), height: get('height') }
    })
    .filter((r) => Number.isFinite(r.width) && r.width > 0 && Number.isFinite(r.height) && r.height > 0)
}

let wmInput = null
$('wmAddRegion').addEventListener('click', () => addWmRegion())
$('wmPick').addEventListener('click', async () => {
  const p = await window.api.pickFile({ title: '选择要去水印的图片', extensions: ['jpg', 'jpeg', 'png', 'webp'] })
  if (p) { wmInput = p; $('wmPath').textContent = p }
})
$('wmRun').addEventListener('click', async () => {
  if (!wmInput) { $('wmStatus').textContent = '请先选择图片'; return }
  const regions = collectWmRegions()
  if (regions.length === 0) { $('wmStatus').textContent = '请填写至少一个有效区域'; return }
  const dot = wmInput.lastIndexOf('.')
  const ext = dot > 0 ? wmInput.slice(dot + 1) : 'png'
  const out = await window.api.pickSaveFile({
    title: '保存去水印后的图片',
    defaultPath: defaultOutput(wmInput, '-nowm', ext),
    extensions: [ext]
  })
  if (!out) return
  $('wmStatus').textContent = '处理中…'
  const r = await window.api.toolWatermark({ input: wmInput, output: out, regions })
  $('wmStatus').textContent = r.ok ? `完成：${r.path}` : `失败：${r.error}`
  $('wmStatus').className = 'status ' + (r.ok ? 'ok' : 'error')
  if (r.ok) window.api.showItem(r.path)
})

// 视频转换
let vidInput = null
$('vidPick').addEventListener('click', async () => {
  const p = await window.api.pickFile({ title: '选择要转换的视频', extensions: ['mp4', 'mov', 'avi', 'mkv', 'flv', 'wmv', 'm4v'] })
  if (p) { vidInput = p; $('vidPath').textContent = p }
})
$('vidRun').addEventListener('click', async () => {
  if (!vidInput) { $('vidStatus').textContent = '请先选择视频'; return }
  const out = await window.api.pickSaveFile({
    title: '保存转换后的视频',
    defaultPath: defaultOutput(vidInput, '-h264', 'mp4'),
    extensions: ['mp4']
  })
  if (!out) return
  $('vidStatus').textContent = '转换中，请稍候…'
  const r = await window.api.toolVideo({ input: vidInput, output: out })
  $('vidStatus').textContent = r.ok ? `完成：${r.path}` : `失败：${r.error}`
  $('vidStatus').className = 'status ' + (r.ok ? 'ok' : 'error')
  if (r.ok) window.api.showItem(r.path)
})

// 局域网回传服务
$('lanStartBtn').addEventListener('click', async () => {
  const r = await window.api.lanStart({})
  if (r.ok) {
    $('lanStatus').textContent = `服务运行中 http://${r.ip}:${r.port}，保存到 ${r.saveDir}`
    $('lanStatus').className = 'status ok'
  } else {
    $('lanStatus').textContent = r.error
    $('lanStatus').className = 'status error'
  }
})
$('lanStopBtn').addEventListener('click', async () => {
  await window.api.lanStop()
  $('lanStatus').textContent = '服务已停止'
  $('lanStatus').className = 'status'
})
