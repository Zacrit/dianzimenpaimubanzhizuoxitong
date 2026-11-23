// 图片去水印工具（纯前端 Canvas 实现）
// 交互：涂抹 / 框选标记水印 → BFS 邻域扩散填充 → 下载 PNG
const MAX_EDGE = 2400
const MASK_COLOR = 'rgba(255, 64, 64, 0.45)'

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片加载失败')) }
    img.src = url
  })
}

function fitSize(iw, ih) {
  const m = Math.max(iw, ih)
  if (m <= MAX_EDGE) return { w: iw, h: ih }
  const k = MAX_EDGE / m
  return { w: Math.round(iw * k), h: Math.round(ih * k) }
}

function baseName(name) {
  return (name || 'image').replace(/\.[^.]+$/, '')
}

// BFS 邻域扩散填充：mask=1 的像素被周围已知像素逐步填充
function inpaintRegion(baseCtx, mask, W, H) {
  const imgData = baseCtx.getImageData(0, 0, W, H)
  const px = imgData.data
  const work = new Uint8Array(mask) // 副本，1=待填充
  const inQ = new Uint8Array(W * H)
  const queue = new Int32Array(W * H)
  let head = 0
  let tail = 0

  // 初始边界（紧邻已知像素的水印像素）入队
  for (let y = 0; y < H; y++) {
    const row = y * W
    for (let x = 0; x < W; x++) {
      const i = row + x
      if (!work[i]) continue
      if (
        (x > 0 && !work[i - 1]) || (x < W - 1 && !work[i + 1]) ||
        (y > 0 && !work[i - W]) || (y < H - 1 && !work[i + W])
      ) {
        queue[tail++] = i
        inQ[i] = 1
      }
    }
  }

  while (head < tail) {
    const i = queue[head++]
    inQ[i] = 0
    if (!work[i]) continue
    const x = i % W
    const y = (i / W) | 0

    let r = 0, g = 0, b = 0, a = 0, c = 0
    const acc = (j) => {
      const o = j * 4
      r += px[o]; g += px[o + 1]; b += px[o + 2]; a += px[o + 3]; c++
    }
    if (x > 0 && !work[i - 1]) acc(i - 1)
    if (x < W - 1 && !work[i + 1]) acc(i + 1)
    if (y > 0 && !work[i - W]) acc(i - W)
    if (y < H - 1 && !work[i + W]) acc(i + W)

    if (c > 0) {
      const o = i * 4
      px[o] = r / c
      px[o + 1] = g / c
      px[o + 2] = b / c
      px[o + 3] = a / c
      work[i] = 0

      if (x > 0 && work[i - 1] && !inQ[i - 1]) { queue[tail++] = i - 1; inQ[i - 1] = 1 }
      if (x < W - 1 && work[i + 1] && !inQ[i + 1]) { queue[tail++] = i + 1; inQ[i + 1] = 1 }
      if (y > 0 && work[i - W] && !inQ[i - W]) { queue[tail++] = i - W; inQ[i - W] = 1 }
      if (y < H - 1 && work[i + W] && !inQ[i + W]) { queue[tail++] = i + W; inQ[i + W] = 1 }
    }
  }

  baseCtx.putImageData(imgData, 0, 0)
}

export function setupWatermarkTool() {
  const fileInput = document.getElementById('wmFile')
  const drop = document.getElementById('wmDrop')
  const source = document.getElementById('wmSource')
  const cv = document.getElementById('wmCanvas')
  const empty = document.getElementById('wmEmpty')
  const nameEl = document.getElementById('wmName')
  const dimEl = document.getElementById('wmDim')
  const status = document.getElementById('wmStatus')
  const runBtn = document.getElementById('wmRun')
  const downloadBtn = document.getElementById('wmDownload')
  const undoBtn = document.getElementById('wmUndo')
  const clearBtn = document.getElementById('wmClear')
  const resetBtn = document.getElementById('wmReset')
  const brushInput = document.getElementById('wmBrushSize')
  const brushVal = document.getElementById('wmBrushVal')
  const brushWrap = document.getElementById('wmBrushWrap')

  const cctx = cv.getContext('2d')
  const baseCanvas = document.createElement('canvas')
  const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true })
  const overlayCanvas = document.createElement('canvas')
  const octx = overlayCanvas.getContext('2d')

  let W = 0
  let H = 0
  let mask = new Uint8Array(0)
  let strokes = []
  let current = null
  let mode = 'brush'
  let brushSize = Number(brushInput.value) || 24
  let origImg = null
  let origName = 'image'
  let processed = false
  let dragging = false
  let startX = 0
  let startY = 0

  function render() {
    cctx.clearRect(0, 0, W, H)
    if (W && H) {
      cctx.drawImage(baseCanvas, 0, 0)
      cctx.drawImage(overlayCanvas, 0, 0)
    }
  }

  function drawStrokeCore(s) {
    if (s.type === 'rect') {
      octx.fillStyle = MASK_COLOR
      octx.fillRect(s.x, s.y, s.w, s.h)
      const x0 = Math.max(0, Math.floor(s.x))
      const y0 = Math.max(0, Math.floor(s.y))
      const x1 = Math.min(W, Math.ceil(s.x + s.w))
      const y1 = Math.min(H, Math.ceil(s.y + s.h))
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) mask[y * W + x] = 1
      }
    } else {
      const r = s.size / 2
      for (const [px, py] of s.points) {
        octx.fillStyle = MASK_COLOR
        octx.beginPath()
        octx.arc(px, py, r, 0, Math.PI * 2)
        octx.fill()
        const x0 = Math.max(0, Math.floor(px - r))
        const y0 = Math.max(0, Math.floor(py - r))
        const x1 = Math.min(W - 1, Math.ceil(px + r))
        const y1 = Math.min(H - 1, Math.ceil(py + r))
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const dx = x - px
            const dy = y - py
            if (dx * dx + dy * dy <= r * r) mask[y * W + x] = 1
          }
        }
      }
    }
  }

  function rebuild() {
    mask.fill(0)
    octx.clearRect(0, 0, W, H)
    for (const s of strokes) drawStrokeCore(s)
    if (current) drawStrokeCore(current)
    render()
  }

  function toCanvasXY(e) {
    const r = cv.getBoundingClientRect()
    return {
      x: (e.clientX - r.left) * (W / r.width),
      y: (e.clientY - r.top) * (H / r.height)
    }
  }

  function paintBrushAt(px, py) {
    const r = brushSize / 2
    octx.fillStyle = MASK_COLOR
    octx.beginPath()
    octx.arc(px, py, r, 0, Math.PI * 2)
    octx.fill()
    const x0 = Math.max(0, Math.floor(px - r))
    const y0 = Math.max(0, Math.floor(py - r))
    const x1 = Math.min(W - 1, Math.ceil(px + r))
    const y1 = Math.min(H - 1, Math.ceil(py + r))
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - px
        const dy = y - py
        if (dx * dx + dy * dy <= r * r) mask[y * W + x] = 1
      }
    }
    render()
  }

  function commitCurrent() {
    if (current) strokes.push(current)
    current = null
  }

  function onDown(e) {
    if (!W || !H) return
    const { x, y } = toCanvasXY(e)
    dragging = true
    startX = x
    startY = y
    cv.setPointerCapture(e.pointerId)
    if (mode === 'brush') {
      current = { type: 'brush', points: [[x, y]], size: brushSize }
      paintBrushAt(x, y)
    } else {
      current = { type: 'rect', x, y, w: 0, h: 0 }
    }
  }

  function onMove(e) {
    if (!dragging || !current) return
    const { x, y } = toCanvasXY(e)
    if (mode === 'brush') {
      current.points.push([x, y])
      paintBrushAt(x, y)
    } else {
      current.x = Math.min(startX, x)
      current.y = Math.min(startY, y)
      current.w = Math.abs(x - startX)
      current.h = Math.abs(y - startY)
      rebuild()
    }
  }

  function onUp() {
    if (!dragging) return
    dragging = false
    // 过滤过小的矩形
    if (current && current.type === 'rect' && current.w < 3 && current.h < 3) {
      current = null
      rebuild()
      updateToolbarUI()
      return
    }
    commitCurrent()
    updateToolbarUI()
  }

  function updateToolbarUI() {
    const isBrush = mode === 'brush'
    brushWrap.style.display = isBrush ? '' : 'none'
    empty.style.display = strokes.length || current ? 'none' : ''
  }

  cv.addEventListener('pointerdown', onDown)
  cv.addEventListener('pointermove', onMove)
  cv.addEventListener('pointerup', onUp)
  cv.addEventListener('pointercancel', onUp)

  async function handleFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      status.textContent = '请选择图片文件'
      return
    }
    try {
      status.textContent = '加载中…'
      const img = await loadImage(file)
      origImg = img
      origName = baseName(file.name)

      const { w, h } = fitSize(img.naturalWidth || img.width, img.naturalHeight || img.height)
      W = w
      H = h
      cv.width = W
      cv.height = H
      baseCanvas.width = W
      baseCanvas.height = H
      overlayCanvas.width = W
      overlayCanvas.height = H
      mask = new Uint8Array(W * H)
      strokes = []
      current = null
      processed = false

      baseCtx.clearRect(0, 0, W, H)
      baseCtx.drawImage(img, 0, 0, W, H)
      octx.clearRect(0, 0, W, H)
      render()

      nameEl.textContent = file.name
      dimEl.textContent = `原图 ${img.naturalWidth}×${img.naturalHeight}${W !== img.naturalWidth ? ` · 处理 ${W}×${H}` : ''} · ${(file.size / 1024).toFixed(1)} KB`
      source.hidden = false
      downloadBtn.disabled = true
      status.textContent = '请在图片上涂抹或框选水印区域'
      updateToolbarUI()
    } catch (err) {
      status.textContent = '处理失败：' + (err.message || String(err))
    }
  }

  fileInput.addEventListener('change', () => {
    const f = fileInput.files && fileInput.files[0]
    if (f) handleFile(f)
  })

  ;['dragover', 'dragenter'].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault()
      drop.classList.add('drag-over')
    })
  )
  drop.addEventListener('dragleave', () => drop.classList.remove('drag-over'))
  drop.addEventListener('drop', (e) => {
    e.preventDefault()
    drop.classList.remove('drag-over')
    const f = e.dataTransfer.files && e.dataTransfer.files[0]
    if (f) handleFile(f)
  })

  // 模式切换
  document.querySelectorAll('.wm-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode
      document.querySelectorAll('.wm-mode-btn').forEach((b) => b.classList.toggle('active', b === btn))
      updateToolbarUI()
    })
  })

  // 笔刷大小
  brushInput.addEventListener('input', () => {
    brushSize = Number(brushInput.value)
    brushVal.textContent = brushInput.value
  })

  // 撤销最后一次标记
  undoBtn.addEventListener('click', () => {
    if (!W) return
    strokes.pop()
    current = null
    rebuild()
    processed = false
    downloadBtn.disabled = true
    status.textContent = '已撤销上一步'
    updateToolbarUI()
  })

  // 清除全部标记
  clearBtn.addEventListener('click', () => {
    if (!W) return
    strokes = []
    current = null
    rebuild()
    processed = false
    downloadBtn.disabled = true
    status.textContent = '已清除所有标记'
    updateToolbarUI()
  })

  // 重置为原图
  resetBtn.addEventListener('click', () => {
    if (!W || !origImg) return
    baseCtx.clearRect(0, 0, W, H)
    baseCtx.drawImage(origImg, 0, 0, W, H)
    strokes = []
    current = null
    mask = new Uint8Array(W * H)
    octx.clearRect(0, 0, W, H)
    render()
    processed = false
    downloadBtn.disabled = true
    status.textContent = '已重置为原图'
    updateToolbarUI()
  })

  // 去除水印
  runBtn.addEventListener('click', () => {
    if (!W || !H) return
    commitCurrent()
    if (!strokes.length) {
      status.textContent = '请先标记要去除的水印区域'
      updateToolbarUI()
      return
    }
    let hasMask = false
    for (let i = 0; i < mask.length; i++) {
      if (mask[i]) { hasMask = true; break }
    }
    if (!hasMask) {
      status.textContent = '请先标记要去除的水印区域'
      updateToolbarUI()
      return
    }
    try {
      status.textContent = '正在去除水印…'
      // 阻塞 UI 前先让提示渲染
      setTimeout(() => {
        inpaintRegion(baseCtx, mask, W, H)
        strokes = []
        current = null
        mask = new Uint8Array(W * H)
        octx.clearRect(0, 0, W, H)
        render()
        processed = true
        downloadBtn.disabled = false
        status.textContent = '水印已去除，可下载结果'
        updateToolbarUI()
      }, 30)
    } catch (err) {
      status.textContent = '去除失败：' + (err.message || String(err))
    }
  })

  // 下载
  downloadBtn.addEventListener('click', () => {
    if (!processed || !W) return
    baseCanvas.toBlob((blob) => {
      if (!blob) { status.textContent = '图片编码失败'; return }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${origName}-去水印.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 1500)
    }, 'image/png')
  })

  updateToolbarUI()
}
